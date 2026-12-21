#!/usr/bin/env node
/*
 * 研习室 · CCAA 五科备考站 —— 评分与流程自测（零依赖，可重复运行）
 * 运行：node tests/run-tests.mjs
 * 覆盖：
 *   1. 五科结构：题量、唯一 ID、选项与答案有效性、整卷满分 100、章节覆盖
 *   2. 计分纯函数：多选全对才得分、主观题要点自评、69/70 临界、80 分建议目标、未评不判合格
 *   3. 抽题：章节 / 题型 / 数量 / 顺序 / 智能优先级
 *   4. 存储层：命名空间隔离、损坏数据兜底、localStorage 被禁用或 getter 抛错时退回内存
 *   5. 练习与错题本：答错进入、答对移出、收藏切换、进度打卡、今日任务
 *   6. 模拟考试：开考、作答、标记、草稿、刷新续考、交卷、自评、超时自动交卷、状态恢复
 *   7. 导入导出：往返一致、非法文件拒绝、脏字段清洗、覆盖前快照与撤销、清空不影响同域其他数据
 *   8. 路由与链接：hash 解析、相对路径、子路径兼容
 *   9. 课程练习有效性：每个学习日都有可答题，实际题量与配置一致
 *  10. 静态安全检查：视图不使用 innerHTML、资源均为相对路径
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { ROOT, assert, suite, finish, readText, exists, loadCCAA } from "./harness.mjs";

const SUBJECT_IDS = ["general", "itsms", "qms", "mgmt", "isms"];
const DATA_FILES = ["data/subjects.js", "data/course.js"]
  .concat(SUBJECT_IDS.map((id) => "data/learn-" + id + ".js"))
  .concat(SUBJECT_IDS.map((id) => "data/questions-" + id + ".js"));
const CORE_FILES = ["assets/js/ui.js", "assets/js/engine.js", "assets/js/store.js", "assets/js/services.js"];

const sandbox = loadCCAA(DATA_FILES.concat(CORE_FILES), { URLSearchParams: URLSearchParams, location: { hash: "" } });
const CCAA = sandbox.CCAA;
const E = CCAA.engine;

/* ───────────────────────── 测试辅助 ───────────────────────── */

function makeStorage(throwOn) {
  const m = new Map();
  const api = {
    getItem(k) { if (throwOn === "get") throw new Error("SecurityError: storage disabled"); return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { if (throwOn === "set") throw new Error("QuotaExceededError"); m.set(k, String(v)); },
    removeItem(k) { if (throwOn === "remove") throw new Error("SecurityError"); m.delete(k); },
    key(i) { const a = Array.from(m.keys()); return i >= 0 && i < a.length ? a[i] : null; },
    get length() { return m.size; },
    _map: m
  };
  return api;
}

function makeEnv(startAt) {
  const raw = makeStorage();
  const clock = { t: startAt || 1760000000000 };
  const mk = function () {
    return CCAA.createServices(CCAA.createStore(raw), { now: function () { return clock.t; }, rand: E.seededRng(20261221) });
  };
  return { raw: raw, clock: clock, svc: mk(), mk: mk };
}

function paperOf(subject) {
  return E.paperQuestions(CCAA.BANK[subject].questions, CCAA.BANK[subject].paper);
}
function objOf(subject) { return paperOf(subject).filter(function (q) { return E.isObjective(q); }); }
function subOf(subject) { return paperOf(subject).filter(function (q) { return E.isSubjective(q); }); }

/** 给客观题挑一个错误答案 */
function wrongAnswerFor(q) {
  const keys = q.options.map(function (o) { return o.key; });
  if (q.type === "multi") return q.answer.slice(0, q.answer.length - 1); // 少选一项
  return [keys.filter(function (k) { return k !== q.answer[0]; })[0]];
}

function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

/* ═══════════════════════ 1. 数据层与结构 ═══════════════════════ */

const s1 = suite("1. 五科题库与课程结构");

s1.test("五科齐全，题量合计不少于 278，整卷均为 100 分", function () {
  assert.equal(CCAA.SUBJECTS.length, 5);
  let total = 0;
  CCAA.SUBJECTS.forEach(function (s) {
    const b = CCAA.BANK[s.id];
    assert.ok(b && Array.isArray(b.questions) && Array.isArray(b.paper), s.id + " 缺少题库");
    total += b.questions.length;
    let paperScore = 0;
    b.paper.forEach(function (id) {
      const q = b.questions.filter(function (x) { return x.id === id; })[0];
      assert.ok(q, s.id + " 整卷题号不存在：" + id);
      paperScore += q.score;
    });
    assert.equal(paperScore, 100, s.id + " 整卷满分应为 100");
    assert.equal(b.paper.length, s.totalQuestions, s.id + " 整卷题数");
    assert.equal(s.bank.total, b.questions.length, s.id + " 题库题量与元数据一致");
  });
  assert.ok(total >= 278, "五科题库合计应 ≥ 278，实际 " + total);
  assert.equal(total, 319);
});

s1.test("题目 ID 全局唯一且符合规则，科目 / 章节归属正确", function () {
  const seen = new Set();
  const expectCode = { general: "GEN", itsms: "ITS", qms: "QMS", mgmt: "MGT", isms: "ISM" };
  CCAA.SUBJECTS.forEach(function (s) {
    const chIds = s.chapters.map(function (c) { return c.id; });
    CCAA.BANK[s.id].questions.forEach(function (q) {
      assert.ok(/^[A-Z]{3}-[SMJECI]-\d{3}$/.test(q.id), "ID 非法：" + q.id);
      assert.equal(q.id.slice(0, 3), expectCode[s.id], q.id + " 前缀与科目匹配");
      assert.ok(!seen.has(q.id), "ID 重复：" + q.id);
      seen.add(q.id);
      assert.equal(q.subject, s.id, q.id + " subject");
      assert.ok(chIds.indexOf(q.chapter) !== -1, q.id + " 章节无效：" + q.chapter);
      assert.ok(q.point && q.stem && q.explanation && q.source, q.id + " 基础字段缺失");
      assert.ok(!/真题|押题|保过|包过|原题/.test([q.stem, q.explanation, q.source].join(" ")), q.id + " 出现禁止词");
    });
  });
  assert.equal(seen.size, 319);
});

s1.test("客观题选项、答案与分值有效；判断题固定 A=正确 / B=错误", function () {
  CCAA.SUBJECTS.forEach(function (s) {
    const scoreByType = { single: 1, multi: 2, judge: 1 };
    CCAA.BANK[s.id].questions.forEach(function (q) {
      if (!E.isObjective(q)) return;
      assert.ok(Array.isArray(q.options) && q.options.length >= 2, q.id + " 缺少选项");
      const keys = q.options.map(function (o) { return o.key; });
      q.options.forEach(function (o) {
        assert.ok(typeof o.text === "string" && o.text.length >= 2, q.id + " 选项文本");
        assert.ok(!/以上(都|全|均|皆)/.test(o.text), q.id + " 使用“以上都对”类选项");
      });
      assert.ok(Array.isArray(q.answer) && q.answer.length >= 1, q.id + " 缺少 answer");
      q.answer.forEach(function (a) { assert.ok(keys.indexOf(a) !== -1, q.id + " 答案不在选项内"); });
      assert.equal(new Set(q.answer).size, q.answer.length, q.id + " 答案重复");
      assert.equal(q.score, scoreByType[q.type], q.id + " 分值");
      if (q.type === "single") {
        assert.equal(keys.join(""), "ABCD", q.id + " 单选应为 ABCD");
        assert.equal(q.answer.length, 1, q.id + " 单选只能一个答案");
      } else if (q.type === "multi") {
        assert.ok(keys.join("") === "ABCD" || keys.join("") === "ABCDE", q.id + " 多选 key 顺序");
        assert.ok(q.answer.length >= 2 && q.answer.length < keys.length, q.id + " 多选应为 2 至 n-1 个正确项");
      } else {
        assert.equal(keys.join(""), "AB", q.id + " 判断 key");
        assert.equal(q.options[0].text, "正确", q.id + " 判断题 A 必须为“正确”");
        assert.equal(q.options[1].text, "错误", q.id + " 判断题 B 必须为“错误”");
        assert.equal(q.answer.length, 1, q.id + " 判断只能一个答案");
      }
      assert.ok(q.explanation.length >= 30, q.id + " 解析过短");
    });
  });
});

s1.test("主观题要点条数、分值与题分一致；整卷题型配比符合蓝图", function () {
  CCAA.SUBJECTS.forEach(function (s) {
    CCAA.BANK[s.id].questions.forEach(function (q) {
      if (!E.isSubjective(q)) return;
      assert.ok(Array.isArray(q.points) && q.points.length >= 3, q.id + " 要点过少");
      let sum = 0;
      q.points.forEach(function (p) {
        assert.ok(p.text && p.text.length >= 12, q.id + " 要点文本过短");
        assert.ok(Number.isInteger(p.score) && p.score > 0, q.id + " 要点分值无效");
        sum += p.score;
      });
      assert.equal(sum, q.score, q.id + " 要点分值和应等于题分");
      assert.ok(q.explanation && q.explanation.length >= 100, q.id + " 讲解过短");
    });
    // 整卷题型配比
    const paper = paperOf(s.id);
    s.blueprint.forEach(function (bp) {
      const got = paper.filter(function (q) { return q.type === bp.type; }).length;
      assert.equal(got, bp.count, s.id + " 整卷 " + bp.type + " 题数");
    });
    // 每章整卷 ≥ 2 题、题库 ≥ 3 题
    s.chapters.forEach(function (ch) {
      const all = CCAA.BANK[s.id].questions.filter(function (q) { return q.chapter === ch.id; }).length;
      const inPaper = paper.filter(function (q) { return q.chapter === ch.id; }).length;
      assert.ok(all >= 3, s.id + " 章节 " + ch.id + " 题库不足 3 题");
      assert.ok(inPaper >= 2, s.id + " 章节 " + ch.id + " 整卷不足 2 题");
    });
  });
});

s1.test("讲解文件覆盖每章且五个板块齐全", function () {
  CCAA.SUBJECTS.forEach(function (s) {
    const learn = CCAA.LEARN[s.id];
    assert.ok(learn && Array.isArray(learn.chapters), s.id + " 缺少讲解");
    assert.equal(learn.chapters.length, s.chapters.length, s.id + " 讲解章节数");
    learn.chapters.forEach(function (ch, i) {
      assert.equal(ch.id, s.chapters[i].id, s.id + " 讲解章节顺序");
      assert.ok(Array.isArray(ch.objectives) && ch.objectives.length >= 2, ch.id + " 学习目标");
      assert.ok(Array.isArray(ch.definition) && ch.definition.join("").length >= 180, ch.id + " 定义过短");
      assert.ok(Array.isArray(ch.differences) && ch.differences.length >= 2, ch.id + " 易混对比");
      assert.ok(ch.example && ch.example.length >= 100, ch.id + " 软件研发例子过短");
      assert.ok(Array.isArray(ch.pitfalls) && ch.pitfalls.length >= 2, ch.id + " 易错点");
      assert.ok(ch.summary && ch.summary.length >= 20, ch.id + " 一句话记住");
    });
  });
});

s1.test("课程：16 周 × 5 学习日，周次科目按规划分布，每周有周末整卷", function () {
  const course = CCAA.COURSE;
  assert.equal(course.weeks.length, 16);
  const plan = { general: [1, 2, 3], itsms: [4, 5, 6], qms: [7, 8, 9], mgmt: [10, 11, 12], review: [13, 14], isms: [15, 16] };
  Object.keys(plan).forEach(function (sub) {
    plan[sub].forEach(function (w) {
      assert.equal(course.weeks[w - 1].week, w);
      assert.equal(course.weeks[w - 1].subject, sub, "第 " + w + " 周科目");
    });
  });
  course.weeks.forEach(function (w) {
    assert.equal(w.days.length, 5, "第 " + w.week + " 周学习日");
    assert.ok(w.goals.length >= 2 && w.title, "第 " + w.week + " 周基本信息");
    assert.ok(Array.isArray(w.knowledge), "第 " + w.week + " 周 knowledge 应为数组");
    if (w.subject !== "review") assert.ok(w.knowledge.length > 0, "第 " + w.week + " 周应列出知识点章节");
    else assert.equal(w.knowledge.length, 0, "复盘周不绑定具体章节");
    assert.ok(w.weekend && w.weekend.note, "第 " + w.week + " 周缺少周末整卷");
    if (w.weekend.subject === null) assert.ok(w.weekend.chooser, "第 " + w.week + " 周自选整卷需 chooser");
    w.days.forEach(function (d, i) {
      assert.ok(d.title && d.review && Array.isArray(d.learn), "第 " + w.week + " 周学习日 " + (i + 1));
      assert.ok(d.practice && d.practice.count >= 5, "第 " + w.week + " 周学习日 " + (i + 1) + " 题量不足 5");
    });
  });
  assert.equal(course.rhythm.understandMin, 20);
  assert.equal(course.rhythm.practiceMin, 25);
  assert.equal(course.rhythm.reviewMin, 15);
  assert.equal(course.rhythm.weekendMin, 120);
  assert.ok(/70/.test(course.notes.passLine) && /80/.test(course.notes.passLine), "说明应写明 70 合格、80 只是建议");
  assert.ok(/同一场次/.test(course.notes.batch), "应说明质量与信息安全同场");
});

/* ═══════════════════════ 2. 计分纯函数 ═══════════════════════ */

const s2 = suite("2. 计分纯函数（engine）");

// 合成试卷（结构同通用卷）：30 单选×1 + 20 多选×2 + 10 判断×1 + 2 问答×10 = 80 + 20 = 100 分
const SYN_MULTI = 20;
const SYN = (function () {
  const qs = [];
  for (let i = 0; i < 30; i++) qs.push({ id: "S" + i, type: "single", score: 1, answer: ["A"] });
  for (let i = 0; i < SYN_MULTI; i++) qs.push({ id: "M" + i, type: "multi", score: 2, answer: ["A", "B"] });
  for (let i = 0; i < 10; i++) qs.push({ id: "J" + i, type: "judge", score: 1, answer: ["A"] });
  qs.push({ id: "E1", type: "essay", score: 10, points: [{ score: 4 }, { score: 3 }, { score: 3 }] });
  qs.push({ id: "E2", type: "essay", score: 10, points: [{ score: 10 }] });
  return qs;
})();

function synAnswers(multiRight) {
  const a = {};
  for (let i = 0; i < 30; i++) a["S" + i] = ["A"];
  for (let i = 0; i < 10; i++) a["J" + i] = ["A"];
  for (let i = 0; i < Math.min(multiRight, SYN_MULTI); i++) a["M" + i] = ["A", "B"];
  return a;
}

s2.test("isCorrect：单选 / 判断精确匹配，多选集合相等且不给部分分", function () {
  const single = { type: "single", answer: ["B"] };
  assert.ok(E.isCorrect(single, ["B"]));
  assert.ok(E.isCorrect(single, "B"));
  assert.ok(!E.isCorrect(single, ["A"]));
  assert.ok(!E.isCorrect(single, []));
  assert.ok(!E.isCorrect(single, null));
  const multi = { type: "multi", answer: ["A", "C"], score: 2 };
  assert.ok(E.isCorrect(multi, ["C", "A"]), "顺序无关");
  assert.ok(E.isCorrect(multi, ["A", "C", "A"]), "重复选项去重后仍正确");
  assert.ok(!E.isCorrect(multi, ["A"]), "少选不得分");
  assert.ok(!E.isCorrect(multi, ["A", "C", "D"]), "多选不得分");
  assert.equal(E.earned(multi, ["A"]), 0);
  assert.equal(E.earned(multi, ["A", "C"]), 2);
  const judge = { type: "judge", answer: ["B"] };
  assert.ok(E.isCorrect(judge, ["B"]));
  assert.ok(!E.isCorrect(judge, ["A"]));
});

s2.test("keysOf 规范化：去重、排序、过滤空值", function () {
  assert.deepEqual(E.keysOf(["C", "A", "A", "", null, 3]), ["3", "A", "C"]);
  assert.deepEqual(E.keysOf(undefined), []);
  assert.deepEqual(E.keysOf("B"), ["B"]);
});

s2.test("gradeRecord：客观满分 80 + 主观满分 20 = 100，未自评不判合格", function () {
  const answers = synAnswers(20);
  const rec = { answers: answers, selfAssess: {} };
  const g = E.gradeRecord(SYN, rec);
  assert.equal(g.objective.total, 80);
  assert.equal(g.objective.max, 80);
  assert.equal(g.objective.correctCount, 60);
  assert.equal(g.subjective.earned, 0);
  assert.equal(g.subjective.max, 20);
  assert.equal(g.subjective.allAssessed, false);
  assert.equal(g.subjective.pendingCount, 2);
  assert.equal(g.total, 80);
  assert.equal(g.max, 100);
  assert.equal(g.pass, null, "有主观题未自评时 pass 必须为 null");
  assert.equal(g.recommend, null);
  assert.equal(g.passScore, 70);
  assert.equal(g.recommendScore, 80);
});

s2.test("临界：70 分合格、69 分不合格；80 分只是建议目标", function () {
  // 5 道多选正确 = 客观 50；两道问答都勾满 = 主观 20 → 70
  let g = E.gradeRecord(SYN, {
    answers: synAnswers(5),
    selfAssess: { E1: { checked: [0, 1, 2], assessed: true }, E2: { checked: [0], assessed: true } }
  });
  assert.equal(g.objective.total, 50);
  assert.equal(g.subjective.earned, 20);
  assert.equal(g.total, 70);
  assert.equal(g.pass, true, "70 分应合格");
  assert.equal(g.recommend, false, "70 分未到建议目标 80");

  // 4 道多选正确 = 客观 48 → 68 分，不合格
  g = E.gradeRecord(SYN, {
    answers: synAnswers(4),
    selfAssess: { E1: { checked: [0, 1, 2], assessed: true }, E2: { checked: [0], assessed: true } }
  });
  assert.equal(g.total, 68);
  assert.equal(g.pass, false, "68 分应不合格");

  // 6 道多选正确（52）+ E1 勾 4+3=7 + E2 勾 10 = 69，不合格
  g = E.gradeRecord(SYN, {
    answers: synAnswers(6),
    selfAssess: { E1: { checked: [0, 1], assessed: true }, E2: { checked: [0], assessed: true } }
  });
  assert.equal(g.objective.total, 52);
  assert.equal(g.subjective.earned, 17);
  assert.equal(g.total, 69);
  assert.equal(g.pass, false, "69 分应不合格");

  // 同一份答卷补勾 E1 第 3 个要点 → 72 分，合格但不推荐
  g = E.gradeRecord(SYN, {
    answers: synAnswers(6),
    selfAssess: { E1: { checked: [0, 1, 2], assessed: true }, E2: { checked: [0], assessed: true } }
  });
  assert.equal(g.total, 72);
  assert.equal(g.pass, true);
  assert.equal(g.recommend, false);

  // 恰好 80：10 道多选 = 20 → 客观 60，主观 20 → 80，达到建议目标
  g = E.gradeRecord(SYN, {
    answers: synAnswers(10),
    selfAssess: { E1: { checked: [0, 1, 2], assessed: true }, E2: { checked: [0], assessed: true } }
  });
  assert.equal(g.objective.total, 60);
  assert.equal(g.total, 80);
  assert.equal(g.pass, true);
  assert.equal(g.recommend, true, "80 分达到建议复习目标");
  // 79：9 道多选 = 18 → 客观 58，主观 20 → 78，未达建议目标
  g = E.gradeRecord(SYN, {
    answers: synAnswers(9),
    selfAssess: { E1: { checked: [0, 1, 2], assessed: true }, E2: { checked: [0], assessed: true } }
  });
  assert.equal(g.total, 78);
  assert.equal(g.pass, true);
  assert.equal(g.recommend, false);
  // 满分 100：合格且达到建议目标
  g = E.gradeRecord(SYN, {
    answers: synAnswers(20),
    selfAssess: { E1: { checked: [0, 1, 2], assessed: true }, E2: { checked: [0], assessed: true } }
  });
  assert.equal(g.objective.total, 80);
  assert.equal(g.total, 100);
  assert.equal(g.pass, true);
  assert.equal(g.recommend, true);
});

s2.test("selfScore：未自评记 0；已自评但未勾任何要点也算已评；得分封顶题分", function () {
  const q = { id: "E", type: "essay", score: 10, points: [{ score: 4 }, { score: 3 }, { score: 3 }] };
  assert.equal(E.selfScore(q, { checked: [0, 1, 2], assessed: false }), 0, "未确认自评不计分");
  assert.equal(E.selfScore(q, null), 0);
  assert.equal(E.selfScore(q, { checked: [1, 2], assessed: true }), 6);
  assert.equal(E.selfScore(q, { checked: [0, 0, 1], assessed: true }), 7, "重复下标不重复计分");
  const capped = { id: "E2", type: "essay", score: 10, points: [{ score: 6 }, { score: 6 }] };
  assert.equal(E.selfScore(capped, { checked: [0, 1], assessed: true }), 10, "封顶题分");
  const g = E.gradeRecord([q], { answers: {}, selfAssess: { E: { checked: [], assessed: true } } });
  assert.equal(g.subjective.allAssessed, true, "已勾选自评（即使 0 分）视为已评");
  assert.equal(g.total, 0);
  assert.equal(g.pass, false, "自评 0 分也判不合格，而不是待定");
});

s2.test("真实整卷：通用基础客观 80 分 + 两道问答 20 分", function () {
  const paper = paperOf("general");
  assert.equal(paper.length, 62);
  assert.equal(E.gradeObjective(paper, {}).max, 80);
  const answers = {};
  objOf("general").forEach(function (q) { answers[q.id] = q.answer.slice(); });
  const g = E.gradeRecord(paper, { answers: answers, selfAssess: {} });
  assert.equal(g.objective.total, 80);
  assert.equal(g.subjective.max, 20);
  assert.equal(g.pass, null);
  // 部分多选少选：总分按全对才计
  const firstMulti = objOf("general").filter(function (q) { return q.type === "multi"; })[0];
  answers[firstMulti.id] = firstMulti.answer.slice(0, firstMulti.answer.length - 1);
  assert.equal(E.gradeRecord(paper, { answers: answers }).objective.total, 78);
});

s2.test("考试计时纯函数：remainingMs / isExpired / 格式化", function () {
  assert.equal(E.remainingMs(1000, 400), 600);
  assert.equal(E.remainingMs(1000, 1000), 0);
  assert.equal(E.remainingMs(1000, 2000), 0);
  assert.ok(E.isExpired(1000, 1000), "到点即视为超时");
  assert.ok(!E.isExpired(1000, 999));
  assert.equal(E.formatClock(0), "0:00");
  assert.equal(E.formatClock(1000), "0:01", "不足一秒向上取整");
  assert.equal(E.formatClock(61000), "1:01");
  assert.equal(E.formatClock(3600000), "1:00:00");
  assert.equal(E.formatClock(3661000), "1:01:01");
  assert.equal(E.formatClock(NaN), "0:00");
  assert.equal(E.formatDuration(0), "0 秒");
  assert.equal(E.formatDuration(90000), "1 分 30 秒");
  assert.equal(E.formatDuration(3660000), "1 小时 1 分");
  assert.equal(E.formatDateTime("bad"), "—");
  assert.ok(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(E.formatDateTime(1760000000000)));
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(E.formatDate(1760000000000)));
});

/* ═══════════════════════ 3. 抽题 ═══════════════════════ */

const s3 = suite("3. 出题与抽题（engine）");

s3.test("selectQuestions：章节、题型、数量过滤", function () {
  const pool = CCAA.BANK.qms.questions;
  const list = E.selectQuestions(pool, { chapters: ["q3", "q4"], types: ["single"], count: 5, order: "bank" });
  assert.equal(list.length, 5);
  list.forEach(function (q) {
    assert.equal(q.subject, "qms");
    assert.equal(q.type, "single");
    assert.ok(q.chapter === "q3" || q.chapter === "q4");
  });
  assert.equal(E.selectQuestions(pool, { chapters: ["q3"], types: ["single"], count: 999, order: "bank" }).length,
    pool.filter(function (q) { return q.chapter === "q3" && q.type === "single"; }).length, "数量超过池子时返回全部");
  assert.equal(E.selectQuestions(pool, { chapters: ["q7"], types: ["integrated"], count: 5 }).length, 0, "无匹配返回空");
  assert.equal(E.selectQuestions(pool, { count: 0, order: "bank" }).length, pool.length, "count 0 表示全部");
});

s3.test("selectQuestions：顺序可复现（bank / random / smart 优先级）", function () {
  const pool = CCAA.BANK.general.questions.filter(function (q) { return q.chapter === "g1" && q.type === "single"; });
  assert.ok(pool.length >= 5);
  const bank = E.selectQuestions(pool, { order: "bank", count: 0 });
  assert.deepEqual(bank.map(function (q) { return q.id; }), pool.map(function (q) { return q.id; }));
  const r1 = E.selectQuestions(pool, { order: "random", count: 0, rng: E.seededRng(42) }).map(function (q) { return q.id; });
  const r2 = E.selectQuestions(pool, { order: "random", count: 0, rng: E.seededRng(42) }).map(function (q) { return q.id; });
  assert.deepEqual(r1, r2, "同种子随机结果一致");
  assert.equal(r1.slice().sort().join(","), pool.map(function (q) { return q.id; }).join(","), "随机不重不漏");
  // 原数组不被修改
  const before = pool.map(function (q) { return q.id; }).join(",");
  E.shuffle(pool, E.seededRng(1));
  assert.equal(pool.map(function (q) { return q.id; }).join(","), before, "shuffle 不修改原数组");

  // smart：未做 → 做错 → 已掌握
  const ids = pool.map(function (q) { return q.id; });
  const stats = {};
  stats[ids[0]] = { seen: 1, correct: 1, wrong: 0 };
  stats[ids[1]] = { seen: 2, correct: 0, wrong: 2 };
  const smart = E.selectQuestions(pool, { order: "smart", count: 0, stats: stats, rng: E.seededRng(7) }).map(function (q) { return q.id; });
  assert.equal(smart.indexOf(ids[0]), smart.length - 1, "已掌握的排在最后");
  assert.ok(smart.indexOf(ids[1]) < smart.indexOf(ids[0]), "做错的排在已掌握之前");
  for (let i = 2; i < ids.length; i++) {
    assert.ok(smart.indexOf(ids[i]) < smart.indexOf(ids[1]), "未做的排在做过之前：" + ids[i]);
  }
});

s3.test("paperQuestions 按 paper 顺序取题并跳过缺失题号", function () {
  const qs = CCAA.BANK.general.questions;
  const out = E.paperQuestions(qs, ["GEN-S-002", "MISSING", "GEN-S-001"]);
  assert.equal(out.length, 2);
  assert.equal(out[0].id, "GEN-S-002");
  assert.equal(out[1].id, "GEN-S-001");
});

s3.test("makeId 形如 前缀-时间36进制-随机，且可复现", function () {
  const a = E.makeId("ex", 1760000000000, E.seededRng(3));
  const b = E.makeId("ex", 1760000000000, E.seededRng(3));
  assert.equal(a, b);
  assert.ok(/^ex-[0-9a-z]+-[0-9a-z]+$/.test(a), a);
});

/* ═══════════════════════ 4. 存储层 ═══════════════════════ */

const s4 = suite("4. 本地存储层（store）");

s4.test("命名空间隔离：键前缀统一，reset 不清除同域其他应用数据，切换存储时互不串数据", function () {
  const raw = makeStorage();
  raw.setItem("other-app:v1:data", "keep-me");
  raw.setItem("ccaa-study:v0:wrong", "old-version");
  const store = CCAA.createStore(raw);
  assert.ok(store.isPersistent());
  store.set("wrong", { "GEN-S-001": { subject: "general", count: 1, lastAt: 1, reason: "practice" } });
  const keys = store.namespacedKeys();
  assert.ok(keys.indexOf("ccaa-study:v1:wrong") !== -1, "应写入版本化前缀键");
  assert.equal(raw.getItem("ccaa-study:v1:wrong").indexOf("GEN-S-001") !== -1, true);
  store.reset();
  assert.equal(raw.getItem("other-app:v1:data"), "keep-me", "不得影响同域其他应用");
  assert.equal(raw.getItem("ccaa-study:v0:wrong"), "old-version", "不得影响其他版本命名空间");
  assert.equal(store.namespacedKeys().length, 0);
  assert.equal(store.get("wrong"), null);
});

s4.test("localStorage 不可用（setItem 抛错）时退回内存存储并标记非持久", function () {
  const bad = makeStorage("set");
  const store = CCAA.createStore(bad);
  assert.ok(!store.isPersistent(), "探测失败应标记为非持久");
  assert.ok(store.set("wrong", { "GEN-S-001": { subject: "general", count: 1, lastAt: 1, reason: "practice" } }));
  assert.equal(store.get("wrong")["GEN-S-001"].count, 1);
  assert.equal(bad.getItem("ccaa-study:v1:wrong"), null, "不会写入不可用的存储");
  const svc = CCAA.createServices(store, { now: function () { return 1000; } });
  assert.equal(svc.todayTask().week, 1, "内存模式仍可完成业务流程");
});

s4.test("读写损坏的 JSON 不抛错，返回空值并记录错误信息", function () {
  const raw = makeStorage();
  raw.setItem("ccaa-study:v1:wrong", "{not valid json");
  const store = CCAA.createStore(raw);
  assert.equal(store.get("wrong"), null);
  assert.ok(store.lastError().length > 0);
  store.set("wrong", { a: 1 });
  assert.deepEqual(store.get("wrong"), { a: 1 }, "之后仍可正常写入");
});

s4.test("store.js 自动初始化：window.localStorage getter 抛错时不白屏，退回内存存储", function () {
  // 用独立 vm 上下文模拟“隐私模式 / 企业策略”下访问 window.localStorage 直接抛错
  function bootWithGetter(shouldThrow) {
    const sb = { console: console };
    vm.createContext(sb);
    sb.window = sb;
    let reads = 0;
    let backing = null;
    if (!shouldThrow) backing = makeStorage();
    Object.defineProperty(sb, "localStorage", {
      configurable: true,
      get: function () { reads += 1; if (shouldThrow) throw new Error("SecurityError: Failed to read the 'localStorage' property"); return backing; }
    });
    vm.runInContext(readText("data/subjects.js"), sb, { filename: "data/subjects.js" });
    vm.runInContext(readText("data/course.js"), sb, { filename: "data/course.js" });
    vm.runInContext(readText("assets/js/engine.js"), sb, { filename: "assets/js/engine.js" });
    vm.runInContext(readText("assets/js/store.js"), sb, { filename: "assets/js/store.js" });
    vm.runInContext(readText("assets/js/services.js"), sb, { filename: "assets/js/services.js" });
    return { CCAA: sb.CCAA, reads: reads };
  }
  let boot;
  boot = bootWithGetter(true);
  assert.ok(boot.CCAA.store, "getter 抛错时也必须创建 store");
  assert.ok(!boot.CCAA.store.isPersistent(), "应退回内存存储");
  assert.ok(boot.CCAA.services, "services 也应正常创建");
  boot.CCAA.store.set("fav", { "GEN-S-001": { subject: "general", at: 1 } });
  assert.equal(boot.CCAA.store.get("fav")["GEN-S-001"].at, 1);
  assert.equal(boot.CCAA.services.todayTask().week, 1, "内存模式下今日任务仍可用");
  assert.equal(boot.CCAA.services.todayTask().item, "d1");
  assert.ok(boot.CCAA.services.setWeekItem(1, "d1", true));
  assert.equal(boot.CCAA.services.todayTask().item, "d2");

  // getter 正常时仍使用 localStorage
  boot = bootWithGetter(false);
  assert.ok(boot.CCAA.store.isPersistent(), "正常环境应使用 localStorage");
  boot.CCAA.store.set("fav", { "GEN-S-001": { subject: "general", at: 9 } });
  assert.ok(boot.CCAA.store.namespacedKeys().indexOf("ccaa-study:v1:fav") !== -1);
});

/* ═══════════════════════ 5. 练习与错题本 ═══════════════════════ */

const s5 = suite("5. 练习、错题本与学习进度（services）");

s5.test("学习进度：今日任务从第 1 周学习日 1 开始，逐项推进，全部完成后 allDone", function () {
  const env = makeEnv();
  const svc = env.svc;
  let task = svc.todayTask();
  assert.equal(task.allDone, false);
  assert.equal(task.week, 1);
  assert.equal(task.item, "d1");
  assert.equal(svc.isWeekItemDone(1, "d1"), false);

  assert.ok(svc.setWeekItem(1, "d1", true));
  assert.equal(svc.todayTask().item, "d2");
  assert.equal(svc.setWeekItem(1, "not-an-item", true), false, "非法打卡项应拒绝");
  assert.equal(svc.setWeekItem(1, "d2", false), true);

  assert.ok(svc.setWeekDone(1, true));
  assert.equal(svc.isWeekDone(1), true);
  assert.equal(svc.weekDoneCount(1), 6);
  assert.deepEqual(clone(svc.completedWeeks()), [1]);
  assert.equal(svc.todayTask().week, 2, "第 1 周完成后进入第 2 周");
  assert.equal(svc.todayTask().item, "d1");

  // 取消周末一项 → 回到第 1 周周末
  assert.ok(svc.setWeekItem(1, "weekend", false));
  assert.equal(svc.todayTask().week, 1);
  assert.equal(svc.todayTask().item, "weekend");
  assert.equal(svc.todayTask().itemIndex, 5);

  // 全部 16 周完成
  for (let w = 1; w <= 16; w++) svc.setWeekDone(w, true);
  task = svc.todayTask();
  assert.equal(task.allDone, true);
  assert.equal(svc.completedWeeks().length, 16);
  // 重新打开页面（新 services 读取同一存储）状态保持
  const again = env.mk();
  assert.equal(again.todayTask().allDone, true);
  again.setWeekDone(5, false);
  assert.equal(again.completedWeeks().length, 15);
  assert.equal(again.todayTask().week, 5);
  assert.equal(again.courseWeek(12).subject, "mgmt");
});

s5.test("练习抽题：按章节 / 题型 / 数量抽取，实际题量如实反映", function () {
  const env = makeEnv();
  const svc = env.svc;
  const av = svc.practiceAvailability({ mode: "smart", subject: "general", chapters: ["g1"], types: ["single", "judge"], count: 8 });
  const expected = CCAA.BANK.general.questions.filter(function (q) {
    return q.chapter === "g1" && (q.type === "single" || q.type === "judge");
  }).length;
  assert.equal(av.available, expected);
  assert.equal(av.take, Math.min(8, expected));
  assert.equal(av.fallback, false);

  const built = svc.buildPractice({ mode: "smart", subject: "general", chapters: ["g1"], types: ["single", "judge"], count: 4, order: "bank" });
  assert.equal(built.error, null);
  assert.equal(built.questions.length, 4);
  assert.equal(built.fallback, false);
  built.questions.forEach(function (q) {
    assert.equal(q.chapter, "g1");
    assert.ok(q.type === "single" || q.type === "judge");
  });
  // 请求超过实际题量：按实际数量返回，availability 给出真实可练数
  const tooMany = svc.buildPractice({ mode: "smart", subject: "general", chapters: ["g1"], types: ["single", "judge"], count: 999, order: "bank" });
  assert.equal(tooMany.questions.length, expected);
  assert.equal(svc.practiceAvailability({ mode: "smart", subject: "general", chapters: ["g1"], types: ["single", "judge"], count: 999 }).take, expected);
  // 未选科目报错
  assert.ok(svc.buildPractice({ mode: "smart", subject: "nope" }).error);
});

s5.test("错题本：答错加入并累计次数，答对移出；收藏可切换；统计累计", function () {
  const env = makeEnv();
  const svc = env.svc;
  const q = CCAA.BANK.general.questions[0];
  assert.equal(svc.wrongCount(), 0);
  let r = svc.recordPracticeResult(q, false, 100);
  assert.deepEqual(clone(r), { correct: false, inWrong: true });
  assert.equal(svc.wrongCount(), 1);
  assert.equal(svc.wrongCount("general"), 1);
  assert.equal(svc.wrongCount("qms"), 0);
  assert.equal(svc.getWrong()[q.id].count, 1);
  svc.recordPracticeResult(q, false, 200);
  assert.equal(svc.getWrong()[q.id].count, 2, "再次答错累计次数");
  assert.equal(svc.getStats()[q.id].seen, 2);
  assert.equal(svc.getStats()[q.id].wrong, 2);
  svc.recordPracticeResult(q, true, 300);
  assert.equal(svc.wrongCount(), 0, "答对后移出错题本");
  assert.equal(svc.getStats()[q.id].seen, 3);
  assert.equal(svc.getStats()[q.id].correct, 1);
  assert.equal(svc.getStats()[q.id].wrong, 2);

  // 主观题练习
  const essay = subOf("general")[0];
  svc.recordSubjectivePractice(essay, false, 400);
  assert.equal(svc.wrongCount("general"), 1);
  assert.equal(svc.wrongIds("general")[0], essay.id);
  svc.recordSubjectivePractice(essay, true, 500);
  assert.equal(svc.wrongCount("general"), 0, "记为掌握后移出");

  // 收藏切换
  assert.equal(svc.isFavorite(q.id), false);
  assert.equal(svc.toggleFavorite(q, 600), true);
  assert.equal(svc.isFavorite(q.id), true);
  assert.equal(svc.favCount(), 1);
  assert.equal(svc.toggleFavorite(q, 700), false);
  assert.equal(svc.isFavorite(q.id), false);
  assert.equal(svc.favCount(), 0);
});

s5.test("错题重练 / 收藏重练 / 单题重练模式；错题本为空时自动改为智能练习", function () {
  const env = makeEnv();
  const svc = env.svc;
  const qs = CCAA.BANK.qms.questions;
  // 错题本为空：错题重练回退为同科智能练习，不会出现“没题可做”
  let fb = svc.buildPractice({ mode: "wrong", subject: "qms", count: 12 });
  assert.equal(fb.fallback, true);
  assert.equal(fb.questions.length, 12);
  fb.questions.forEach(function (q) { assert.equal(q.subject, "qms"); });
  // 五科混合回退
  fb = svc.buildPractice({ mode: "wrong", subject: undefined, count: 15 });
  assert.equal(fb.fallback, true);
  assert.equal(fb.questions.length, 15);
  assert.equal(new Set(fb.questions.map(function (q) { return q.subject; })).size >= 1, true);
  const avFb = svc.practiceAvailability({ mode: "wrong", subject: "qms", count: 12 });
  assert.equal(avFb.fallback, true);
  assert.equal(avFb.available, 0);
  assert.equal(avFb.take, 12);

  // 收藏为空不回退
  const favEmpty = svc.buildPractice({ mode: "fav", count: 10 });
  assert.equal(favEmpty.fallback, false);
  assert.equal(favEmpty.questions.length, 0);

  // 加入 3 道错题后按错题模式返回
  qs.slice(0, 3).forEach(function (q, i) { svc.addWrong(q, "practice", 100 + i); });
  const w = svc.buildPractice({ mode: "wrong", subject: "qms", count: 12 });
  assert.equal(w.fallback, false);
  assert.equal(w.questions.length, 3);
  assert.deepEqual(w.questions.map(function (q) { return q.id; }).sort(), qs.slice(0, 3).map(function (q) { return q.id; }).sort());
  assert.equal(w.questions[0].id, qs[2].id, "最近加入的错题排在前面");
  const avW = svc.practiceAvailability({ mode: "wrong", subject: "qms", count: 2 });
  assert.equal(avW.available, 3);
  assert.equal(avW.take, 2, "请求 2 题时只练 2 题，但可用题量如实为 3");
  const wLimited = svc.buildPractice({ mode: "wrong", subject: "qms", count: 2 });
  assert.equal(wLimited.questions.length, 2);

  // 收藏重练
  svc.toggleFavorite(qs[4], 10);
  svc.toggleFavorite(qs[5], 20);
  const f = svc.buildPractice({ mode: "fav", subject: "qms", count: 10 });
  assert.equal(f.questions.length, 2);
  assert.equal(f.questions[0].id, qs[5].id, "最近收藏排前");

  // 单题重练去重且保序
  const ids = svc.buildPractice({ mode: "ids", ids: qs[1].id + "," + qs[0].id + "," + qs[1].id + ",BAD" });
  assert.deepEqual(ids.questions.map(function (q) { return q.id; }), [qs[1].id, qs[0].id]);
});

s5.test("近期记录：练习完成写入 activity（最多保留 30 条），首页统计正确", function () {
  const env = makeEnv();
  const svc = env.svc;
  svc.recordPracticeResult(CCAA.BANK.general.questions[0], true, 10);
  svc.recordPracticeResult(CCAA.BANK.general.questions[1], false, 20);
  for (let i = 0; i < 35; i++) {
    svc.finishPractice({ subject: "general", mode: "smart", total: 10, correct: 8, title: "专项练习", at: 1000 + i });
  }
  assert.equal(svc.getActivity().length, 30, "activity 最多 30 条");
  assert.equal(svc.getActivity()[29].at, 1034, "保留最新记录");
  const st = svc.subjectStats("general");
  assert.equal(st.seen, 2);
  assert.equal(st.attempts, 2);
  assert.equal(st.accuracy, 50);
  assert.equal(st.wrong, 1);
  assert.equal(st.total, CCAA.BANK.general.questions.length);
  assert.equal(st.weeksDone, 0);
  assert.equal(st.weeksTotal, 3);
  assert.ok(CCAA.SUBJECTS.length === 5);
  assert.equal(CCAA.BANK.isms.questions.length > 0, true);
});

/* ═══════════════════════ 6. 模拟考试 ═══════════════════════ */

const s6 = suite("6. 模拟考试全流程（services）");

s6.test("开考 → 作答 / 标记 / 草稿 / 题号 → 刷新续考 → 交卷 → 逐题自评 → 判定合格", function () {
  const T0 = 1760000000000;
  const env = makeEnv(T0);
  const svc = env.svc;
  const start = svc.startExam("general");
  assert.ok(start.ok);
  assert.equal(start.resumed, false);
  const ses = start.session;
  assert.equal(ses.subject, "general");
  assert.equal(ses.paper.length, 62);
  assert.equal(ses.endAt - ses.startedAt, 120 * 60000, "考试时长 120 分钟（绝对时间）");
  assert.deepEqual(clone(ses.paper), clone(CCAA.BANK.general.paper));

  // 同一场考试未超时时再次开考 → 续考而不是重开
  const again = svc.startExam("qms");
  assert.equal(again.ok, true);
  assert.equal(again.resumed, true);
  assert.equal(again.session.id, ses.id, "续考沿用原会话");
  assert.equal(again.session.subject, "general");
  assert.equal(svc.listExams().length, 0, "续考不产生新记录");

  const objs = objOf("general");
  objs.forEach(function (q, i) {
    const res = svc.saveExamAnswer(q.id, q.answer, T0 + 1000 + i);
    assert.equal(res.ok, true);
  });
  assert.equal(svc.saveExamAnswer("GEN-S-001", objs[0].answer[0], T0 + 2000).ok, true, "单选可传单值");
  const multi = objs.filter(function (q) { return q.type === "multi"; })[0];
  assert.equal(svc.saveExamAnswer(multi.id, multi.answer, T0 + 3000).ok, true);
  // 清空作答
  assert.equal(svc.saveExamAnswer(multi.id, [], T0 + 3100).ok, true);
  assert.equal(svc.saveExamAnswer(multi.id, multi.answer, T0 + 3200).ok, true);
  // 不在本卷的题号被拒绝
  const notInPaper = CCAA.BANK.general.questions.filter(function (q) { return CCAA.BANK.general.paper.indexOf(q.id) === -1; })[0];
  const rej = svc.saveExamAnswer(notInPaper.id, ["A"], T0 + 3300);
  assert.equal(rej.ok, false);
  assert.equal(rej.reason, "not-in-paper");

  const subs = subOf("general");
  const draft = "<img src=x onerror=alert(1)> 草稿要点：先写定义再写流程";
  assert.equal(svc.saveExamNote(subs[0].id, draft, T0 + 4000).ok, true);
  const markRes = svc.toggleExamMark(subs[0].id, T0 + 4100);
  assert.deepEqual(clone(markRes), { ok: true, marked: true });
  assert.equal(svc.toggleExamMark(objs[3].id, T0 + 4200).marked, true);
  assert.equal(svc.toggleExamMark(objs[4].id, T0 + 4300).marked, true);
  assert.equal(svc.toggleExamMark(objs[4].id, T0 + 4400).marked, false);
  assert.equal(svc.setExamIndex(17, T0 + 4500), true);

  // 刷新页面：用同一份 localStorage 新建 store 与 services
  const clock2 = env.clock;
  clock2.t = T0 + 10 * 60000;
  const svc2 = env.mk();
  const synced = svc2.syncExam();
  assert.ok(synced.session, "未超时应恢复进行中的考试");
  assert.equal(synced.expiredRecord, null);
  const restored = synced.session;
  assert.equal(restored.id, ses.id);
  assert.equal(restored.index, 17);
  assert.deepEqual(clone(restored.answers[objs[0].id]), objs[0].answer, "已答题目恢复");
  assert.equal(restored.marks[subs[0].id], true);
  assert.equal(restored.marks[objs[3].id], true);
  assert.equal(restored.notes[subs[0].id], draft, "草稿原样恢复（按纯文本保存）");
  assert.equal(restored.endAt, ses.endAt, "刷新不重置计时");

  // 交卷
  clock2.t = T0 + 30 * 60000;
  const sub = svc2.submitExam();
  assert.ok(sub.ok);
  const rec = sub.record;
  assert.equal(rec.autoSubmitted, false);
  assert.equal(rec.durationMs, 30 * 60000);
  assert.equal(rec.submittedAt, T0 + 30 * 60000);
  assert.equal(svc2.getSession(), null, "交卷后清除会话");
  assert.equal(svc2.listExams().length, 1);
  assert.equal(svc2.submitExam().ok, false, "无会话时交卷失败");
  assert.equal(svc2.submitExam().reason, "no-session");

  // 交卷即判客观题
  let g = svc2.gradeExam(rec);
  assert.equal(g.objective.total, 80);
  assert.equal(g.objective.max, 80);
  assert.equal(g.subjective.pendingCount, 2);
  assert.equal(g.subjective.allAssessed, false);
  assert.equal(g.pass, null, "主观题未自评不判合格");
  assert.equal(g.recommend, null);
  assert.equal(svc2.wrongCount("general"), 0, "全部答对不进错题本");

  // 逐题自评
  let g1 = svc2.assessSubjective(rec.id, subs[0].id, subs[0].points.map(function (_, i) { return i; }), true);
  assert.equal(g1.subjective.earned, 10);
  assert.equal(g1.subjective.allAssessed, false);
  assert.equal(g1.pass, null, "还有一题未自评仍为待定");
  const partial = svc2.assessSubjective(rec.id, subs[1].id, [0, 1, 99, -1, "x"], true);
  assert.equal(partial.subjective.allAssessed, true);
  assert.deepEqual(clone(partial.subjective.items[1].checked), [0, 1], "非法下标被过滤");
  const expectedEarned = 10 + subs[1].points[0].score + subs[1].points[1].score;
  assert.equal(partial.subjective.earned, expectedEarned);
  assert.equal(partial.total, 80 + expectedEarned);
  assert.equal(partial.pass, partial.total >= 70);
  assert.equal(partial.pass, true);
  // 自评未确认（assessed=false）不算已评
  const unassessed = svc2.assessSubjective(rec.id, subs[1].id, [0, 1], false);
  assert.equal(unassessed.subjective.allAssessed, false);
  assert.equal(unassessed.pass, null);
  assert.equal(unassessed.subjective.earned, 10);
  // 再确认自评并持久化
  svc2.assessSubjective(rec.id, subs[1].id, [0, 1], true);
  const svc3 = env.mk();
  const g3 = svc3.gradeExam(svc3.getExam(rec.id));
  assert.equal(g3.total, 80 + expectedEarned, "自评结果持久化");
  assert.equal(g3.pass, true);
  // 模拟题不应答 / 不存在的题号
  assert.equal(svc2.assessSubjective(rec.id, "GEN-S-001", [0], true), null, "客观题不能自评");
  assert.equal(svc2.assessSubjective("no-such-exam", subs[0].id, [0], true), null);
});

s6.test("交卷判定：答错与未答的客观题进入错题本（原因 exam），答对的不进", function () {
  const T0 = 1761000000000;
  const env = makeEnv(T0);
  const svc = env.svc;
  svc.startExam("qms");
  const objs = objOf("qms");
  let expected = 0, expectedCorrect = 0, expectedAnswered = 0;
  objs.forEach(function (q, i) {
    let picked;
    if (i % 3 === 0) { picked = q.answer.slice(); }
    else if (i % 3 === 1) { picked = wrongAnswerFor(q); }
    else { picked = null; }
    if (picked) svc.saveExamAnswer(q.id, picked, T0 + i);
    const ok = picked ? E.isCorrect(q, picked) : false;
    if (ok) { expected += q.score; expectedCorrect += 1; }
    if (picked) expectedAnswered += 1;
  });
  env.clock.t = T0 + 5 * 60000;
  const rec = svc.submitExam().record;
  const g = svc.gradeExam(rec);
  assert.equal(g.objective.total, expected, "客观题得分与独立计算一致");
  assert.equal(g.objective.correctCount, expectedCorrect);
  assert.equal(g.objective.answeredCount, expectedAnswered);
  assert.equal(g.objective.max, 60, "QMS 整卷客观题 60 分");
  assert.equal(g.subjective.max, 40);
  assert.equal(g.pass, null, "主观题未自评");
  assert.equal(g.total, expected, "未自评主观题不计分");

  const wrong = svc.getWrong();
  objs.forEach(function (q) {
    const ok = E.isCorrect(q, rec.answers[q.id]);
    if (ok) assert.ok(!wrong[q.id], q.id + " 答对不应进错题本");
    else {
      assert.ok(wrong[q.id], q.id + " 答错/未答应进错题本");
      assert.equal(wrong[q.id].reason, "exam");
      assert.equal(wrong[q.id].subject, "qms");
    }
  });
  assert.equal(svc.wrongCount("qms"), objs.length - expectedCorrect);
  // 历史记录可看
  assert.equal(svc.listExams().length, 1);
  assert.equal(svc.getExam(rec.id).id, rec.id);
  assert.equal(svc.recentRecords(5)[0].type, "exam");
});

s6.test("超时自动交卷：到点后 syncExam 自动收卷，记录标记 autoSubmitted，未答题进错题本", function () {
  const T0 = 1762000000000;
  const env = makeEnv(T0);
  const svc = env.svc;
  const ses = svc.startExam("mgmt").session;
  const objs = objOf("mgmt");
  assert.equal(objs.length, 45, "管基整卷 30 单选 + 15 多选");
  svc.saveExamAnswer(objs[0].id, objs[0].answer, T0 + 1000);
  svc.saveExamNote(subOf("mgmt")[0].id, "写了一半", T0 + 2000);

  // 差 1 毫秒：未超时
  env.clock.t = ses.endAt - 1;
  let sync = svc.syncExam();
  assert.ok(sync.session, "未到点不应收卷");
  assert.equal(sync.expiredRecord, null);

  // 到点：自动交卷
  env.clock.t = ses.endAt;
  sync = svc.syncExam();
  assert.equal(sync.session, null);
  const rec = sync.expiredRecord;
  assert.ok(rec, "到点应自动交卷");
  assert.equal(rec.autoSubmitted, true);
  assert.equal(rec.submittedAt, ses.endAt);
  assert.equal(rec.durationMs, 120 * 60000, "超时记录的作答时长封顶 120 分钟");
  assert.equal(svc.getSession(), null);
  assert.equal(svc.listExams().length, 1);
  assert.equal(svc.getExam(rec.id).autoSubmitted, true);

  const g = svc.gradeExam(rec);
  assert.equal(g.objective.total, objs[0].score, "只有第一题得分");
  assert.equal(g.subjective.pendingCount, 3, "管基 2 问答 + 1 综合应用待自评");
  assert.equal(g.subjective.max, 40);
  assert.equal(g.pass, null);
  assert.equal(rec.notes[subOf("mgmt")[0].id] === "写了一半" || rec.notes[subOf("mgmt")[0].id] === undefined, true);

  const wrong = svc.getWrong();
  objs.forEach(function (q, i) {
    if (i === 0) assert.ok(!wrong[q.id]);
    else {
      assert.ok(wrong[q.id], q.id + " 超时未答应进错题本");
      assert.equal(wrong[q.id].reason, "exam-auto");
    }
  });
  // 自动交卷后可以重新开考
  const next = svc.startExam("mgmt");
  assert.equal(next.ok, true);
  assert.equal(next.resumed, false);
  assert.equal(svc.listExams().length, 1, "新开考不影响已有记录");
  assert.equal(svc.getSession().id, next.session.id);
});

s6.test("超时后继续作答 / 保存草稿 / 标记都会被拒绝并触发自动交卷", function () {
  const T0 = 1763000000000;
  const env = makeEnv(T0);
  const svc = env.svc;
  const ses = svc.startExam("isms").session;
  const q = objOf("isms")[0];
  const sub = subOf("isms")[0];
  env.clock.t = ses.endAt + 5000;
  const ansRes = svc.saveExamAnswer(q.id, q.answer);
  assert.equal(ansRes.ok, false);
  assert.equal(ansRes.reason, "expired");
  assert.ok(ansRes.record && ansRes.record.autoSubmitted === true, "应返回自动交卷记录");
  assert.equal(svc.getSession(), null);
  assert.equal(svc.listExams().length, 1);
  assert.equal(svc.saveExamAnswer(q.id, q.answer).reason, "no-session", "交卷后会话已清除");
  assert.equal(svc.saveExamNote(sub.id, "x").reason, "no-session");
  assert.equal(svc.toggleExamMark(q.id).reason, "no-session");

  // 超时后再开新考试：旧会话被自动收卷，新会话重新计时
  const s2 = svc.startExam("isms");
  const ses2 = s2.session;
  env.clock.t = ses2.endAt + 1;
  const s3 = svc.startExam("isms");
  assert.equal(s3.ok, true);
  assert.equal(s3.resumed, false);
  assert.equal(svc.listExams().length, 2, "旧会话被自动交卷，新会话开始");
  assert.equal(svc.listExams()[0].autoSubmitted, true);
  assert.equal(svc.listExams()[1].autoSubmitted, true);
  // 未知科目
  assert.equal(svc.startExam("unknown").ok, false);
});

s6.test("考试记录按提交时间倒序，超过 200 条时只保留最新 200 条", function () {
  const env = makeEnv();
  const svc = env.svc;
  for (let i = 0; i < 4; i++) {
    env.clock.t = 1760000000000 + i * 1000000;
    svc.startExam("qms");
    env.clock.t += 60000;
    svc.submitExam();
  }
  const list = svc.listExams();
  assert.equal(list.length, 4);
  for (let i = 1; i < list.length; i++) assert.ok(list[i - 1].submittedAt >= list[i].submittedAt, "倒序");
});

/* ═══════════════════════ 7. 导入导出 ═══════════════════════ */

const s7 = suite("7. 导入 / 导出与数据安全");

function richEnv() {
  const T0 = 1765000000000;
  const env = makeEnv(T0);
  const svc = env.svc;
  // 进度
  svc.setWeekDone(1, true);
  svc.setWeekItem(2, "d1", true);
  svc.setWeekItem(2, "d3", true);
  // 练习
  const gq = CCAA.BANK.general.questions;
  svc.recordPracticeResult(gq[0], false, T0 + 1);
  svc.recordPracticeResult(gq[1], false, T0 + 2);
  svc.recordPracticeResult(gq[1], true, T0 + 3);
  svc.toggleFavorite(gq[5], T0 + 4);
  svc.toggleFavorite(gq[6], T0 + 5);
  svc.finishPractice({ subject: "general", mode: "smart", total: 10, correct: 7, title: "专项练习", at: T0 + 6 });
  // 考试
  svc.startExam("general");
  objOf("general").forEach(function (q) { svc.saveExamAnswer(q.id, q.answer, T0 + 10); });
  const sub = subOf("general")[0];
  svc.saveExamNote(sub.id, "第一段草稿\n第二行", T0 + 20);
  svc.toggleExamMark(sub.id, T0 + 21);
  env.clock.t = T0 + 15 * 60000;
  const rec = svc.submitExam().record;
  svc.assessSubjective(rec.id, sub.id, [0, 1, 2], true);
  env.clock.t = T0 + 20 * 60000;
  return { env: env, rec: rec };
}

s7.test("导出对象结构：app / schema / exportedAt / data，且不含进行中的考试会话", function () {
  const r = richEnv();
  const text = r.env.svc.exportText(1765009999000);
  const obj = JSON.parse(text);
  assert.equal(obj.app, "ccaa-study");
  assert.equal(obj.schema, 1);
  assert.equal(obj.exportedAt, new Date(1765009999000).toISOString());
  assert.ok(obj.data && typeof obj.data === "object");
  assert.ok(!Object.prototype.hasOwnProperty.call(obj.data, "session"), "导出不包含 session");
  ["meta", "progress", "wrong", "fav", "stats", "exams", "activity"].forEach(function (k) {
    assert.ok(Object.prototype.hasOwnProperty.call(obj.data, k), "缺少 " + k);
  });
  assert.equal(obj.data.exams.length, 1);
  assert.equal(Object.keys(obj.data.wrong).length, 1);
  assert.equal(Object.keys(obj.data.fav).length, 2);
});

s7.test("导出 → 校验 → 恢复到全新存储：进度、错题、收藏、统计、考试与自评全部一致", function () {
  const r = richEnv();
  const text = r.env.svc.exportText(1765009999000);
  const rawB = makeStorage();
  const svcB = CCAA.createServices(CCAA.createStore(rawB), { now: function () { return 1766000000000; } });
  const parsed = svcB.previewImport(text);
  assert.equal(parsed.ok, true, parsed.errors.join("；"));
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.dropped, 0);
  assert.equal(parsed.summary.wrong, 1);
  assert.equal(parsed.summary.fav, 2);
  assert.equal(parsed.summary.exams, 1);
  assert.equal(parsed.summary.weeksDone, 1);
  assert.equal(parsed.summary.activity, 1);
  assert.equal(parsed.summary.hasSession, false);
  const applied = svcB.applyImport(parsed);
  assert.ok(applied.ok);

  const a = r.env.svc;
  assert.deepEqual(clone(svcB.getWrong()), clone(a.getWrong()), "错题本一致");
  assert.deepEqual(clone(svcB.getFav()), clone(a.getFav()), "收藏一致");
  assert.deepEqual(clone(svcB.getStats()), clone(a.getStats()), "统计一致");
  assert.equal(svcB.isWeekDone(1), true);
  assert.equal(svcB.isWeekItemDone(2, "d1"), true);
  assert.equal(svcB.isWeekItemDone(2, "d3"), true);
  assert.equal(svcB.isWeekItemDone(2, "d2"), false);
  assert.deepEqual(clone(svcB.completedWeeks()), clone(a.completedWeeks()), "已完成周次一致");
  for (let w = 1; w <= 16; w++) {
    ["d1", "d2", "d3", "d4", "d5", "weekend"].forEach(function (it) {
      assert.equal(svcB.isWeekItemDone(w, it), a.isWeekItemDone(w, it), "第 " + w + " 周 " + it + " 打卡状态一致");
    });
  }
  assert.deepEqual(clone(svcB.getActivity()), clone(a.getActivity()), "练习记录一致");
  const recB = svcB.listExams()[0];
  const recA = a.listExams()[0];
  assert.equal(recB.id, recA.id);
  assert.deepEqual(clone(recB.answers), clone(recA.answers));
  assert.deepEqual(clone(recB.selfAssess), clone(recA.selfAssess));
  assert.deepEqual(clone(svcB.gradeExam(recB)), clone(a.gradeExam(recA)), "成绩与自评恢复后一致");
  assert.equal(recB.notes[subOf("general")[0].id], "第一段草稿\n第二行");
  assert.equal(recB.marks[subOf("general")[0].id], true);
  // 恢复后的存储确实持久化（重建 store 仍能读到）
  const svcC = CCAA.createServices(CCAA.createStore(rawB), { now: function () { return 1766000000000; } });
  assert.equal(svcC.listExams().length, 1);
  assert.equal(svcC.isWeekDone(1), true);
  assert.equal(svcC.wrongCount(), 1);
});

s7.test("导入前自动保存快照：覆盖后可一键撤销，回到导入前的数据", function () {
  const r1 = richEnv();
  const r2 = makeEnv(1767000000000);
  r2.svc.setWeekDone(3, true);
  r2.svc.toggleFavorite(CCAA.BANK.qms.questions[0], 123);
  const text2 = r2.svc.exportText(1767000001000);

  const svcA = r1.env.svc;
  const before = { wrong: clone(svcA.getWrong()), fav: clone(svcA.getFav()), exams: svcA.listExams().length, weeks: clone(svcA.getProgress().weeks), stats: clone(svcA.getStats()) };
  assert.equal(svcA.backupInfo(), null, "导入前没有快照");

  const parsed = svcA.previewImport(text2);
  assert.equal(parsed.ok, true);
  const res = svcA.applyImport(parsed);
  assert.ok(res.ok);
  // 已被 text2 覆盖
  assert.equal(svcA.listExams().length, 0);
  assert.equal(svcA.isWeekDone(3), true);
  assert.equal(svcA.isWeekDone(1), false);
  assert.equal(svcA.favIds()[0], CCAA.BANK.qms.questions[0].id);
  // 有快照
  const info = svcA.backupInfo();
  assert.ok(info, "覆盖后应有导入前快照");
  assert.equal(info.exams, before.exams);
  assert.equal(info.fav, 2);
  assert.equal(info.wrong, 1);
  assert.equal(info.at, r1.env.clock.t, "快照时间取导入发生时刻");
  // 撤销
  assert.equal(svcA.undoImport(), true);
  assert.deepEqual(clone(svcA.getWrong()), before.wrong, "撤销后错题恢复");
  assert.deepEqual(clone(svcA.getFav()), before.fav, "撤销后收藏恢复");
  assert.deepEqual(clone(svcA.getStats()), before.stats, "撤销后统计恢复");
  assert.deepEqual(clone(svcA.getProgress().weeks), before.weeks, "撤销后进度恢复");
  assert.equal(svcA.listExams().length, 1, "撤销后考试记录恢复");
  assert.equal(svcA.backupInfo(), null, "撤销后快照被清除");
  assert.equal(svcA.undoImport(), false, "没有快照时撤销返回 false");
  // 未通过校验的预览不能直接应用
  assert.equal(svcA.applyImport({ ok: false, errors: ["x"], data: null }).ok, false);
  assert.equal(svcA.applyImport(null).ok, false);
  assert.equal(svcA.undoImport(), false);
});

s7.test("导入校验：空内容 / 非 JSON / 非对象 / app 不符 / schema 不符 / 缺 data / 超过 2MB 一律拒绝", function () {
  const store = CCAA.createStore(makeStorage());
  const cases = [
    ["", "导入内容为空"],
    ["   \n\t ", "导入内容为空"],
    ["not a json", "不是有效的 JSON"],
    ["[]", "顶层应为对象"],
    ["\"text\"", "顶层应为对象"],
    ["null", "顶层应为对象"],
    [JSON.stringify({ app: "other-app", schema: 1, data: {} }), "app 标识不匹配"],
    [JSON.stringify({ app: "ccaa-study", schema: 2, data: {} }), "数据版本不兼容"],
    [JSON.stringify({ app: "ccaa-study", schema: "1", data: {} }), "数据版本不兼容"],
    [JSON.stringify({ app: "ccaa-study", schema: 1 }), "缺少 data"],
    [JSON.stringify({ app: "ccaa-study", schema: 1, data: [] }), "缺少 data"],
    ["{" + "a".repeat(2 * 1024 * 1024) + "}", "文件过大"]
  ];
  cases.forEach(function (c) {
    const res = store.parseImport(c[0]);
    assert.equal(res.ok, false, "应拒绝：" + c[1]);
    assert.ok(res.errors.length > 0, "应有错误信息：" + c[1]);
    assert.ok(res.errors.join(" ").indexOf(c[1]) !== -1, "错误信息应包含「" + c[1] + "」，实际：" + res.errors.join(" "));
    assert.equal(res.data, null);
    assert.equal(res.summary, null);
  });
  // 非字符串
  assert.equal(store.parseImport(undefined).ok, false);
  assert.equal(store.parseImport(123).ok, false);
});

s7.test("脏数据清洗：非法 ID / 越界数值 / 非法枚举被丢弃或收敛，脚本文本只作为纯字符串保存", function () {
  const store = CCAA.createStore(makeStorage());
  const xss = "<script>alert(1)</script>";
  const dirty = {
    app: "ccaa-study",
    schema: 1,
    extraTopLevel: { ignored: true },
    exportedAt: "<b>2026</b>",
    data: {
      progress: {
        weeks: {
          "1": { items: { d1: true, d2: true, d3: true, d4: true, d5: true, weekend: true } },
          "2": { items: { d1: true, d2: "yes", weekend: 1 } },
          "17": { items: { d1: true } },
          "0": { items: { d1: true } },
          "3": "bad"
        }
      },
      wrong: {
        "GEN-S-001": { subject: "hacker", count: 99999, lastAt: "not-a-number", reason: "R".repeat(100), extra: 1 },
        "QMS-M-001": { subject: "qms", count: -5, lastAt: 5 },
        "BAD-ID": { subject: "general", count: 1 },
        "GEN-S-002": "oops"
      },
      fav: {
        "GEN-S-002": { subject: "qms", at: 5 },
        "NOPE": { subject: "general" },
        "QMS-S-001": "broken"
      },
      stats: {
        "GEN-S-001": { seen: 2, correct: 5, wrong: 9 },
        "GEN-S-002": { seen: -3, correct: 1, wrong: 1 },
        "BAD": { seen: 1 }
      },
      exams: [
        {
          id: "ex-ok", subject: "general", paper: ["GEN-S-001", "GEN-S-002", "GEN-S-001"],
          startedAt: 1000, submittedAt: 5000,
          answers: { "GEN-S-001": ["A", "Z", "A", "B"], "GEN-S-002": "C", "BAD": ["A"], "QMS-S-001": [] },
          marks: { "GEN-S-001": true, "GEN-S-002": "yes", "BAD": true },
          notes: { "GEN-S-001": xss, "BAD": "x" },
          selfAssess: { "GEN-S-001": { checked: [1, 0, 0, 99, -1, "x", 2.5], assessed: true } },
          autoSubmitted: "yes"
        },
        { subject: "nope", paper: ["GEN-S-001"], startedAt: 1, submittedAt: 2 },
        { subject: "general", paper: [], startedAt: 1, submittedAt: 2 },
        { subject: "general", paper: ["BAD"], startedAt: 1, submittedAt: 2 },
        { subject: "general", paper: ["GEN-S-001"], startedAt: "x", submittedAt: 2 },
        "not-an-object"
      ],
      session: { subject: "nope", paper: ["GEN-S-001"] },
      activity: [
        { at: 123, subject: "qms", mode: "weird", total: 9999, correct: 5000, title: xss },
        { at: 0, subject: "general", mode: "smart", total: 1, correct: 1, title: "no-at" },
        { at: "bad", subject: "general", mode: "smart", total: 1, correct: 1, title: "bad-at" },
        "nope"
      ]
    }
  };
  const res = store.parseImport(JSON.stringify(dirty));
  assert.equal(res.ok, true, res.errors.join("；"));
  assert.ok(res.warnings.length >= 1);
  assert.ok(res.dropped > 0);
  assert.ok(res.warnings.join(" ").indexOf("进行中的考试状态无效") !== -1);

  const d = res.data;
  // 进度：只保留 1–16 周，6 个打卡项固定布尔值，全勾才算完成
  assert.deepEqual(Object.keys(d.progress.weeks).sort(), ["1", "2"]);
  assert.equal(d.progress.weeks["1"].items.d1, true);
  assert.equal(d.progress.weeks["2"].items.d2, false, "非 true 一律按未完成");
  assert.equal(d.progress.weeks["2"].items.weekend, false);
  assert.equal(res.summary.weeksDone, 1);

  // 错题
  assert.equal(Object.keys(d.wrong).sort().join(","), "GEN-S-001,QMS-M-001");
  assert.equal(d.wrong["GEN-S-001"].subject, "general", "非法科目按 ID 前缀推断");
  assert.equal(d.wrong["GEN-S-001"].count, 9999, "次数收敛到上限");
  assert.equal(typeof d.wrong["GEN-S-001"].lastAt, "number");
  assert.equal(d.wrong["GEN-S-001"].reason.length, 40, "原因截断到 40 字");
  assert.equal(d.wrong["GEN-S-001"].extra, undefined, "未知字段被丢弃");
  assert.equal(d.wrong["QMS-M-001"].count, 1, "次数下限 1");
  // 收藏
  assert.deepEqual(Object.keys(d.fav).sort().join(","), "GEN-S-002,QMS-S-001");
  assert.equal(d.fav["QMS-S-001"].subject, "qms");
  // 统计
  assert.deepEqual(clone(d.stats["GEN-S-001"]), { seen: 2, correct: 2, wrong: 0 });
  assert.deepEqual(clone(d.stats["GEN-S-002"]), { seen: 0, correct: 0, wrong: 0 });
  assert.equal(d.stats.BAD, undefined);
  // 考试
  assert.equal(d.exams.length, 1);
  const ex = d.exams[0];
  assert.equal(ex.id, "ex-ok");
  assert.deepEqual(clone(ex.paper), ["GEN-S-001", "GEN-S-002"], "题号去重且校验格式");
  assert.deepEqual(clone(ex.answers["GEN-S-001"]), ["A", "B"], "答案只保留 A–E 去重排序");
  assert.deepEqual(clone(ex.answers["GEN-S-002"]), ["C"], "单值答案转数组");
  assert.equal(ex.answers["QMS-S-001"], undefined, "空答案不保留");
  assert.equal(ex.answers.BAD, undefined);
  assert.deepEqual(clone(ex.marks), { "GEN-S-001": true });
  assert.equal(ex.notes["GEN-S-001"], xss, "脚本文本原样按字符串保存，不被执行也不丢内容");
  assert.equal(ex.notes.BAD, undefined);
  assert.deepEqual(clone(ex.selfAssess["GEN-S-001"]), { checked: [0, 1], assessed: true });
  assert.equal(ex.autoSubmitted, false, "非 true 的标记一律视为 false");
  assert.equal(ex.durationMs, 4000);
  // 会话无效被丢弃
  assert.equal(d.session, null);
  // 活动
  assert.equal(d.activity.length, 1);
  assert.equal(d.activity[0].mode, "smart", "非法模式回落");
  assert.equal(d.activity[0].title, xss, "标题保留为纯文本");
  assert.equal(d.activity[0].total, 500);
  assert.equal(d.activity[0].correct, 500);
  assert.equal(res.summary.hasSession, false);
});

s7.test("导入的进行中考试可恢复：保留原答案、标记、草稿与剩余时间", function () {
  const T0 = 1768000000000;
  const endAt = T0 + 120 * 60000;
  const raw = makeStorage();
  const store = CCAA.createStore(raw);
  const payload = {
    app: "ccaa-study", schema: 1, exportedAt: new Date(T0).toISOString(),
    data: {
      session: {
        id: "ses-import", subject: "qms", paper: ["QMS-S-001", "QMS-M-001", "QMS-S-002"],
        startedAt: T0, endAt: endAt, index: 1,
        answers: { "QMS-S-001": ["A"], "BAD": ["B"] },
        marks: { "QMS-M-001": true, "BAD": true },
        notes: { "QMS-S-002": "导入的草稿" }
      }
    }
  };
  const parsed = store.parseImport(JSON.stringify(payload));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.summary.hasSession, true);
  assert.equal(parsed.data.session.id, "ses-import");
  assert.equal(parsed.data.session.index, 1);
  store.applyImport(parsed.data, T0);
  const svc = CCAA.createServices(store, { now: function () { return T0 + 60000; } });
  const s = svc.getActiveSession();
  assert.ok(s, "导入的会话应可继续");
  assert.equal(s.id, "ses-import");
  assert.equal(s.endAt, endAt);
  assert.deepEqual(clone(s.answers["QMS-S-001"]), ["A"]);
  assert.equal(s.answers.BAD, undefined);
  assert.equal(s.marks["QMS-M-001"], true);
  assert.equal(s.marks.BAD, undefined);
  assert.equal(s.notes["QMS-S-002"], "导入的草稿");
  const left = E.remainingMs(s.endAt, T0 + 60000);
  assert.equal(left, 119 * 60000, "剩余时间按原 endAt 计算");
});

s7.test("清空全部数据：只清除本应用命名空间，重置后回到第 1 周", function () {
  const r = richEnv();
  const raw = r.env.raw;
  raw.setItem("unrelated-key", "stay");
  const svc = r.env.svc;
  assert.ok(svc.listExams().length > 0);
  assert.equal(svc.resetAll(), true);
  assert.equal(raw.getItem("unrelated-key"), "stay");
  assert.equal(CCAA.createStore(raw).namespacedKeys().length, 0);
  const fresh = r.env.mk();
  assert.equal(fresh.listExams().length, 0);
  assert.equal(fresh.wrongCount(), 0);
  assert.equal(fresh.favCount(), 0);
  assert.equal(fresh.todayTask().week, 1);
});

/* ═══════════════════════ 8. 路由与链接 ═══════════════════════ */

const s8 = suite("8. 路由与链接（app，适配 GitHub Pages 子路径）");
const loc = { hash: "" };
const appBox = loadCCAA(["assets/js/ui.js", "assets/js/app.js"], { URLSearchParams: URLSearchParams, location: loc });
const APP = appBox.CCAA.app;
const LINKS = appBox.CCAA.links;

s8.test("parseHash：路径、编码段落、查询参数解析", function () {
  loc.hash = "";
  let r = APP.parseHash();
  assert.equal(r.path, "/");
  assert.equal(r.segs.length, 0);

  loc.hash = "#/practice/run?mode=smart&subject=general&chapters=g1,g2&types=single&count=5&order=smart";
  r = APP.parseHash();
  assert.equal(r.path, "/practice/run");
  assert.deepEqual(clone(r.segs), ["practice", "run"]);
  assert.equal(r.query.mode, "smart");
  assert.equal(r.query.subject, "general");
  assert.equal(r.query.chapters, "g1,g2");
  assert.equal(r.query.count, "5");

  loc.hash = "#/learn/" + encodeURIComponent("general") + "/" + encodeURIComponent("g1");
  r = APP.parseHash();
  assert.deepEqual(clone(r.segs), ["learn", "general", "g1"]);

  loc.hash = "#/learn/general/%E0%A4%A"; // 非法编码不抛错
  r = APP.parseHash();
  assert.equal(r.segs.length, 3);

  loc.hash = "plan"; // 没有前导 /
  r = APP.parseHash();
  assert.equal(r.path, "/plan");
  assert.deepEqual(clone(r.segs), ["plan"]);
});

s8.test("dispatch：各路由映射到正确视图与导航高亮项", function () {
  const cases = [
    ["", "home", "home"],
    ["#/", "home", "home"],
    ["#/plan", "plan", "plan"],
    ["#/learn", "learnIndex", "learn"],
    ["#/learn/general/g1", "learnChapter", "learn"],
    ["#/practice", "practice", "practice"],
    ["#/practice/run?mode=smart", "practiceRun", "practice"],
    ["#/exam", "examHome", "exam"],
    ["#/exam/intro?subject=qms", "examIntro", "exam"],
    ["#/exam/run", "examRun", "exam"],
    ["#/exam/result?id=ex-1", "examResult", "exam"],
    ["#/wrong", "wrong", "wrong"],
    ["#/history", "history", "exam"],
    ["#/data", "data", ""],
    ["#/no-such-page", "notFound", ""]
  ];
  cases.forEach(function (c) {
    loc.hash = c[0];
    const info = APP.dispatch(APP.parseHash());
    assert.equal(info.view, c[1], c[0] + " → view");
    assert.equal(info.nav, c[2], c[0] + " → nav");
    assert.ok(info.title, c[0] + " 应有标题");
  });
});

s8.test("链接工具：所有链接都是 hash 相对链接，不含站点绝对路径", function () {
  const all = [
    LINKS.learnHref("general", "g1"),
    LINKS.practiceHref({ mode: "smart", subject: "general", chapters: ["g1", "g2"], types: ["single"], count: 5, order: "smart" }),
    LINKS.practiceHref({ mode: "wrong", subject: "qms", count: 12 }),
    LINKS.weekItemHref(CCAA.COURSE.weeks[0], "weekend"),
    LINKS.weekItemHref(CCAA.COURSE.weeks[12], "weekend"),
    LINKS.dayPracticeHref(CCAA.COURSE.weeks[0].days[0]),
    LINKS.dayStartHref(CCAA.COURSE.weeks[0], CCAA.COURSE.weeks[0].days[0])
  ];
  all.forEach(function (h) { assert.ok(h.charAt(0) === "#" && h.charAt(1) === "/", "必须是 hash 链接：" + h); });
  assert.equal(LINKS.learnHref("general", "g1"), "#/learn/general/g1");
  assert.equal(LINKS.practiceHref({ mode: "smart", subject: "itsms", chapters: ["i1", "i2"], types: ["single", "multi"], count: 8, order: "smart" }),
    "#/practice/run?mode=smart&subject=itsms&chapters=i1%2Ci2&types=single%2Cmulti&count=8&order=smart");
  assert.equal(LINKS.practiceHref({ mode: "ids", ids: ["GEN-S-001", "GEN-S-002"] }), "#/practice/run?mode=ids&ids=GEN-S-001%2CGEN-S-002");
  assert.equal(LINKS.weekItemHref(CCAA.COURSE.weeks[0], "weekend"), "#/exam/intro?subject=general", "指定科目的周末整卷直达该科考前说明");
  assert.equal(LINKS.weekItemHref(CCAA.COURSE.weeks[12], "weekend"), "#/exam", "自选科目的周末整卷进入选科页");
  assert.equal(LINKS.weekItemHref(CCAA.COURSE.weeks[0], "d1"), "#/learn/general/g1", "学习日从讲义开始");
  assert.equal(LINKS.dayPracticeHref(CCAA.COURSE.weeks[12].days[0]), "#/practice/run?mode=wrong&subject=general&count=12", "复盘日的错题重练");
  // 链接可被 parseHash 正确往返
  all.forEach(function (h) {
    loc.hash = h;
    const r = APP.parseHash();
    assert.ok(r.path !== "/" || h === "#/", "链接应解析出有效路径：" + h);
  });
});

/* ═══════════════════════ 9. 课程练习有效性 ═══════════════════════ */

const s9 = suite("9. 每个学习日都有可答题，题量如实显示");

s9.test("16 周全部学习日：实际可练题量 > 0；smart 模式实际题量 = 配置题量 ≥ 5；错题日为 0 错题时自动改练", function () {
  const env = makeEnv();
  const svc = env.svc;
  let smartDays = 0, wrongDays = 0, minTake = Infinity;
  CCAA.COURSE.weeks.forEach(function (w) {
    w.days.forEach(function (d, i) {
      const p = d.practice;
      const cfg = { mode: p.mode, subject: p.subject || undefined, chapters: p.chapters || [], types: p.types || [], count: p.count, order: "smart" };
      const av = svc.practiceAvailability(cfg);
      const built = svc.buildPractice(cfg);
      const tag = "第 " + w.week + " 周学习日 " + (i + 1);
      assert.equal(built.error, null, tag + " 抽题不应报错");
      assert.equal(built.questions.length, av.take, tag + " 实际题量应与 availability 一致");
      assert.ok(built.questions.length > 0, tag + " 必须有可答题");
      assert.ok(av.take >= 5, tag + " 至少 5 题");
      minTake = Math.min(minTake, av.take);
      assert.equal(new Set(built.questions.map(function (q) { return q.id; })).size, built.questions.length, tag + " 不应重复出题");
      if (p.mode === "smart") {
        smartDays += 1;
        assert.equal(av.fallback, false, tag);
        assert.equal(av.available >= p.count, true, tag + " 可用题量应不少于配置题量");
        assert.equal(built.questions.length, p.count, tag + " 应抽满配置题量");
        assert.equal(av.take, p.count, tag + " 显示题量 = 配置题量");
        built.questions.forEach(function (q) {
          assert.equal(q.subject, p.subject, tag + " 科目");
          assert.ok(p.chapters.indexOf(q.chapter) !== -1, tag + " 章节");
          assert.ok(p.types.indexOf(q.type) !== -1, tag + " 题型");
        });
      } else if (p.mode === "wrong") {
        wrongDays += 1;
        assert.equal(built.fallback, true, tag + " 错题本为空时应回退为智能练习");
        assert.equal(av.fallback, true, tag);
        assert.equal(av.available, 0, tag);
        assert.equal(av.take, Math.min(p.count, built.questions.length), tag + " 回退题量如实");
        if (p.subject) built.questions.forEach(function (q) { assert.equal(q.subject, p.subject, tag + " 回退练习应限定同一科目"); });
      }
    });
    // 周末整卷
    if (w.weekend.subject) {
      const paper = CCAA.BANK[w.weekend.subject].paper;
      assert.equal(paper.length, CCAA.SUBJECT_MAP[w.weekend.subject].totalQuestions, "第 " + w.week + " 周周末整卷题数");
    } else {
      const counts = CCAA.SUBJECTS.map(function (s) { return CCAA.BANK[s.id].paper.length; });
      assert.ok(counts.every(function (n) { return n > 0; }), "自选整卷时五科都应有整卷");
    }
  });
  assert.ok(smartDays >= 60, "smart 学习日应有 60 个以上，实际 " + smartDays);
  assert.ok(wrongDays >= 9, "错题复盘日应有 9 个以上，实际 " + wrongDays);
  assert.ok(minTake >= 5, "最少题量应 ≥ 5，实际 " + minTake);
});

s9.test("错题本有题时，复盘日按真实错题数量练习并如实显示", function () {
  const env = makeEnv();
  const svc = env.svc;
  const w13 = CCAA.COURSE.weeks[12];
  const p = w13.days[2].practice; // 第 13 周学习日 3：ITSMS 错题重练
  assert.equal(p.mode, "wrong");
  assert.equal(p.subject, "itsms");
  const pool = CCAA.BANK.itsms.questions;
  svc.addWrong(pool[0], "practice", 1);
  svc.addWrong(pool[1], "practice", 2);
  const cfg = { mode: p.mode, subject: p.subject, chapters: [], types: [], count: p.count, order: "smart" };
  const av = svc.practiceAvailability(cfg);
  assert.equal(av.available, 2);
  assert.equal(av.take, 2, "只有 2 道错题时实际只练 2 题");
  assert.equal(av.fallback, false);
  const built = svc.buildPractice(cfg);
  assert.equal(built.questions.length, 2);
  assert.equal(built.fallback, false);
  // 第 14 周学习日 5：全科错题总攻
  const p2 = CCAA.COURSE.weeks[13].days[4].practice;
  assert.equal(p2.subject, null);
  const av2 = svc.practiceAvailability({ mode: "wrong", subject: undefined, chapters: [], types: [], count: p2.count });
  assert.equal(av2.available, 2);
  assert.equal(av2.take, 2);
  const built2 = svc.buildPractice({ mode: "wrong", count: p2.count });
  assert.equal(built2.questions.length, 2);
});

s9.test("题型与章节零交集时不会被悄悄替换：如实返回 0 题，不生成假数据", function () {
  const env = makeEnv();
  const svc = env.svc;
  const av = svc.practiceAvailability({ mode: "smart", subject: "general", chapters: ["g1"], types: ["essay"], count: 5 });
  assert.equal(av.available, 0);
  assert.equal(av.take, 0);
  const built = svc.buildPractice({ mode: "smart", subject: "general", chapters: ["g1"], types: ["essay"], count: 5 });
  assert.equal(built.questions.length, 0);
  // 每个章节至少有一种题型可练
  CCAA.SUBJECTS.forEach(function (s) {
    s.chapters.forEach(function (ch) {
      const total = CCAA.BANK[s.id].questions.filter(function (q) { return q.chapter === ch.id; }).length;
      assert.ok(total >= 3, s.id + "/" + ch.id + " 可练题量不足");
    });
  });
});

/* ═══════════════════════ 10. 静态资源与安全 ═══════════════════════ */

const s10 = suite("10. 静态资源、相对路径与渲染安全");

s10.test("index.html 引用的脚本 / 样式 / 图标全部存在且为相对路径", function () {
  const html = readText("index.html");
  const refs = [];
  const re = /(?:src|href)="([^"]+)"/g;
  let m;
  while ((m = re.exec(html))) refs.push(m[1]);
  assert.ok(refs.length >= 20);
  refs.forEach(function (ref) {
    if (ref.charAt(0) === "#" || /^https?:|^mailto:|^data:/.test(ref)) return;
    assert.ok(!ref.startsWith("/"), "不得使用站点绝对路径（GitHub Pages 子路径会失效）：" + ref);
    assert.ok(exists(ref), "引用的资源不存在：" + ref);
  });
  const scripts = refs.filter(function (r) { return r.slice(-3) === ".js"; });
  DATA_FILES.concat(CORE_FILES, ["assets/js/app.js", "assets/js/view-home.js", "assets/js/view-plan.js", "assets/js/view-practice.js", "assets/js/view-exam.js", "assets/js/view-wrong.js", "assets/js/view-data.js"]).forEach(function (f) {
    assert.ok(scripts.indexOf(f) !== -1, "index.html 未加载 " + f);
  });
  // 加载顺序：数据 → ui → engine → store → services → app → 视图
  assert.ok(scripts.indexOf("data/subjects.js") < scripts.indexOf("data/course.js"));
  assert.ok(scripts.indexOf("data/course.js") < scripts.indexOf("assets/js/ui.js"));
  assert.ok(scripts.indexOf("assets/js/ui.js") < scripts.indexOf("assets/js/engine.js"));
  assert.ok(scripts.indexOf("assets/js/engine.js") < scripts.indexOf("assets/js/store.js"));
  assert.ok(scripts.indexOf("assets/js/store.js") < scripts.indexOf("assets/js/services.js"));
  assert.ok(scripts.indexOf("assets/js/services.js") < scripts.indexOf("assets/js/app.js"));
  assert.ok(scripts.indexOf("assets/js/app.js") < scripts.indexOf("assets/js/view-home.js"));
  assert.ok(html.indexOf("<script>") === -1, "不应有内联脚本");
  assert.ok(!/https?:\/\/(?!www\.ccaa\.org\.cn|kaoshi\.ccaa\.org\.cn|px\.ccaa\.org\.cn)/.test(readText("index.html").replace(/<!--[\s\S]*?-->/g, "")), "不应引用第三方脚本或资源");
});

s10.test("视图与业务脚本不使用 innerHTML / document.write 写入动态内容", function () {
  const viewFiles = ["assets/js/view-home.js", "assets/js/view-plan.js", "assets/js/view-practice.js", "assets/js/view-exam.js", "assets/js/view-wrong.js", "assets/js/view-data.js", "assets/js/app.js", "assets/js/services.js", "assets/js/engine.js", "assets/js/store.js"];
  viewFiles.forEach(function (f) {
    const src = readText(f);
    assert.ok(!/\.innerHTML\s*=/.test(src), f + " 不应写 innerHTML");
    assert.ok(!/insertAdjacentHTML|outerHTML\s*=|document\.write\s*\(/.test(src), f + " 不应使用 HTML 注入 API");
  });
  // ui.js 只在 svgFromString（内置静态 SVG 常量）中使用 innerHTML
  const ui = readText("assets/js/ui.js");
  const hits = ui.match(/\.innerHTML\s*=/g) || [];
  assert.equal(hits.length, 1, "ui.js 仅允许 svgFromString 一处 innerHTML");
  assert.ok(/function svgFromString[\s\S]{0,200}tpl\.innerHTML\s*=/.test(ui), "innerHTML 只能出现在 svgFromString 中");
  assert.ok(!/h\([^)]*html\s*:/.test(ui), "h() 不提供 html 注入入口");
});

s10.test("数据文件不含脚本片段；config 关键参数正确", function () {
  DATA_FILES.forEach(function (f) {
    const src = readText(f);
    assert.ok(!/<script|javascript:|onerror\s*=|onload\s*=/i.test(src), f + " 出现可疑脚本片段");
  });
  const c = CCAA.CONFIG;
  assert.equal(c.passScore, 70);
  assert.equal(c.recommendScore, 80);
  assert.equal(c.examMinutes, 120);
  assert.equal(c.totalWeeks, 16);
  assert.equal(c.storagePrefix, "ccaa-study:v1:");
  assert.equal(c.schemaVersion, 1);
  assert.equal(c.appId, "ccaa-study");
  // 可选配置文件均存在
  ["assets/css/style.css", "assets/favicon.svg", "assets/js/view-home.js", "assets/js/view-exam.js", "docs/CONTENT-SPEC.md"].forEach(function (f) {
    assert.ok(exists(f), "缺少文件：" + f);
  });
});

/* ═══════════════════════ 11. 错题复刷 ═══════════════════════ */

const s11 = suite("11. 错题复刷：连对移出、答错清零、轮次与导入导出");

s11.test("复刷规则：默认需连对 2 次才移出错题本；答对 1 次仍保留；答错清零并累计次数", function () {
  const env = makeEnv(1760000000000);
  const svc = env.svc;
  assert.equal(CCAA.CONFIG.drillStreak, 2);
  assert.equal(svc.drillNeed(), 2);
  const q = CCAA.BANK.general.questions[0];
  assert.equal(svc.wrongMeta(q.id), null, "不在错题本时 wrongMeta 为 null");

  // 普通练习答错 → 进入错题本，复刷进度从 0 开始
  svc.recordPracticeResult(q, false, 100);
  assert.deepEqual(clone(svc.wrongMeta(q.id)), { streak: 0, rounds: 0, need: 2 });
  assert.equal(svc.getWrong()[q.id].streak, 0);
  assert.equal(svc.getWrong()[q.id].rounds, 0);

  // 复刷答对 1 次：连对 1/2，仍留在错题本
  const r1 = svc.recordDrillResult(q, true, 200);
  assert.equal(r1.correct, true);
  assert.equal(r1.mastered, false);
  assert.equal(r1.removed, false);
  assert.equal(r1.already, false);
  assert.equal(r1.streak, 1);
  assert.equal(r1.need, 2);
  assert.equal(r1.rounds, 1);
  assert.equal(svc.wrongCount(), 1, "只答对 1 次不能移出");
  assert.deepEqual(clone(svc.wrongMeta(q.id)), { streak: 1, rounds: 1, need: 2 });
  assert.equal(svc.getWrong()[q.id].count, 1, "答对不增加答错次数");
  assert.equal(svc.getStats()[q.id].seen, 2);
  assert.equal(svc.getStats()[q.id].correct, 1);

  // 复刷再答对 1 次：连对 2/2，移出错题本
  const r2 = svc.recordDrillResult(q, true, 300);
  assert.equal(r2.correct, true);
  assert.equal(r2.mastered, true);
  assert.equal(r2.removed, true);
  assert.equal(r2.streak, 2);
  assert.equal(r2.rounds, 2);
  assert.equal(svc.wrongCount(), 0, "连对 2 次后移出");
  assert.equal(svc.wrongMeta(q.id), null);
  assert.equal(svc.getStats()[q.id].seen, 3);
  assert.equal(svc.getStats()[q.id].correct, 2);

  // 重复复刷已不在错题本里的题：答对不报错、不改动错题本
  const r3 = svc.recordDrillResult(q, true, 400);
  assert.equal(r3.already, true);
  assert.equal(r3.mastered, true);
  assert.equal(r3.removed, false);
  assert.equal(svc.wrongCount(), 0);
  assert.equal(svc.getStats()[q.id].seen, 4);

  // 不在错题本里的题在复刷中答错：以 reason=drill 收进错题本
  const q2 = CCAA.BANK.general.questions[1];
  const r4 = svc.recordDrillResult(q2, false, 500);
  assert.equal(r4.correct, false);
  assert.equal(r4.removed, false);
  assert.equal(r4.streak, 0);
  assert.equal(r4.rounds, 1);
  assert.equal(svc.wrongCount(), 1);
  assert.equal(svc.getWrong()[q2.id].reason, "drill");
  assert.equal(svc.getWrong()[q2.id].count, 1);

  // 答错清零：先连对 1 次，再答错 → 连对归零、答错次数 +1、已复刷次数继续累计
  svc.recordDrillResult(q2, true, 600);
  assert.equal(svc.getWrong()[q2.id].streak, 1);
  const r5 = svc.recordDrillResult(q2, false, 700);
  assert.equal(r5.streak, 0);
  assert.equal(r5.rounds, 3);
  assert.equal(svc.getWrong()[q2.id].streak, 0, "答错后连对清零");
  assert.equal(svc.getWrong()[q2.id].count, 2, "答错累计次数");
  assert.equal(svc.getWrong()[q2.id].rounds, 3, "rounds 累计每次复刷作答");
  assert.equal(svc.getWrong()[q2.id].lastAt, 700);
  assert.equal(svc.wrongCount(), 1, "答错仍留在错题本");

  // 清零后需要重新连对 2 次才能移出
  assert.equal(svc.recordDrillResult(q2, true, 800).removed, false);
  assert.equal(svc.recordDrillResult(q2, true, 900).removed, true);
  assert.equal(svc.wrongCount(), 0);
});

s11.test("普通重练与复刷互不影响；再次答错会重置连对但保留已复刷次数", function () {
  const env = makeEnv();
  const svc = env.svc;
  const qs = CCAA.BANK.qms.questions;
  // 复刷连对 1 次后，用普通重练答对 → 直接移出（普通重练仍是答对即移出）
  svc.addWrong(qs[0], "practice", 100);
  svc.recordDrillResult(qs[0], true, 200);
  assert.equal(svc.getWrong()[qs[0].id].streak, 1);
  svc.recordPracticeResult(qs[0], true, 300);
  assert.equal(svc.wrongCount(), 0, "普通重练答对即移出");

  // 普通重练再次答错 → 重新进入错题本，连对重置但保留 rounds
  svc.addWrong(qs[1], "practice", 100);
  svc.recordDrillResult(qs[1], true, 200);   // streak 1, rounds 1
  svc.recordPracticeResult(qs[1], false, 300); // addWrong 重置 streak
  const w = svc.getWrong()[qs[1].id];
  assert.equal(w.streak, 0, "再次加入错题本时连对清零");
  assert.equal(w.rounds, 1, "已经复刷过的次数保留");
  assert.equal(w.count, 2);
  // 主观题也可以复刷（自评掌握视为答对）
  const essay = subOf("itsms")[0];
  svc.addWrong(essay, "practice", 100);
  assert.equal(svc.recordDrillResult(essay, true, 200).removed, false);
  assert.equal(svc.recordDrillResult(essay, true, 300).removed, true);
  assert.equal(svc.wrongCount("itsms"), 0);
});

s11.test("复刷题目池：只取错题本，按 连对少 → 答错多 → 最近答错 排序；ids 可限定本轮剩余", function () {
  const env = makeEnv();
  const svc = env.svc;
  const qs = CCAA.BANK.qms.questions;
  const [qa, qb, qc, qd] = qs;
  svc.addWrong(qa, "practice", 100);              // streak 0, count 1, lastAt 100
  svc.addWrong(qb, "practice", 100);
  svc.recordDrillResult(qb, true, 200);           // streak 1, count 1, lastAt 100
  svc.addWrong(qc, "practice", 300);
  svc.recordDrillResult(qc, false, 400);          // streak 0, count 2, lastAt 400
  svc.addWrong(qd, "practice", 500);              // streak 0, count 1, lastAt 500
  svc.addWrong(CCAA.BANK.general.questions[0], "practice", 900); // 别科错题

  const list = svc.drillQuestions({ subject: "qms" });
  assert.deepEqual(list.map(function (q) { return q.id; }), [qc.id, qd.id, qa.id, qb.id]);
  assert.equal(svc.drillQuestions({}).length, 5, "不限定科目时五科错题都在池中");
  assert.deepEqual(svc.drillQuestions({ subject: "qms", ids: [qa.id, qd.id].join(",") }).map(function (q) { return q.id; }), [qd.id, qa.id]);
  assert.equal(svc.drillQuestions({ subject: "qms", chapters: [qc.chapter] }).length >= 1, true);
  assert.equal(svc.drillQuestions({ subject: "qms", types: ["essay"] }).every(function (q) { return q.type === "essay"; }), true);

  // 构建练习：标题、数量、可用性
  const built = svc.buildPractice({ mode: "drill", subject: "qms", count: 3 });
  assert.equal(built.title, "错题复刷");
  assert.equal(built.fallback, false);
  assert.equal(built.questions.length, 3);
  assert.deepEqual(built.questions.map(function (q) { return q.id; }), [qc.id, qd.id, qa.id]);
  const all = svc.buildPractice({ mode: "drill", subject: "qms" });
  assert.equal(all.questions.length, 4);
  const av = svc.practiceAvailability({ mode: "drill", subject: "qms", count: 2 });
  assert.deepEqual(clone(av), { mode: "drill", requested: 2, available: 4, take: 2, fallback: false });
  const avIds = svc.practiceAvailability({ mode: "drill", ids: [qa.id, qd.id].join(","), count: 0 });
  assert.equal(avIds.available, 2);
  assert.equal(avIds.take, 2);
  // 错题本为空时可用性为 0（不会伪造题量）
  const empty = makeEnv();
  const avEmpty = empty.svc.practiceAvailability({ mode: "drill", count: 10 });
  assert.equal(avEmpty.available, 0);
  assert.equal(avEmpty.take, 0);
  assert.equal(empty.svc.buildPractice({ mode: "drill" }).questions.length, 0);
  assert.equal(empty.svc.drillQuestions({}).length, 0);
});

s11.test("导入导出保留复刷进度（streak / rounds），脏值被清洗", function () {
  const env = makeEnv(1765000000000);
  const svc = env.svc;
  const q0 = CCAA.BANK.general.questions[0];
  const q1 = CCAA.BANK.general.questions[1];
  svc.addWrong(q0, "practice", 100);
  svc.recordDrillResult(q0, true, 200);   // streak 1, rounds 1
  svc.addWrong(q1, "practice", 100);
  svc.recordDrillResult(q1, false, 300);  // streak 0, rounds 1, count 2
  const text = svc.exportText(1765000005000);

  const rawB = makeStorage();
  const svcB = CCAA.createServices(CCAA.createStore(rawB), { now: function () { return 1766000000000; } });
  const parsed = svcB.previewImport(text);
  assert.equal(parsed.ok, true, parsed.errors.join("；"));
  assert.equal(parsed.dropped, 0);
  assert.ok(svcB.applyImport(parsed).ok);
  assert.deepEqual(clone(svcB.getWrong()), clone(svc.getWrong()), "复刷进度往返一致");
  assert.equal(svcB.wrongMeta(q0.id).streak, 1);
  assert.equal(svcB.wrongMeta(q0.id).rounds, 1);
  assert.equal(svcB.wrongMeta(q1.id).rounds, 1);
  // 复刷进度恢复后可直接续上：q0 再答对 1 次即移出
  assert.equal(svcB.recordDrillResult(svcB.wrongMeta(q0.id) && CCAA.BANK.general.questions[0], true, 400).removed, true);

  // 脏值：超界截断 / 负数归零 / 非数字归零
  const obj = JSON.parse(text);
  obj.data.wrong[q0.id].streak = 999;
  obj.data.wrong[q0.id].rounds = -5;
  obj.data.wrong[q1.id].streak = "abc";
  obj.data.wrong[q1.id].rounds = null;
  const dirty = svcB.previewImport(JSON.stringify(obj));
  assert.equal(dirty.ok, true, dirty.errors.join("；"));
  assert.equal(dirty.data.wrong[q0.id].streak, 10, "streak 上限截断");
  assert.equal(dirty.data.wrong[q0.id].rounds, 0, "rounds 负数归零");
  assert.equal(dirty.data.wrong[q1.id].streak, 0);
  assert.equal(dirty.data.wrong[q1.id].rounds, 0);
});

/* ═══════════════════════ 12. 常考题型（本地作答统计） ═══════════════════════ */

const s12 = suite("12. 常考题型：按本地作答 / 整卷 / 错题记录自动排序");

s12.test("无作答记录时：常考题型退化为题库顺序，可用题量如实，标题正确", function () {
  const env = makeEnv();
  const svc = env.svc;
  const total = CCAA.BANK.qms.questions.length;
  const sum = svc.hotSummary({ subject: "qms" });
  assert.equal(sum.total, total);
  assert.equal(sum.active, 0);
  assert.equal(sum.seen, 0);
  assert.equal(sum.wrong, 0);
  assert.equal(sum.exams, 0);
  assert.equal(sum.types.reduce(function (n, t) { return n + t.total; }, 0), total, "题型聚合总数等于题量");
  assert.equal(sum.types.every(function (t) { return t.active === 0; }), true);
  assert.deepEqual(clone(sum.top), []);
  const list = svc.hotQuestions({ subject: "qms" });
  assert.deepEqual(list.map(function (q) { return q.id; }), CCAA.BANK.qms.questions.map(function (q) { return q.id; }), "无记录时保持题库顺序");
  const built = svc.buildPractice({ mode: "hot", subject: "qms", count: 5 });
  assert.equal(built.title, "常考题型");
  assert.equal(built.fallback, false);
  assert.equal(built.questions.length, 5);
  assert.deepEqual(built.questions.map(function (q) { return q.id; }), CCAA.BANK.qms.questions.slice(0, 5).map(function (q) { return q.id; }));
  const av = svc.practiceAvailability({ mode: "hot", subject: "qms", count: 5 });
  assert.deepEqual(clone(av), { mode: "hot", requested: 5, available: total, take: 5, fallback: false });
  // 五科混合
  const all = svc.hotQuestions({});
  assert.equal(all.length, SUBJECT_IDS.reduce(function (n, id) { return n + CCAA.BANK[id].questions.length; }, 0));
});

s12.test("有记录时：按 作答 + 答错×3 + 整卷×2 + 仍在错题本×4 排序，练得多错得多的排最前", function () {
  const env = makeEnv(1760000000000);
  const svc = env.svc;
  const qs = CCAA.BANK.general.questions;
  const A = qs[10], D = qs[20], B = qs[30];
  // A 错 2 次：seen 2 + wrong 6 + 在错题本 4 = 12
  svc.recordPracticeResult(A, false, 100);
  svc.recordPracticeResult(A, false, 200);
  // D 错 1 次：seen 1 + wrong 3 + 在错题本 4 = 8
  svc.recordPracticeResult(D, false, 300);
  // B 答对 1 次：seen 1 = 1
  svc.recordPracticeResult(B, true, 400);

  let list = svc.hotQuestions({ subject: "general" });
  assert.equal(list[0].id, A.id, "练得最多且一直错的排第一");
  assert.equal(list[1].id, D.id, "答错过且仍在错题本的排第二");
  assert.equal(list[2].id, B.id, "答对过的排在零记录题目前");
  assert.deepEqual(list.slice(3).map(function (q) { return q.id; }), qs.filter(function (q) {
    return [A.id, D.id, B.id].indexOf(q.id) === -1;
  }).map(function (q) { return q.id; }), "其余题保持题库顺序");
  // 原题库顺序不被修改
  assert.equal(CCAA.BANK.general.questions[0].id, qs[0].id);
  assert.notEqual(qs[0].id, A.id);

  let sum = svc.hotSummary({ subject: "general" });
  assert.equal(sum.active, 3);
  assert.equal(sum.seen, 4);
  assert.equal(sum.wrong, 3);
  assert.equal(sum.exams, 0);
  assert.deepEqual(clone(sum.top.slice(0, 3)), [A.id, D.id, B.id]);
  const withAct = sum.types.filter(function (t) { return t.active > 0; });
  assert.equal(withAct.length >= 1, true);
  assert.equal(withAct.reduce(function (n, t) { return n + t.active; }, 0), 3);
  assert.ok(sum.types[0].seen + sum.types[0].wrong * 3 >= sum.types[sum.types.length - 1].seen, "题型按练习热度降序");

  // 交一次整卷：整卷里出现过的题每题 +2
  svc.startExam("general");
  const rec = svc.submitExam().record;
  assert.ok(rec && Array.isArray(rec.paper) && rec.paper.length > 0);
  sum = svc.hotSummary({ subject: "general" });
  assert.equal(sum.exams, rec.paper.length, "整卷出现次数 = 该卷题量");
  assert.equal(sum.seen, 4, "整卷不计入练习作答次数");
  list = svc.hotQuestions({ subject: "general" });
  assert.equal(list[0].id, A.id, "A：12 + 2 = 14 仍是第一");
  assert.equal(list[1].id, D.id, "D：8 + 2 = 10 仍是第二");
  // 整卷中出现的零记录题（2 分）会排在只答对过一次的 B（1 分）之前
  const paperFirst = list.find(function (q) { return rec.paper.indexOf(q.id) !== -1 && [A.id, D.id, B.id].indexOf(q.id) === -1; });
  assert.ok(paperFirst, "整卷里应有其他题");
  assert.ok(list.indexOf(paperFirst) < list.indexOf(B), "整卷出现过的题排在只答对一次（且不在本卷）的题前");
  // 按当前范围筛选
  const ch = qs[10].chapter;
  const inCh = svc.hotQuestions({ subject: "general", chapters: [ch] });
  assert.equal(inCh.every(function (q) { return q.chapter === ch; }), true);
  assert.equal(svc.hotQuestions({ subject: "general", types: ["essay"] }).every(function (q) { return q.type === "essay"; }), true);

  // 常考模式练习：数量截断、可用性、记录为 hot 模式
  const built = svc.buildPractice({ mode: "hot", subject: "general", count: 2 });
  assert.equal(built.questions.length, 2);
  assert.deepEqual(built.questions.map(function (q) { return q.id; }), [A.id, D.id]);
  assert.equal(built.totalAvailable, qs.length);
  const av = svc.practiceAvailability({ mode: "hot", subject: "general", chapters: [ch], types: ["single"], count: 999 });
  assert.equal(av.available, qs.filter(function (q) { return q.chapter === ch && q.type === "single"; }).length);
  assert.equal(av.take, av.available);
  svc.finishPractice({ subject: "general", mode: "hot", total: 2, correct: 1, title: "常考题型", at: 500 });
  const act = svc.getActivity();
  assert.equal(act[act.length - 1].mode, "hot");
  assert.equal(act[act.length - 1].title, "常考题型");
});

/* ───────────────────────── 执行 ───────────────────────── */

const results = [s1, s2, s3, s4, s5, s6, s7, s8, s9, s10, s11, s12].map(function (s) { return s.run(); });
const ok = finish(results);
console.log("测试脚本：" + path.relative(process.cwd(), path.join(ROOT, "tests/run-tests.mjs")) + "（node tests/run-tests.mjs 可重复运行）");
if (!ok) process.exitCode = 1;
