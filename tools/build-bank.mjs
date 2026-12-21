#!/usr/bin/env node
/*
 * 研习室 · CCAA 五科备考站 —— 题库构建器（离线工具，零依赖）
 *
 * 源文件：data/src/src-<科目>-*.js（结构化题目源，注册 CCAA.addBankSrc）与 data/src/cases-<科目>.js（章节审核案例）
 * 基底：  data/src/base-bank.json（首版 319 道原创题快照，保持原样）
 * 输出：  data/questions-<科目>.js（题库 + 5 套固定卷）与 data/cases.js（37 章研发模拟审核案例）
 *
 * 用法：
 *   node tools/build-bank.mjs              校验并写入输出文件
 *   node tools/build-bank.mjs --dry        只校验与统计，不写文件
 *   node tools/build-bank.mjs --dry --subject qms
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC_DIR = path.join(ROOT, "data/src");
const SUBJECT_IDS = ["general", "itsms", "qms", "mgmt", "isms"];
const CODE = { general: "GEN", itsms: "ITS", qms: "QMS", mgmt: "MGT", isms: "ISM" };
const LETTER = { single: "S", multi: "M", judge: "J", essay: "E", case: "C", integrated: "I" };
const TYPE_SCORE = { single: 1, multi: 2, judge: 1, essay: 10, case: 5, integrated: 20 };
const TYPE_ORDER = ["single", "multi", "judge", "essay", "case", "integrated"];
const FORBIDDEN = /真题|押题|保过|包过|原题/;
const BANNED_OPTION = /以上(都|全|均|皆)|全都(对|正确|错|不对)|全部(都)?(正确|对|不对|错)/;
const SCRIPTY = /<script|javascript:|onerror=/i;

const args = process.argv.slice(2);
const DRY = args.includes("--dry");
let ONLY = null;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--subject") ONLY = args[++i];
  else if (args[i].startsWith("--subject=")) ONLY = args[i].split("=")[1];
}

const clen = (s) => (typeof s === "string" ? Array.from(s.trim()).length : 0);
const norm = (s) => String(s == null ? "" : s).replace(/[\s，。；：、？！“”‘’"'（）()【】\[\]《》,.;:!?—\-]/g, "");

function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
function rngOf(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/* ── 读取基础数据 ── */
const metaCtx = { globalThis: null };
metaCtx.globalThis = metaCtx;
vm.createContext(metaCtx);
vm.runInContext(fs.readFileSync(path.join(ROOT, "data/subjects.js"), "utf8"), metaCtx);
const SUBJECTS = metaCtx.CCAA.SUBJECTS;
const SUBJ_MAP = Object.fromEntries(SUBJECTS.map((s) => [s.id, s]));
const BASE = JSON.parse(fs.readFileSync(path.join(SRC_DIR, "base-bank.json"), "utf8"));

/* ── 读取全部源文件 ── */
const srcFiles = fs.readdirSync(SRC_DIR).filter((f) => /^(src|cases)-.*\.js$/.test(f)).sort();
const srcCtx = { globalThis: null };
srcCtx.globalThis = srcCtx;
srcCtx.CCAA = { addBankSrc(subject, part) { (this.__parts = this.__parts || []).push({ subject, part, file: srcCtx.__cur }); }, CASE_SRC: {} };
vm.createContext(srcCtx);
const fileErrors = [];
for (const f of srcFiles) {
  srcCtx.__cur = f;
  try { vm.runInContext(fs.readFileSync(path.join(SRC_DIR, f), "utf8"), srcCtx, { filename: f }); }
  catch (e) { fileErrors.push(f + " 执行失败：" + e.message); }
}
const PARTS = (srcCtx.CCAA.__parts || []).slice();
const CASE_SRC = srcCtx.CCAA.CASE_SRC || {};

/* ── 输出缓冲 ── */
const report = { errors: [...fileErrors], warnings: [] };
function err(msg) { report.errors.push(msg); }
function warn(msg) { report.warnings.push(msg); }

function needStr(v, min, tag, what) {
  if (typeof v !== "string" || clen(v) < min) { err(tag + " " + what + " 应为 ≥" + min + " 字的字符串（实际 " + clen(v) + "）"); return false; }
  return true;
}
function checkText(v, tag, what, min) {
  if (!needStr(v, min, tag, what)) return;
  if (FORBIDDEN.test(v)) err(tag + " " + what + " 出现禁止词（真题/押题/保过/包过/原题）");
  if (SCRIPTY.test(v)) err(tag + " " + what + " 出现疑似脚本片段");
  if (v !== v.trim()) err(tag + " " + what + " 首尾有多余空白");
}

/* ── 展开某个科目 ── */
function buildSubject(sid) {
  const subj = SUBJ_MAP[sid];
  const base = BASE[sid].map((q) => JSON.parse(JSON.stringify(q)));
  const all = base.slice();
  const tag = "[" + sid + "]";

  // 编号起点：基底现有各题型最大序号
  const nextNo = {};
  for (const q of base) {
    const m = /-([A-Z])-(\d{3})$/.exec(q.id);
    const t = Object.keys(LETTER).find((k) => LETTER[k] === m[1]);
    nextNo[t] = Math.max(nextNo[t] || 0, Number(m[2]));
  }

  // 归集本科目所有源记录
  const recs = { single: [], multi: [], judge: [], essay: [], case: [], integrated: [] };
  for (const { subject, part, file } of PARTS) {
    if (subject !== sid) continue;
    for (const t of TYPE_ORDER) {
      const arr = part && part[t];
      if (arr === undefined) continue;
      if (!Array.isArray(arr)) { err(tag + " " + file + " 的 " + t + " 应为数组"); continue; }
      arr.forEach((rec, i) => recs[t].push({ rec, at: file + " " + t + "[" + i + "]" }));
    }
    for (const k of Object.keys(part || {})) if (!TYPE_ORDER.includes(k)) err(tag + " " + file + " 出现未知题型键 " + k);
  }

  const newSingles = [];
  const explanationSeen = new Map();
  const regExpl = (expl, id, at) => {
    const n = norm(expl);
    if (explanationSeen.has(n)) err(tag + " " + at + " 的解析与 " + explanationSeen.get(n) + " 完全相同（解析不得模板化复用）");
    else explanationSeen.set(n, id);
  };

  /* 单选：先收集，稍后按全局均衡分配正确项位置 */
  const staging = [];
  recs.single.forEach(({ rec, at }) => {
    if (!Array.isArray(rec) || rec.length !== 9) { err(tag + " " + at + " 单选记录应为 9 个字段"); return; }
    const [ch, point, stem, correct, w1, w2, w3, expl, source] = rec;
    const tag2 = tag + " " + at;
    if (!subj.chapters.some((c) => c.id === ch)) { err(tag2 + " chapter 无效：" + ch); return; }
    if (!needStr(point, 2, tag2, "point") || Array.from(point).length > 24) { if (clen(point) > 24) err(tag2 + " point 超过 24 字：" + point); }
    checkText(stem, tag2, "stem", 12);
    checkText(expl, tag2, "explanation", 30);
    checkText(source, tag2, "source", 8);
    if (typeof source === "string" && source.indexOf("大纲") === -1) err(tag2 + " source 需包含「大纲」");
    const opts = [correct, w1, w2, w3];
    opts.forEach((o, i) => {
      checkText(o, tag2, "选项" + "ABCD"[i], 4);
      if (typeof o === "string" && BANNED_OPTION.test(o)) err(tag2 + " 选项" + "ABCD"[i] + " 使用“以上都对/全都”类表述");
    });
    const ns = new Set(opts.map(norm));
    if (ns.size !== 4) err(tag2 + " 四个选项存在重复");
    if (BANNED_OPTION.test(correct || "") || BANNED_OPTION.test(stem || "")) err(tag2 + " 出现禁用表述");
    if (LEAK(stem)) err(tag2 + " 题干疑似泄露答案");
    staging.push({ ch, point, stem, correct, wrongs: [w1, w2, w3], expl, source, at });
  });

  // 统计旧题正确项分布，计算新题目标分布（总体尽量均衡在 25% 左右）
  const oldDist = { A: 0, B: 0, C: 0, D: 0 };
  base.filter((q) => q.type === "single").forEach((q) => { oldDist[q.answer[0]] += 1; });
  const totalS = oldDist.A + oldDist.B + oldDist.C + oldDist.D + staging.length;
  const targets = { A: 0, B: 0, C: 0, D: 0 };
  const baseQuota = Math.floor(totalS / 4), rem = totalS - baseQuota * 4;
  const keys = ["A", "B", "C", "D"];
  keys.forEach((k, i) => { targets[k] = Math.max(0, baseQuota + (i < rem ? 1 : 0) - oldDist[k]); });
  let deficit = staging.length - (targets.A + targets.B + targets.C + targets.D);
  let guard = 0;
  while (deficit !== 0 && guard++ < 100) {
    // 若旧题偏向某位导致目标不足，回补给当前最少的键
    const k = keys.slice().sort((a, b) => (targets[a] + oldDist[a]) - (targets[b] + oldDist[b]))[0];
    targets[k] += deficit > 0 ? 1 : -1;
    deficit = staging.length - (targets.A + targets.B + targets.C + targets.D);
  }
  // 生成正确项位置序列：严格保持目标字数，禁止连续 4 个相同（写入时校验 maxRun ≤ 3）
  // 逐位贪心：优先在剩余数量最多的键里随机挑，且不接在连续 3 个相同键之后（固定种子，可复现）
  const remain = { A: targets.A, B: targets.B, C: targets.C, D: targets.D };
  const bag = [];
  const bagRng = rngOf(hashSeed(sid + ":single-bag"));
  for (let pos = 0; pos < staging.length; pos++) {
    const n = bag.length;
    const blocked = n >= 3 && bag[n - 1] === bag[n - 2] && bag[n - 2] === bag[n - 3] ? bag[n - 1] : null;
    let cands = keys.filter((k) => remain[k] > 0 && k !== blocked);
    if (!cands.length) cands = keys.filter((k) => remain[k] > 0);
    if (!cands.length) { err(tag + " 单选正确项位置分配失败（目标字数不足）"); break; }
    const maxRemain = Math.max(...cands.map((k) => remain[k]));
    const top = cands.filter((k) => remain[k] === maxRemain);
    const key = top[Math.floor(bagRng() * top.length) % top.length];
    bag.push(key);
    remain[key] -= 1;
  }
  if (bag.length !== staging.length) err(tag + " 单选正确项位置序列长度 " + bag.length + " ≠ 新题数 " + staging.length);
  staging.forEach((s, idx) => {
    const id = CODE[sid] + "-S-" + String(++nextNo.single).padStart(3, "0");
    const key = bag[idx];
    const rng = rngOf(hashSeed(id + s.stem));
    const wrongs = shuffle(s.wrongs, rng);
    const map = {};
    keys.forEach((k) => { map[k] = k === key ? s.correct : null; });
    let wi = 0;
    keys.forEach((k) => { if (map[k] === null) map[k] = wrongs[wi++]; });
    all.push({
      id, subject: sid, chapter: s.ch, point: s.point, type: "single",
      stem: s.stem, options: keys.map((k) => ({ key: k, text: map[k] })),
      answer: [key], score: 1, explanation: s.expl, source: s.source
    });
    regExpl(s.expl, id, s.at);
    newSingles.push(id);
  });

  /* 多选 */
  recs.multi.forEach(({ rec, at }) => {
    const tag2 = tag + " " + at;
    if (!Array.isArray(rec) || rec.length !== 7) { err(tag2 + " 多选记录应为 7 个字段"); return; }
    const [ch, point, stem, corrects, wrongs, expl, source] = rec;
    if (!subj.chapters.some((c) => c.id === ch)) { err(tag2 + " chapter 无效：" + ch); return; }
    if (!needStr(point, 2, tag2, "point") || Array.from(point).length > 24) { if (clen(point) > 24) err(tag2 + " point 超过 24 字：" + point); }
    checkText(stem, tag2, "stem", 12);
    checkText(expl, tag2, "explanation", 30);
    checkText(source, tag2, "source", 8);
    if (typeof source === "string" && source.indexOf("大纲") === -1) err(tag2 + " source 需包含「大纲」");
    const cs = String(corrects || "").split("|").map((x) => x.trim()).filter(Boolean);
    const ws = String(wrongs || "").split("|").map((x) => x.trim()).filter(Boolean);
    if (cs.length < 2 || cs.length > 3) err(tag2 + " 多选正确项应为 2–3 个（用 | 分隔），实际 " + cs.length);
    if (ws.length < 2 || ws.length > 3) err(tag2 + " 多选干扰项应为 2–3 个（用 | 分隔），实际 " + ws.length);
    const totalOpts = cs.length + ws.length;
    if (totalOpts !== 4 && totalOpts !== 5) err(tag2 + " 多选总选项应为 4 或 5 个，实际 " + totalOpts);
    if (cs.length >= totalOpts) err(tag2 + " 多选不能所有选项都正确");
    const texts = cs.concat(ws);
    texts.forEach((o, i) => {
      checkText(o, tag2, "选项" + i, 4);
      if (typeof o === "string" && BANNED_OPTION.test(o)) err(tag2 + " 选项" + i + " 使用禁用表述");
    });
    if (new Set(texts.map(norm)).size !== texts.length) err(tag2 + " 多选选项存在重复");
    if (LEAK(stem)) err(tag2 + " 题干疑似泄露答案");
    const id = CODE[sid] + "-M-" + String(++nextNo.multi).padStart(3, "0");
    const rng = rngOf(hashSeed(id + stem));
    const combined = shuffle(cs.map((t) => ({ t, ok: true })).concat(ws.map((t) => ({ t, ok: false }))), rng);
    const keysM = totalOpts === 5 ? ["A", "B", "C", "D", "E"] : ["A", "B", "C", "D"];
    const options = combined.map((x, i) => ({ key: keysM[i], text: x.t }));
    const answer = options.filter((o, i) => combined[i].ok).map((o) => o.key).sort();
    all.push({ id, subject: sid, chapter: ch, point, type: "multi", stem, options, answer, score: 2, explanation: expl, source });
    regExpl(expl, id, at);
  });

  /* 判断 */
  recs.judge.forEach(({ rec, at }) => {
    const tag2 = tag + " " + at;
    if (!Array.isArray(rec) || rec.length !== 6) { err(tag2 + " 判断记录应为 6 个字段"); return; }
    const [ch, point, statement, truth, expl, source] = rec;
    if (!subj.chapters.some((c) => c.id === ch)) { err(tag2 + " chapter 无效：" + ch); return; }
    if (!needStr(point, 2, tag2, "point") || Array.from(point).length > 24) { if (clen(point) > 24) err(tag2 + " point 超过 24 字：" + point); }
    checkText(statement, tag2, "statement", 12);
    checkText(expl, tag2, "explanation", 30);
    checkText(source, tag2, "source", 8);
    if (typeof source === "string" && source.indexOf("大纲") === -1) err(tag2 + " source 需包含「大纲」");
    if (truth !== "T" && truth !== "F") err(tag2 + " truth 应为 T 或 F");
    if (LEAK(statement)) err(tag2 + " 题干疑似泄露答案");
    const id = CODE[sid] + "-J-" + String(++nextNo.judge).padStart(3, "0");
    all.push({
      id, subject: sid, chapter: ch, point, type: "judge", stem: statement,
      options: [{ key: "A", text: "正确" }, { key: "B", text: "错误" }],
      answer: [truth === "T" ? "A" : "B"], score: 1, explanation: expl, source
    });
    regExpl(expl, id, at);
  });

  /* 主观题 */
  const RULES = {
    essay: { len: 6, minStem: 25, minExpl: 100, pts: [4, 5], minPt: 12 },
    case: { len: 6, minStem: 80, minExpl: 100, pts: [3, 5], minPt: 12 },
    integrated: { len: 6, minStem: 150, minExpl: 150, pts: [4, 6], minPt: 12 }
  };
  for (const t of ["essay", "case", "integrated"]) {
    recs[t].forEach(({ rec, at }) => {
      const tag2 = tag + " " + at;
      const r = RULES[t];
      if (!Array.isArray(rec) || rec.length !== 6) { err(tag2 + " " + t + " 记录应为 6 个字段 [chapter, point, stem, explanation, source, points]"); return; }
      const [ch, point, stem, expl, source, pts] = rec;
      if (!subj.chapters.some((c) => c.id === ch)) { err(tag2 + " chapter 无效：" + ch); return; }
      if (!needStr(point, 2, tag2, "point") || Array.from(point).length > 24) { if (clen(point) > 24) err(tag2 + " point 超过 24 字：" + point); }
      checkText(stem, tag2, "stem", r.minStem);
      checkText(expl, tag2, "explanation", r.minExpl);
      checkText(source, tag2, "source", 8);
      if (typeof source === "string" && source.indexOf("大纲") === -1) err(tag2 + " source 需包含「大纲」");
      if (!Array.isArray(pts) || pts.length < r.pts[0] || pts.length > r.pts[1]) { err(tag2 + " points 条数应为 " + r.pts[0] + "–" + r.pts[1] + "，实际 " + (Array.isArray(pts) ? pts.length : "非数组")); return; }
      let sum = 0; const seenPt = new Set();
      const outPts = [];
      pts.forEach((p, pi) => {
        if (!Array.isArray(p) || p.length !== 2) { err(tag2 + " points[" + pi + "] 应为 [文本, 分值]"); return; }
        const [tx, sc] = p;
        checkText(tx, tag2, "points[" + pi + "]", r.minPt);
        if (!Number.isInteger(sc) || sc <= 0) { err(tag2 + " points[" + pi + "] 分值应为正整数"); return; }
        if (seenPt.has(norm(tx))) err(tag2 + " points[" + pi + "] 文本重复");
        seenPt.add(norm(tx)); sum += sc;
        outPts.push({ text: tx, score: sc });
      });
      if (sum !== TYPE_SCORE[t]) err(tag2 + " points 分值之和 " + sum + " ≠ 题分 " + TYPE_SCORE[t]);
      if (new Set(outPts.map((p) => p.text)).size !== outPts.length) err(tag2 + " points 存在完全相同的文本");
      const id = CODE[sid] + "-" + LETTER[t] + "-" + String(++nextNo[t]).padStart(3, "0");
      all.push({ id, subject: sid, chapter: ch, point, type: t, stem, score: TYPE_SCORE[t], points: outPts, explanation: expl, source });
      regExpl(expl, id, at);
    });
  }

  /* 全局唯一：ID、题干、题干+选项集合、解析 */
  const stems = new Map(), optKeys = new Map(), ids = new Set();
  for (const q of all) {
    if (ids.has(q.id)) err(tag + " ID 重复：" + q.id); ids.add(q.id);
    const ns = norm(q.stem);
    if (stems.has(ns)) err(tag + " 题干与 " + stems.get(ns) + " 重复：" + q.id + " / " + q.stem.slice(0, 30));
    stems.set(ns, q.id);
    if (q.type !== "judge") {
      const hasOpts = Array.isArray(q.options) && q.options.length && q.type !== "judge";
      if (q.options) {
        const sig = q.options.map((o) => norm(o.text)).sort().join("|");
        const k = ns + "||" + sig;
        if (optKeys.has(k)) err(tag + " 题干与选项集合和 " + optKeys.get(k) + " 完全重复：" + q.id);
        optKeys.set(k, q.id);
      }
      void hasOpts;
    }
    for (const f of [q.point, q.stem, q.explanation, q.source, q.options ? q.options.map((o) => o.text).join(" ") : "", q.points ? q.points.map((p) => p.text).join(" ") : ""].join(" ").split(/\n/)) {
      if (SCRIPTY.test(f) || FORBIDDEN.test(f)) err(tag + " " + q.id + " 含禁止词或可疑脚本");
    }
  }

  /* 题量 / 分布 / 固定卷 */
  const byType = {}; TYPE_ORDER.forEach((t) => (byType[t] = all.filter((q) => q.type === t)));
  const blueprint = subj.blueprint;
  const PAPERS = 5;
  for (const b of blueprint) {
    const need = b.count * PAPERS;
    if (byType[b.type].length < need) err(tag + " " + b.type + " 共 " + byType[b.type].length + " 题，5 套固定卷至少需要 " + need + " 题（还差 " + (need - byType[b.type].length) + "）");
  }
  const papers = [];
  for (let no = 1; no <= PAPERS; no++) papers.push({ id: sid + "-p" + no, no: no, title: "固定卷 " + no, questions: [] });
  let offset = 0;
  const chOrder = subj.chapters.map((c) => c.id);
  for (const b of blueprint) {
    const pool = byType[b.type];
    const need = b.count * PAPERS;
    if (pool.length < need) continue;
    // 按章节分组，逐章轮流取题，保证额外练习题分散在各章而不是集中在末尾章节
    const groups = chOrder.map((ch) => pool.filter((q) => q.chapter === ch));
    const selected = [];
    let progressed = true;
    while (selected.length < need && progressed) {
      progressed = false;
      for (const g of groups) { if (selected.length < need && g.length) { selected.push(g.shift()); progressed = true; } }
    }
    for (let i = 0; i < selected.length; i++) {
      const p = papers[(i + offset) % PAPERS];
      p.questions.push(selected[i].id);
    }
    offset = (offset + b.count) % PAPERS;
  }
  for (const p of papers) {
    const order = { single: 0, multi: 1, judge: 2, essay: 3, case: 4, integrated: 5 };
    p.questions.sort((a, b) => {
      const qa = all.find((q) => q.id === a), qb = all.find((q) => q.id === b);
      return order[qa.type] - order[qb.type] || chOrder.indexOf(qa.chapter) - chOrder.indexOf(qb.chapter) || a.localeCompare(b);
    });
  }

  const chapterCount = {}; chOrder.forEach((c) => (chapterCount[c] = { total: 0, perPaper: [0, 0, 0, 0, 0] }));
  all.forEach((q) => chapterCount[q.chapter].total++);
  papers.forEach((p, pi) => p.questions.forEach((id) => { const q = all.find((x) => x.id === id); chapterCount[q.chapter].perPaper[pi]++; }));
  for (const c of chOrder) {
    if (chapterCount[c].total < 10) err(tag + " 章节 " + c + " 总题量 " + chapterCount[c].total + " < 10");
    paperCheck: for (let pi = 0; pi < PAPERS; pi++) {
      if (chapterCount[c].perPaper[pi] < 2) { err(tag + " 固定卷 " + (pi + 1) + " 在章节 " + c + " 仅 " + chapterCount[c].perPaper[pi] + " 题（每卷每章至少 2 题）"); break paperCheck; }
    }
  }

  /* 答案分布检查（校验器同口径更严格） */
  const singles = byType.single;
  const sDist = { A: 0, B: 0, C: 0, D: 0 };
  singles.forEach((q) => (sDist[q.answer[0]] += 1));
  for (const k of Object.keys(sDist)) {
    const ratio = sDist[k] / singles.length;
    if (ratio < 0.2 || ratio > 0.3) err(tag + " 单选正确项 " + k + " 占 " + Math.round(ratio * 100) + "%（应 20%–30%）");
  }
  // 连续同答案位置过长检查
  let run = 1, maxRun = 1;
  for (let i = 1; i < singles.length; i++) { run = singles[i].answer[0] === singles[i - 1].answer[0] ? run + 1 : 1; if (run > maxRun) maxRun = run; }
  if (maxRun > 3) err(tag + " 单选题连续出现相同正确项位置达 " + maxRun + " 次（应 ≤3）");

  const multis = byType.multi;
  if (multis.length) {
    const sizes = {}; const pat = {};
    multis.forEach((q) => { sizes[q.answer.length] = (sizes[q.answer.length] || 0) + 1; const p = q.answer.slice().sort().join(""); pat[p] = (pat[p] || 0) + 1; });
    if (Object.keys(sizes).length < 2) err(tag + " 多选正确项数应至少两种");
    for (const [p, n] of Object.entries(pat)) if (n / multis.length > 0.35) err(tag + " 多选答案组合 " + p + " 占 " + Math.round((n / multis.length) * 100) + "%（应 ≤35%）");
  }
  const judges = byType.judge;
  if (judges.length) {
    const a = judges.filter((q) => q.answer[0] === "A").length;
    if (a / judges.length < 0.3 || a / judges.length > 0.7) err(tag + " 判断题正确占比 " + Math.round((a / judges.length) * 100) + "%（应 30%–70%）");
  }

  /* 元数据 */
  const bankMeta = { total: all.length };
  TYPE_ORDER.forEach((t) => (bankMeta[t] = byType[t].length));
  const inPaper = new Set(); papers.forEach((p) => p.questions.forEach((id) => inPaper.add(id)));
  const extras = all.length - inPaper.size;

  const bank = { subject: sid, papers: papers, paper: papers[0].questions.slice(), questions: all };

  return {
    sid, bank, bankMeta, extras,
    stats: { newByType: Object.fromEntries(TYPE_ORDER.map((t) => [t, recs[t].length])), byType: Object.fromEntries(TYPE_ORDER.map((t) => [t, byType[t].length])), singlesDist: sDist, chapterCount, extras }
  };
}

function LEAK(stem) { return /正确答案|答案[是为：:]|答案见|参考答案|选[A-E]\b/.test(String(stem || "")); }

/* ── 案例数据（data/cases.js） ── */
function buildCases() {
  const out = {};
  const want = [];
  for (const s of SUBJECTS) { if (ONLY && s.id !== ONLY) continue; for (const c of s.chapters) want.push({ id: c.id, title: c.title, sid: s.id }); }
  for (const w of want) {
    const cs = CASE_SRC[w.id];
    if (!cs) { err("[cases] 缺少章节 " + w.id + "（" + w.title + "）的前端/研发模拟审核案例"); continue; }
    const tag = "[cases " + w.id + "]";
    if (typeof cs !== "object") { err(tag + " 应为对象"); continue; }
    const clean = {};
    checkText(cs.title, tag, "title", 4);
    checkText(cs.scene, tag, "scene", 20);
    clean.title = cs.title; clean.scene = cs.scene;
    for (const f of ["facts", "evidence", "judgment", "followup"]) {
      if (!Array.isArray(cs[f]) || cs[f].length < 2 || cs[f].length > 4) { err(tag + " " + f + " 应为 2–4 条数组"); continue; }
      clean[f] = cs[f].map((x, i) => { checkText(x, tag, f + "[" + i + "]", 8); return x; });
    }
    if (FORBIDDEN.test(JSON.stringify(cs)) || SCRIPTY.test(JSON.stringify(cs))) err(tag + " 出现禁止词或可疑脚本");
    out[w.id] = clean;
  }
  return out;
}

/* ── 执行 ── */
const targets = ONLY ? [ONLY] : SUBJECT_IDS;
if (ONLY && !SUBJECT_IDS.includes(ONLY)) { console.error("未知科目 " + ONLY); process.exit(2); }
const built = [];
for (const sid of targets) {
  const before = report.errors.length;
  const r = buildSubject(sid);
  built.push(r);
  const e = report.errors.length - before;
  console.log("── " + sid + " ── 新题 " + Object.values(r.stats.newByType).reduce((a, b) => a + b, 0) + " | 题库 " + r.bankMeta.total + " | 额外 " + r.extras + " | 错误 " + e);
  console.log("   题型(总): " + TYPE_ORDER.filter((t) => r.bankMeta[t]).map((t) => LETTER[t] + " " + r.bankMeta[t] + "（新增 " + r.stats.newByType[t] + "）").join("  "));
  console.log("   单选分布: " + JSON.stringify(r.stats.singlesDist) + " | 章节: " + Object.entries(r.stats.chapterCount).map(([k, v]) => k + ":" + v.total + "/[" + v.perPaper.join(",") + "]").join(" "));
}
const cases = buildCases();

if (report.warnings.length) { console.log("\n提示："); report.warnings.forEach((w) => console.log("  ! " + w)); }
if (report.errors.length) {
  console.log("\n✗ 发现 " + report.errors.length + " 个错误：");
  report.errors.slice(0, 60).forEach((e) => console.log("  - " + e));
  if (report.errors.length > 60) console.log("  … 其余 " + (report.errors.length - 60) + " 个省略");
  process.exit(1);
}

if (!DRY) {
  for (const r of built) {
    const sid = r.sid;
    const header = "/*\n * 研习室 · CCAA 五科备考站 —— " + SUBJ_MAP[sid].name + " 题库（含 5 套固定卷）\n"
      + " * 由 tools/build-bank.mjs 从 data/src/base-bank.json 与 data/src/src-" + sid + "-*.js 生成；\n"
      + " * 请改源文件后重新运行构建，不要直接手改本文件。\n"
      + " * 题量 " + r.bankMeta.total + "：" + TYPE_ORDER.filter((t) => r.bankMeta[t]).map((t) => LETTER[t] + " " + r.bankMeta[t]).join(" / ")
      + "；固定卷 5 套共 " + (r.bankMeta.total - r.extras) + " 题（卷间不重复），额外练习 " + r.extras + " 题。\n */\n";
    const body = "(function () {\n  \"use strict\";\n  var CCAA = (globalThis.CCAA = globalThis.CCAA || {});\n  CCAA.BANK = CCAA.BANK || {};\n  CCAA.BANK["
      + JSON.stringify(sid) + "] = " + JSON.stringify(r.bank) + ";\n})();\n";
    fs.writeFileSync(path.join(ROOT, "data", "questions-" + sid + ".js"), header + body, "utf8");
  }
  if (!ONLY) {
    const header = "/*\n * 研习室 · CCAA 五科备考站 —— 每章前端/研发模拟审核案例（37 章）\n"
      + " * 由 tools/build-bank.mjs 从 data/src/cases-*.js 生成；字段：title / scene / facts / evidence / judgment / followup。\n */\n";
    fs.writeFileSync(path.join(ROOT, "data", "cases.js"), header + "(function () {\n  \"use strict\";\n  var CCAA = (globalThis.CCAA = globalThis.CCAA || {});\n  CCAA.CASES = " + JSON.stringify(cases) + ";\n})();\n", "utf8");
  }
  console.log("\n✓ 已写入 " + built.length + " 个题库文件" + (ONLY ? "" : " + data/cases.js"));
} else {
  console.log("\n✓ 源文件校验通过（--dry 未写入）");
}
if (!ONLY && DRY) {
  // 也提示案例缺少情况
}
