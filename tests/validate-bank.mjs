#!/usr/bin/env node
/*
 * 研习室 · CCAA 五科备考站 —— 题库 / 讲解 / 课程数据校验
 * 用法：
 *   node tests/validate-bank.mjs                 校验全部科目 + 课程计划
 *   node tests/validate-bank.mjs --subject qms   只校验指定科目（题库 + 讲解）
 * 退出码：0 全部通过；1 存在错误。
 */
import { exists, loadCCAA } from "./harness.mjs";

const SUBJECT_CODE = { general: "GEN", itsms: "ITS", qms: "QMS", mgmt: "MGT", isms: "ISM" };
const TYPE_LETTER = { single: "S", multi: "M", judge: "J", essay: "E", case: "C", integrated: "I" };
const TYPE_ORDER = ["single", "multi", "judge", "essay", "case", "integrated"];
const OBJECTIVE = new Set(["single", "multi", "judge"]);
const SUBJECTIVE = new Set(["essay", "case", "integrated"]);
const TYPE_SCORE = { single: 1, multi: 2, judge: 1, essay: 10, case: 5, integrated: 20 };
const ID_RE = /^(GEN|ITS|QMS|MGT|ISM)-([SMJECI])-(\d{3})$/;
const CODE_SET = new Set(["GEN", "ITS", "QMS", "MGT", "ISM"]);
const BANNED_OPTION = /以上(都|全|均|皆)|全都(对|正确|错|不对)|全部(都)?(正确|对|不对|错)/;
const LEAK_RE = /正确答案|答案[是为：:]|答案见|参考答案|见解析|选[A-E]\b/;
const FORBIDDEN_ANY = /真题|押题|保过|包过|原题/;
const JUDGE_OPTIONS = [["A", "正确"], ["B", "错误"]];
const POINT_RULES = {
  essay: { min: 4, max: 5, minStem: 25, minExpl: 100 },
  case: { min: 3, max: 5, minStem: 80, minExpl: 100 },
  integrated: { min: 4, max: 6, minStem: 150, minExpl: 150 }
};

const args = process.argv.slice(2);
let only = null;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--subject") only = args[++i];
  else if (args[i].startsWith("--subject=")) only = args[i].split("=")[1];
}
if (only && !SUBJECT_CODE[only]) {
  console.error("未知科目：" + only + "（可选：general, itsms, qms, mgmt, isms）");
  process.exit(2);
}

const errors = [];
const warnings = [];
function err(subject, where, msg) {
  errors.push("[" + (subject || "course") + "] " + where + "：" + msg);
}

function len(s) { return typeof s === "string" ? Array.from(s.trim()).length : 0; }
function norm(s) { return String(s).replace(/[\s，。；：、？！“”‘’"'（）()【】\[\]《》,.;:!?—-]/g, ""); }
function isInt(n) { return typeof n === "number" && Number.isInteger(n); }

/* ───────────────────────── 基础数据 ───────────────────────── */
if (!exists("data/subjects.js")) {
  console.error("缺少 data/subjects.js");
  process.exit(1);
}
const meta = loadCCAA(["data/subjects.js"]).CCAA;
const CONFIG = meta.CONFIG;
if (!CONFIG || CONFIG.passScore !== 70 || CONFIG.recommendScore !== 80 || CONFIG.examMinutes !== 120 || CONFIG.totalWeeks !== 16) {
  err(null, "data/subjects.js", "CCAA.CONFIG 基本参数异常（passScore 70 / recommendScore 80 / examMinutes 120 / totalWeeks 16）");
}
if (!CONFIG || CONFIG.weakMinSample !== 8 || CONFIG.weakAccuracy !== 60 || CONFIG.weakWatch !== 80 || CONFIG.fixedPapersPerSubject !== 5) {
  err(null, "data/subjects.js", "CCAA.CONFIG 薄弱分析/固定卷参数异常（weakMinSample 8 / weakAccuracy 60 / weakWatch 80 / fixedPapersPerSubject 5）");
}
if (!Array.isArray(meta.SUBJECTS) || meta.SUBJECTS.length !== 5) {
  err(null, "data/subjects.js", "应有 5 个科目");
}

for (const s of meta.SUBJECTS) {
  const totalQ = s.blueprint.reduce((a, b) => a + b.count, 0);
  const totalS = s.blueprint.reduce((a, b) => a + b.count * b.score, 0);
  if (totalS !== 100) err(s.id, "蓝图", "整卷满分应为 100，实际 " + totalS);
  if (s.totalQuestions !== totalQ) err(s.id, "蓝图", "totalQuestions 计算不一致");
  if (s.totalScore !== 100) err(s.id, "蓝图", "totalScore 应为 100");
  for (const b of s.blueprint) {
    if (b.score !== TYPE_SCORE[b.type]) err(s.id, "蓝图", b.type + " 单题分值应为 " + TYPE_SCORE[b.type]);
    const metaCount = s.bank[b.type];
    if (metaCount === undefined) err(s.id, "bank 元数据", "缺少题型 " + b.type);
    else if (metaCount < b.count) err(s.id, "bank 元数据", b.type + " 题库数量 " + metaCount + " 小于整卷要求 " + b.count);
  }
  const metaSum = TYPE_ORDER.reduce((a, t) => a + (s.bank[t] || 0), 0);
  if (metaSum !== s.bank.total) err(s.id, "bank 元数据", "分题型数量之和 " + metaSum + " ≠ total " + s.bank.total);
}

/* ───────────────────────── 课程计划校验 ───────────────────────── */
function validateCourse() {
  if (!exists("data/course.js")) { err(null, "data/course.js", "文件不存在"); return; }
  const bankFiles = ["general", "itsms", "qms", "mgmt", "isms"]
    .map((id) => "data/questions-" + id + ".js")
    .filter((f) => exists(f));
  const CCAA = loadCCAA(["data/subjects.js", "data/course.js"].concat(bankFiles)).CCAA;
  const BANK = CCAA.BANK || {};
  const course = CCAA.COURSE;
  const subj = CCAA.SUBJECTS;
  if (!course || !Array.isArray(course.weeks)) { err(null, "data/course.js", "CCAA.COURSE.weeks 缺失"); return; }
  if (course.weeks.length !== 16) err(null, "课程计划", "应有 16 周，实际 " + course.weeks.length);
  if (!course.notes || !course.notes.passLine || !course.notes.batch || !course.notes.register) {
    err(null, "课程计划", "notes 缺少 passLine/batch/register 说明");
  }
  const seenWeeks = new Set();
  const phases = course.phases || [];
  const phaseWeeks = [];
  for (const p of phases) {
    for (const w of p.weeks || []) phaseWeeks.push(w);
    if (!p.title || !p.desc) err(null, "阶段 " + p.id, "缺少 title/desc");
  }
  if (phaseWeeks.length !== 16 || new Set(phaseWeeks).size !== 16 || phaseWeeks.some((w) => w < 1 || w > 16)) {
    err(null, "课程计划", "phases 应不重不漏覆盖 1–16 周");
  }
  for (const w of course.weeks) {
    const tag = "第 " + w.week + " 周";
    if (!isInt(w.week) || w.week < 1 || w.week > 16) err(null, tag, "week 编号无效");
    if (seenWeeks.has(w.week)) err(null, tag, "week 编号重复");
    seenWeeks.add(w.week);
    if (!w.title || len(w.title) < 4) err(null, tag, "缺少 title");
    const subjectOk = w.subject === "review" || CCAA.SUBJECT_MAP[w.subject];
    if (!subjectOk) err(null, tag, "subject 无效：" + w.subject);
    for (const cid of w.knowledge || []) {
      if (!CCAA.CHAPTER_MAP[cid]) err(null, tag, "knowledge 章节不存在：" + cid);
      else if (w.subject !== "review" && CCAA.CHAPTER_MAP[cid].subject !== w.subject) err(null, tag, "knowledge 章节 " + cid + " 不属于本科");
    }
    if (!Array.isArray(w.goals) || w.goals.length < 2) err(null, tag, "goals 至少 2 条");
    if (!Array.isArray(w.days) || w.days.length !== 5) { err(null, tag, "应有 5 个学习日，实际 " + (w.days ? w.days.length : 0)); }
    (w.days || []).forEach((d, i) => {
      const dt = tag + " 学习日 " + (i + 1);
      if (!d.title || len(d.title) < 4) err(null, dt, "缺少 title");
      if (!d.review || len(d.review) < 8) err(null, dt, "缺少回顾提示");
      if (!Array.isArray(d.learn)) err(null, dt, "learn 应为数组");
      for (const cid of d.learn || []) if (!CCAA.CHAPTER_MAP[cid]) err(null, dt, "learn 章节不存在：" + cid);
      const p = d.practice;
      if (!p || !["smart", "wrong", "fav"].includes(p.mode)) { err(null, dt, "practice.mode 无效"); return; }
      if (!(p.count >= 5)) err(null, dt, "practice.count 应 ≥ 5");
      if (p.mode === "smart") {
        if (!CCAA.SUBJECT_MAP[p.subject]) err(null, dt, "practice.subject 无效");
        if (!Array.isArray(p.chapters) || p.chapters.length === 0) err(null, dt, "smart 模式必须指定章节");
        for (const cid of p.chapters || []) {
          if (!CCAA.CHAPTER_MAP[cid]) err(null, dt, "practice 章节不存在：" + cid);
          else if (CCAA.CHAPTER_MAP[cid].subject !== p.subject) err(null, dt, "practice 章节 " + cid + " 不属于 " + p.subject);
        }
        if (!Array.isArray(p.types) || p.types.length === 0) err(null, dt, "smart 模式必须指定题型");
        for (const t of p.types || []) if (!TYPE_LETTER[t]) err(null, dt, "practice 题型无效：" + t);
        // 每个学习日都必须真实有题可做：所选章节 + 题型范围内题量不少于 count，且每种所列题型都有题
        const bank = BANK[p.subject];
        if (bank && Array.isArray(bank.questions)) {
          const scope = bank.questions.filter((q) => (p.chapters || []).includes(q.chapter));
          const pool = scope.filter((q) => (p.types || []).includes(q.type));
          for (const t of p.types || []) {
            if (!scope.some((q) => q.type === t)) err(null, dt, "所选题型 " + t + " 在这些章节里没有可答题");
          }
          if (pool.length === 0) err(null, dt, "所选章节与题型下没有任何可答题");
          else if (pool.length < p.count) err(null, dt, "可抽题只有 " + pool.length + " 题，少于 practice.count " + p.count + "（请调整题型或题量）");
        }
      } else {
        if (p.subject && !CCAA.SUBJECT_MAP[p.subject]) err(null, dt, "practice.subject 无效");
      }
    });
    const we = w.weekend;
    if (!we || !we.note || len(we.note) < 8) err(null, tag, "缺少周末整卷说明");
    else if (we.subject === null) { if (!we.chooser) err(null, tag, "weekend 未指定科目时应设 chooser:true"); }
    else if (!CCAA.SUBJECT_MAP[we.subject]) err(null, tag, "weekend.subject 无效");
  }
  for (let i = 1; i <= 16; i++) if (!seenWeeks.has(i)) err(null, "课程计划", "缺少第 " + i + " 周");
}

/* ───────────────────────── 讲解文件校验 ───────────────────────── */
function validateLearn(subject) {
  const file = "data/learn-" + subject.id + ".js";
  if (!exists(file)) { err(subject.id, file, "文件不存在"); return; }
  let learn;
  try {
    learn = loadCCAA(["data/subjects.js", file]).CCAA.LEARN;
  } catch (e) {
    err(subject.id, file, "脚本执行失败：" + e.message);
    return;
  }
  const data = learn && learn[subject.id];
  if (!data) { err(subject.id, file, "未注册 CCAA.LEARN['" + subject.id + "']"); return; }
  if (data.subject !== subject.id) err(subject.id, file, "subject 字段不一致");
  if (!Array.isArray(data.chapters)) { err(subject.id, file, "chapters 应为数组"); return; }
  const ids = data.chapters.map((c) => c.id);
  const expected = subject.chapters.map((c) => c.id);
  if (ids.join(",") !== expected.join(",")) {
    err(subject.id, file, "章节顺序/集合不一致：期望 " + expected.join(",") + "，实际 " + ids.join(","));
  }
  for (const c of data.chapters) {
    const tag = "章节 " + c.id;
    const metaCh = subject.chapters.find((x) => x.id === c.id);
    if (!metaCh) { err(subject.id, tag, "章节不存在于 subjects.js"); continue; }
    if (c.title !== metaCh.title) err(subject.id, tag, "title 应为「" + metaCh.title + "」");
    if (!c.syllabus) err(subject.id, tag, "缺少 syllabus");
    if (!Array.isArray(c.objectives) || c.objectives.length < 2 || c.objectives.length > 4 || c.objectives.some((x) => len(x) < 10)) {
      err(subject.id, tag, "objectives 应为 2–4 条、每条 ≥ 10 字");
    }
    if (!Array.isArray(c.definition) || c.definition.length < 1 || c.definition.length > 3) err(subject.id, tag, "definition 应为 1–3 段数组");
    const defLen = (c.definition || []).reduce((a, x) => a + len(x), 0);
    if (defLen < 180) err(subject.id, tag, "definition 合计字数不足（" + defLen + " < 180）");
    if (!Array.isArray(c.differences) || c.differences.length < 2 || c.differences.length > 4) {
      err(subject.id, tag, "differences 应为 2–4 组");
    } else {
      for (const d of c.differences) {
        if (!d.title || len(d.title) < 2) err(subject.id, tag, "differences.title 过短");
        if (len(d.text) < 30) err(subject.id, tag, "differences[" + d.title + "] 需 ≥ 30 字");
      }
    }
    if (len(c.example) < 100) err(subject.id, tag, "example（软件研发例子）需 ≥ 100 字");
    if (!Array.isArray(c.pitfalls) || c.pitfalls.length < 2 || c.pitfalls.length > 4 || c.pitfalls.some((x) => len(x) < 15)) {
      err(subject.id, tag, "pitfalls 应为 2–4 条、每条 ≥ 15 字");
    }
    if (len(c.summary) < 20) err(subject.id, tag, "summary 需 ≥ 20 字");
    const allText = JSON.stringify(c);
    if (FORBIDDEN_ANY.test(allText)) err(subject.id, tag, "出现禁止词（真题/押题/保过/包过/原题）");
    if (/<script|javascript:|onerror=/i.test(allText)) err(subject.id, tag, "出现可疑脚本片段");
  }
}

/* ───────────────────────── 题库校验 ───────────────────────── */
function validateBank(subject, globalIds, globalStems) {
  const file = "data/questions-" + subject.id + ".js";
  if (!exists(file)) { err(subject.id, file, "文件不存在"); return; }
  let CCAA;
  try {
    CCAA = loadCCAA(["data/subjects.js", file]).CCAA;
  } catch (e) {
    err(subject.id, file, "脚本执行失败：" + e.message);
    return;
  }
  const bank = CCAA.BANK && CCAA.BANK[subject.id];
  if (!bank) { err(subject.id, file, "未注册 CCAA.BANK['" + subject.id + "']"); return; }
  if (bank.subject !== subject.id) err(subject.id, file, "bank.subject 应为 " + subject.id);
  const questions = bank.questions;
  if (!Array.isArray(questions)) { err(subject.id, file, "questions 应为数组"); return; }
  const papers = bank.papers;
  if (!Array.isArray(papers) || !papers.length) { err(subject.id, file, "bank.papers 应为固定卷数组（每科 5 套）"); return; }
  const PAPER_COUNT = CONFIG.fixedPapersPerSubject || 5;
  if (papers.length !== PAPER_COUNT) err(subject.id, file, "bank.papers 应有 " + PAPER_COUNT + " 套固定卷，实际 " + papers.length);

  const chapterIds = new Set(subject.chapters.map((c) => c.id));
  const chapterPos = new Map(subject.chapters.map((c, i) => [c.id, i]));
  const byId = new Map();
  const byType = {};
  TYPE_ORDER.forEach((t) => (byType[t] = []));
  const chapterCount = {};
  subject.chapters.forEach((c) => (chapterCount[c.id] = { total: 0, papers: [] }));
  const stems = new Map();
  const optsTexts = new Map();

  questions.forEach((q, idx) => {
    const w = "题[" + idx + "] " + (q && q.id ? q.id : "?");
    if (!q || typeof q !== "object") { err(subject.id, w, "不是对象"); return; }
    const idm = ID_RE.exec(q.id || "");
    if (!idm) { err(subject.id, w, "id 格式应为 代码-题型字母-三位数字"); return; }
    if (!CODE_SET.has(idm[1])) err(subject.id, w, "id 代码前缀无效");
    if (idm[1] !== SUBJECT_CODE[subject.id]) err(subject.id, w, "id 前缀应为 " + SUBJECT_CODE[subject.id]);
    if (byId.has(q.id)) err(subject.id, w, "题库内 id 重复");
    if (globalIds.has(q.id)) err(subject.id, w, "跨科目 id 重复");
    byId.set(q.id, q);
    globalIds.add(q.id);
    if (q.subject !== subject.id) err(subject.id, w, "subject 应为 " + subject.id);
    if (!TYPE_LETTER[q.type]) { err(subject.id, w, "type 无效：" + q.type); return; }
    if (TYPE_LETTER[q.type] !== idm[2]) err(subject.id, w, "id 题型字母与 type 不一致");
    if (!chapterIds.has(q.chapter)) err(subject.id, w, "chapter 无效：" + q.chapter);
    else chapterCount[q.chapter].total += 1;
    if (len(q.point) < 2 || len(q.point) > 24) err(subject.id, w, "point 应为 2–24 字");
    if (typeof q.stem !== "string" || len(q.stem) < 12) err(subject.id, w, "stem 过短（< 12 字）");
    if (LEAK_RE.test(q.stem || "")) err(subject.id, w, "题干疑似泄露答案（出现“正确答案/答案：/选X”等）");
    if (q.score !== TYPE_SCORE[q.type]) err(subject.id, w, "score 应为 " + TYPE_SCORE[q.type] + "，实际 " + q.score);
    if (typeof q.explanation !== "string") err(subject.id, w, "缺少 explanation");
    if (typeof q.source !== "string" || len(q.source) < 8 || !/大纲/.test(q.source)) {
      err(subject.id, w, "source 应 ≥ 8 字并引用大纲小节（含“大纲”）");
    }
    const textBlob = [q.id, q.stem, q.explanation, q.source, q.point].join(" ");
    if (FORBIDDEN_ANY.test(textBlob)) err(subject.id, w, "出现禁止词（真题/押题/保过/包过/原题）");
    if (/<script|javascript:|onerror=/i.test(textBlob)) err(subject.id, w, "出现可疑脚本片段");
    const ns = norm(q.stem);

    if (OBJECTIVE.has(q.type)) {
      if (!Array.isArray(q.options)) { err(subject.id, w, "客观题缺少 options 数组"); return; }
      if (q.points !== undefined) err(subject.id, w, "客观题不应有 points");
      const keys = q.options.map((o) => o && o.key);
      const wantKeys = q.type === "single" ? ["A", "B", "C", "D"] : q.type === "multi" ? (keys.length === 5 ? ["A", "B", "C", "D", "E"] : ["A", "B", "C", "D"]) : ["A", "B"];
      if (keys.join(",") !== wantKeys.join(",")) err(subject.id, w, "选项 key 应为 " + wantKeys.join("") + "，实际 " + keys.join(""));
      const seenOpt = new Set();
      for (const o of q.options) {
        // 四字下限只豁免判断题；判断题的选项由下面固定为 A=正确、B=错误，仍逐项校验
        if (!o || typeof o.text !== "string") { err(subject.id, w, "选项 " + (o && o.key) + " 缺少文本"); continue; }
        if (q.type !== "judge" && len(o.text) < 4) err(subject.id, w, "选项 " + o.key + " 文本过短");
        const no = norm(o.text);
        if (seenOpt.has(no)) err(subject.id, w, "选项 " + o.key + " 与其他选项重复");
        seenOpt.add(no);
        if (BANNED_OPTION.test(o.text || "")) err(subject.id, w, "选项 " + o.key + " 使用了“以上都对/全都”类表述");
      }
      if (q.type === "judge") {
        if (q.options.length !== 2 || q.options[0].key !== "A" || q.options[1].key !== "B" || q.options[0].text !== "正确" || q.options[1].text !== "错误") {
          err(subject.id, w, "判断题选项应固定为 A=正确、B=错误");
        }
      }
      if (q.type === "single" && q.options.length !== 4) err(subject.id, w, "单选题应恰好 4 个选项");
      if (q.type === "multi" && q.options.length !== 4 && q.options.length !== 5) err(subject.id, w, "多选题应为 4 或 5 个选项");
      if (!Array.isArray(q.answer)) { err(subject.id, w, "缺少 answer 数组"); return; }
      const ans = q.answer;
      if (new Set(ans).size !== ans.length) err(subject.id, w, "answer 有重复项");
      for (const a of ans) if (!wantKeys.includes(a)) err(subject.id, w, "answer 含无效选项 " + a);
      if (q.type === "judge") {
        if (ans.length !== 1) err(subject.id, w, "判断题只能有 1 个答案");
      } else if (q.type === "single") {
        if (ans.length !== 1) err(subject.id, w, "单选题只能有 1 个答案");
      } else {
        if (ans.length < 2) err(subject.id, w, "多选题至少 2 个正确选项");
        if (ans.length >= wantKeys.length) err(subject.id, w, "多选题不能所有选项都正确");
      }
      const minExpl = 30;
      if (len(q.explanation) < minExpl) err(subject.id, w, "explanation 需 ≥ " + minExpl + " 字（实际 " + len(q.explanation) + "）");
      if (norm(q.explanation) === ns) err(subject.id, w, "explanation 不能与题干相同");
      if (/^选[A-E][。.]?$/.test((q.explanation || "").trim())) err(subject.id, w, "explanation 过于简单");
      byType[q.type].push(q);
      const optBlob = q.options.map((o) => norm(o.text)).sort().join("|");
      if (optsTexts.has(q.stem + "||" + optBlob)) err(subject.id, w, "与 " + optsTexts.get(q.stem + "||" + optBlob) + " 题干与选项完全重复");
      optsTexts.set(q.stem + "||" + optBlob, q.id);
    } else if (SUBJECTIVE.has(q.type)) {
      if (q.options !== undefined || q.answer !== undefined) err(subject.id, w, "主观题不应有 options/answer");
      const rule = POINT_RULES[q.type];
      if (len(q.stem) < rule.minStem) err(subject.id, w, "stem 过短（" + len(q.stem) + " < " + rule.minStem + "）");
      if (len(q.explanation) < rule.minExpl) err(subject.id, w, "explanation 过短（" + len(q.explanation) + " < " + rule.minExpl + "）");
      if (!Array.isArray(q.points)) { err(subject.id, w, "主观题缺少 points 数组"); return; }
      if (q.points.length < rule.min || q.points.length > rule.max) {
        err(subject.id, w, "points 条数应为 " + rule.min + "–" + rule.max + "，实际 " + q.points.length);
      }
      let sum = 0;
      const seenPt = new Set();
      q.points.forEach((p, pi) => {
        if (!p || typeof p.text !== "string" || len(p.text) < 12) err(subject.id, w, "要点[" + pi + "] 文本需 ≥ 12 字");
        if (!isInt(p.score) || p.score <= 0) err(subject.id, w, "要点[" + pi + "] 分值应为正整数");
        else sum += p.score;
        const np = norm(p.text || "");
        if (seenPt.has(np)) err(subject.id, w, "要点[" + pi + "] 重复");
        seenPt.add(np);
      });
      if (sum !== q.score) err(subject.id, w, "要点分值之和 " + sum + " ≠ 题分 " + q.score);
      byType[q.type].push(q);
    } else {
      err(subject.id, w, "未知题型");
    }

    if (stems.has(ns)) err(subject.id, w, "题干与 " + stems.get(ns) + " 重复");
    stems.set(ns, q.id);
    if (globalStems.has(ns)) err(subject.id, w, "题干与 " + globalStems.get(ns) + "（其他科目）重复");
    globalStems.set(ns, q.id);
  });

  /* 题量 */
  for (const t of TYPE_ORDER) {
    const want = subject.bank[t] || 0;
    const got = byType[t].length;
    if (got !== want) err(subject.id, "题量", t + " 应为 " + want + " 题，实际 " + got);
  }
  if (questions.length !== subject.bank.total) err(subject.id, "题量", "总题数应为 " + subject.bank.total + "，实际 " + questions.length);
  const metaSum = TYPE_ORDER.reduce((a, t) => a + (subject.bank[t] || 0), 0);
  if (metaSum !== subject.bank.total) err(subject.id, "题量", "元数据分题型之和 " + metaSum + " ≠ total " + subject.bank.total);

  /* 解析不得模板化复用（本科目归一化去重） */
  const explSeen = new Map();
  for (const q of questions) {
    if (typeof q.explanation !== "string") continue;
    const ne = norm(q.explanation);
    if (explSeen.has(ne)) err(subject.id, q.id, "解析与 " + explSeen.get(ne) + " 完全相同（解析不得模板化复用）");
    else explSeen.set(ne, q.id);
  }

  /* 固定卷：5 套 × 整卷蓝图，卷内顺序、卷间去重、每卷每章 ≥ 2 */
  const inAnyPaper = new Set();
  const paperReports = [];
  papers.forEach((p, pi) => {
    const wantNo = pi + 1;
    const tp = "固定卷 " + wantNo;
    if (!p || typeof p !== "object") { err(subject.id, tp, "不是对象"); return; }
    if (p.no !== wantNo) err(subject.id, tp, "no 应为 " + wantNo + "，实际 " + p.no);
    if (p.id !== subject.id + "-p" + wantNo) err(subject.id, tp, "id 应为 " + subject.id + "-p" + wantNo + "，实际 " + p.id);
    if (p.title !== "固定卷 " + wantNo) err(subject.id, tp, "title 应为「固定卷 " + wantNo + "」");
    if (!Array.isArray(p.questions)) { err(subject.id, tp, "questions 应为题号数组"); return; }
    const local = new Set();
    let lastOrder = -1;
    let lastCh = -1;
    const counts = {};
    TYPE_ORDER.forEach((t) => (counts[t] = []));
    for (const id of p.questions) {
      if (local.has(id)) err(subject.id, tp, "卷内题号重复：" + id);
      local.add(id);
      if (inAnyPaper.has(id)) err(subject.id, tp, "题目与其他固定卷重复：" + id);
      inAnyPaper.add(id);
      const q = byId.get(id);
      if (!q) { err(subject.id, tp, "题号不存在：" + id); continue; }
      const oi = TYPE_ORDER.indexOf(q.type);
      if (oi < lastOrder) err(subject.id, tp, "题号应按 单选→多选→判断→问答→案例→综合 排列（" + id + " 顺序不符）");
      if (oi > lastOrder) { lastOrder = oi; lastCh = -1; }
      const ci = chapterPos.has(q.chapter) ? chapterPos.get(q.chapter) : -1;
      if (ci < lastCh) err(subject.id, tp, "同一题型内应按章节顺序排列（" + id + " 顺序不符）");
      lastCh = Math.max(lastCh, ci);
      counts[q.type].push(q);
    }
    let score = 0;
    let count = 0;
    for (const b of subject.blueprint) {
      const got = counts[b.type].length;
      if (got !== b.count) err(subject.id, tp, b.type + " 应为 " + b.count + " 题，实际 " + got);
      score += got * b.score;
      count += got;
    }
    for (const t of TYPE_ORDER) {
      if (!subject.blueprint.some((b) => b.type === t) && counts[t].length > 0) err(subject.id, tp, "蓝图不含 " + t + "，但本卷出现了该类题");
    }
    if (score !== 100) err(subject.id, tp, "卷面分值合计 " + score + " ≠ 100");
    if (count !== subject.totalQuestions) err(subject.id, tp, "卷面题数 " + count + " ≠ " + subject.totalQuestions);
    const perCh = {};
    subject.chapters.forEach((c) => (perCh[c.id] = 0));
    for (const id of local) {
      const q = byId.get(id);
      if (q && perCh[q.chapter] !== undefined) perCh[q.chapter] += 1;
    }
    for (const c of subject.chapters) {
      chapterCount[c.id].papers[pi] = perCh[c.id];
      if (perCh[c.id] < 2) err(subject.id, tp, "章节 " + c.id + " 仅 " + perCh[c.id] + " 题（每卷每章至少 2 题）");
    }
    paperReports.push({ no: wantNo, count: count, score: score, len: p.questions.length });
  });

  /* 兼容字段 bank.paper 应等于固定卷 1 */
  if (!Array.isArray(bank.paper)) err(subject.id, "bank.paper", "缺少兼容字段 paper（应等于固定卷 1 的题号）");
  else if (papers[0] && Array.isArray(papers[0].questions) && bank.paper.join(",") !== papers[0].questions.join(",")) {
    err(subject.id, "bank.paper", "兼容字段 paper 与固定卷 1 的题号不一致");
  }

  /* 额外练习题：不属于任何固定卷 */
  const extras = questions.filter((q) => q && !inAnyPaper.has(q.id)).length;
  const perPaper = subject.totalQuestions;
  const expectExtras = questions.length - PAPER_COUNT * perPaper;
  if (extras !== expectExtras) err(subject.id, "固定卷", "额外练习题应为 " + expectExtras + " 题（不在任何固定卷内），实际 " + extras);
  if (expectExtras < 0) err(subject.id, "固定卷", "固定卷占用题数 " + (PAPER_COUNT * perPaper) + " 超过题库总量 " + questions.length);

  /* 章节覆盖 */
  for (const c of subject.chapters) {
    const cnt = chapterCount[c.id];
    if (cnt.total < 10) err(subject.id, "章节覆盖", "章节 " + c.id + "（" + c.title + "）题库仅 " + cnt.total + " 题，至少 10 题");
    if (cnt.papers.length !== PAPER_COUNT || cnt.papers.some((n) => !(n >= 2))) {
      err(subject.id, "章节覆盖", "章节 " + c.id + "（" + c.title + "）每套固定卷至少 2 题，实际五卷 " + cnt.papers.join("/"));
    }
  }

  /* 答案分布：不得出现位置规律 */
  const singles = byType.single;
  if (singles.length > 0) {
    const dist = { A: 0, B: 0, C: 0, D: 0 };
    for (const q of singles) if (q.answer && dist[q.answer[0]] !== undefined) dist[q.answer[0]] += 1;
    for (const k of Object.keys(dist)) {
      const ratio = dist[k] / singles.length;
      if (ratio < 0.2 || ratio > 0.3) err(subject.id, "答案分布", "单选题正确项 " + k + " 占比 " + Math.round(ratio * 100) + "%（" + dist[k] + "/" + singles.length + "），应在 20%–30%");
    }
    let maxRun = 1, run = 1;
    for (let i = 1; i < singles.length; i++) {
      const same = singles[i].answer[0] === singles[i - 1].answer[0] && singles[i].id > singles[i - 1].id;
      run = same ? run + 1 : 1;
      maxRun = Math.max(maxRun, run);
    }
    if (maxRun > 4) err(subject.id, "答案分布", "单选题正确项出现连续 " + maxRun + " 题相同（新题区），超过 3 连");
  }
  const multis = byType.multi;
  if (multis.length > 0) {
    const sizes = {};
    const patterns = {};
    for (const q of multis) {
      const s = (q.answer || []).length;
      sizes[s] = (sizes[s] || 0) + 1;
      const pat = (q.answer || []).slice().sort().join("");
      patterns[pat] = (patterns[pat] || 0) + 1;
    }
    if (Object.keys(sizes).length < 2) err(subject.id, "答案分布", "多选题正确项数应有变化（至少两种，如 2 项与 3 项）");
    for (const [pat, n] of Object.entries(patterns)) {
      if (n / multis.length > 0.35) err(subject.id, "答案分布", "多选答案组合 " + pat + " 占比过高（" + n + "/" + multis.length + "），应 ≤ 35%");
    }
  }
  const judges = byType.judge;
  if (judges.length > 0) {
    const a = judges.filter((q) => q.answer && q.answer[0] === "A").length;
    const ratio = a / judges.length;
    if (ratio < 0.3 || ratio > 0.7) err(subject.id, "答案分布", "判断题“正确”占比 " + Math.round(ratio * 100) + "%（" + a + "/" + judges.length + "），应在 30%–70%");
  }

  /* 汇总输出 */
  const report = {
    subject: subject.id,
    name: subject.name,
    total: questions.length,
    paperCount: paperReports.length,
    paperLen: paperReports.length ? paperReports[0].len : 0,
    extras: extras,
    paperScore: paperReports.length ? paperReports[0].score : 0,
    byType: TYPE_ORDER.map((t) => ({ type: t, bank: byType[t].length, paper: Math.round(byType[t].length / PAPER_COUNT), score: TYPE_SCORE[t] })),
    chapters: chapterCount
  };
  return report;
}

/* ───────────────────────── 审核案例校验（37 章） ───────────────────────── */
function validateCases() {
  const file = "data/cases.js";
  if (!exists(file)) { err(null, file, "文件不存在（每章前端/研发模拟审核案例）"); return 0; }
  let cases;
  try {
    cases = loadCCAA(["data/subjects.js", file]).CCAA.CASES;
  } catch (e) {
    err(null, file, "脚本执行失败：" + e.message);
    return 0;
  }
  if (!cases || typeof cases !== "object") { err(null, file, "未注册 CCAA.CASES"); return 0; }
  const expected = [];
  for (const s of meta.SUBJECTS) for (const c of s.chapters) expected.push({ id: c.id, title: c.title, sid: s.id });
  const FIELDS = ["facts", "evidence", "judgment", "followup"];
  const LABEL = { facts: "事实", evidence: "证据", judgment: "判断", followup: "追查" };
  let ok = 0;
  for (const c of expected) {
    const cs = cases[c.id];
    const tag = "案例 " + c.id + "（" + c.title + "）";
    if (!cs || typeof cs !== "object") { err(c.sid, tag, "缺少该章案例"); continue; }
    const keys = Object.keys(cs).sort().join(",");
    if (keys !== ["evidence", "facts", "followup", "judgment", "scene", "title"].sort().join(",")) err(c.sid, tag, "字段应恰为 title/scene/facts/evidence/judgment/followup，实际 " + keys);
    if (typeof cs.title !== "string" || len(cs.title) < 4) err(c.sid, tag, "title 应 ≥ 4 字");
    if (typeof cs.scene !== "string" || len(cs.scene) < 20) err(c.sid, tag, "scene 场景应 ≥ 20 字");
    for (const f of FIELDS) {
      const arr = cs[f];
      if (!Array.isArray(arr) || arr.length < 2 || arr.length > 4) { err(c.sid, tag, LABEL[f] + "（" + f + "）应为 2–4 条数组"); continue; }
      arr.forEach((x, i) => {
        if (typeof x !== "string" || len(x) < 8) err(c.sid, tag, LABEL[f] + "[" + i + "] 应 ≥ 8 字");
      });
    }
    const blob = JSON.stringify(cs);
    if (FORBIDDEN_ANY.test(blob)) err(c.sid, tag, "出现禁止词（真题/押题/保过/包过/原题）");
    if (/<script|javascript:|onerror=/i.test(blob)) err(c.sid, tag, "出现可疑脚本片段");
    ok += 1;
  }
  for (const k of Object.keys(cases)) {
    if (!expected.some((c) => c.id === k)) err(null, "案例 " + k, "章节不存在（多余案例）");
  }
  return ok;
}

/* ───────────────────────── 主流程 ───────────────────────── */
const targets = only ? meta.SUBJECTS.filter((s) => s.id === only) : meta.SUBJECTS;
const globalIds = new Set();
const globalStems = new Map();
const reports = [];
for (const s of targets) {
  validateLearn(s);
  const r = validateBank(s, globalIds, globalStems);
  if (r) reports.push(r);
}
if (!only) validateCourse();
const caseCount = only ? null : validateCases();

console.log("研习室 · 题库校验" + (only ? "（仅 " + only + "）" : "（五科 + 课程 + 37 章案例）"));
console.log("─".repeat(64));
let grand = 0;
let papersTotal = 0;
for (const r of reports) {
  grand += r.total;
  papersTotal += r.paperCount;
  console.log(r.name + "（" + r.subject + "）  题库 " + r.total + " 题｜固定卷 " + r.paperCount + " 套 × " + r.paperLen + " 题（卷间不重复）｜额外练习 " + r.extras + " 题");
  console.log("  " + r.byType.filter((t) => t.bank > 0).map((t) => TYPE_LETTER[t.type] + " " + t.bank + "（卷 " + t.paper + "）").join("  "));
  console.log("  章节覆盖（五卷各卷题数 / 全章题库）：" + Object.entries(r.chapters).map(([k, v]) => k + " [" + v.papers.join(",") + "]/" + v.total).join("  "));
}
console.log("─".repeat(64));
if (!only) {
  console.log("五科合计：" + grand + " 题（要求 ≥ 1500）｜固定卷 " + papersTotal + " 套（要求 25 套）｜审核案例 " + (caseCount || 0) + " 章（要求 37 章）");
}
if (warnings.length) {
  console.log("\n提示：");
  warnings.forEach((w) => console.log("  ! " + w));
}
if (errors.length) {
  console.log("\n✗ 发现 " + errors.length + " 个错误：");
  errors.slice(0, 80).forEach((e) => console.log("  - " + e));
  if (errors.length > 80) console.log("  … 其余 " + (errors.length - 80) + " 个省略");
  process.exit(1);
}
if (!only) {
  if (grand < 1500) { console.log("\n✗ 五科合计题数不足 1500（实际 " + grand + "）"); process.exit(1); }
  if (papersTotal !== 25) { console.log("\n✗ 固定卷应为 25 套（五科 × 5），实际 " + papersTotal + " 套"); process.exit(1); }
  if (caseCount !== meta.SUBJECTS.reduce((a, s) => a + s.chapters.length, 0)) { console.log("\n✗ 审核案例应覆盖每章（" + meta.SUBJECTS.reduce((a, s) => a + s.chapters.length, 0) + " 章），实际 " + caseCount + " 章"); process.exit(1); }
}
console.log("\n✓ 校验全部通过");
