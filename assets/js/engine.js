/*
 * 研习室 · CCAA 五科备考站 —— 出题与计分纯函数层（无 DOM、无存储、无副作用）
 * 计分约定：
 *   - 客观题：单选/判断答对得满分；多选“全对”才得分（练习与模拟统一约定，不给部分分）；未作答 0 分。
 *   - 主观题：交卷后按参考要点逐项勾选自评，得分 = 已勾选要点分值之和（不超过题分）；未自评不计分。
 *   - 是否合格：全部主观题都已自评才判定；总分 ≥ 70 合格。任一主观题未自评 → pass = null（暂不判定）。
 *   - 建议目标 80 分只作为复习参考，不参与合格判定。
 */
(function () {
  "use strict";
  const CCAA = (globalThis.CCAA = globalThis.CCAA || {});

  function conf() { return CCAA.CONFIG || { passScore: 70, recommendScore: 80, examMinutes: 120 }; }
  function typeInfo(type) { return (CCAA.TYPES && CCAA.TYPES[type]) || {}; }
  function isObjective(q) { return !!q && (q.type === "single" || q.type === "multi" || q.type === "judge"); }
  function isSubjective(q) { return !!q && (q.type === "essay" || q.type === "case" || q.type === "integrated"); }

  /** 把答案值（数组或单值）规范成去重、排序后的 key 数组 */
  function keysOf(value) {
    if (value === null || value === undefined || value === "") return [];
    const arr = Array.isArray(value) ? value : [value];
    const out = [];
    arr.forEach(function (k) {
      if (typeof k === "string" && k !== "" && out.indexOf(k) === -1) out.push(k);
      else if (typeof k === "number") { k = String(k); if (out.indexOf(k) === -1) out.push(k); }
    });
    return out.sort();
  }

  /** 判断客观题作答是否正确。多选：集合完全相同才正确；未作答恒为 false。 */
  function isCorrect(question, value) {
    if (!question || !Array.isArray(question.answer)) return false;
    const mine = keysOf(value);
    if (mine.length === 0) return false;
    const right = keysOf(question.answer);
    if (question.type === "multi") {
      if (mine.length !== right.length) return false;
      for (let i = 0; i < right.length; i++) if (mine[i] !== right[i]) return false;
      return true;
    }
    return mine.length === 1 && right.length === 1 && mine[0] === right[0];
  }

  /** 某道客观题得分：答对得 question.score，否则 0 */
  function earned(question, value) {
    return isCorrect(question, value) ? (Number(question.score) || 0) : 0;
  }

  /** 主观题自评得分：仅 assessed === true 时按已勾选要点累加，并封顶题分 */
  function selfScore(question, selfAssess) {
    if (!question || !Array.isArray(question.points)) return 0;
    if (!selfAssess || selfAssess.assessed !== true) return 0;
    const checked = Array.isArray(selfAssess.checked) ? selfAssess.checked : [];
    let sum = 0;
    question.points.forEach(function (p, i) {
      if (checked.indexOf(i) !== -1) sum += Number(p.score) || 0;
    });
    return Math.max(0, Math.min(sum, Number(question.score) || 0));
  }

  /**
   * 客观题评分
   * @returns {{total:number,max:number,correctCount:number,answeredCount:number,items:Array}}
   */
  function gradeObjective(questions, answers) {
    const ans = answers || {};
    let total = 0, max = 0, correctCount = 0, answeredCount = 0;
    const items = [];
    (questions || []).forEach(function (q) {
      if (!isObjective(q)) return;
      const mine = keysOf(ans[q.id]);
      const correct = isCorrect(q, mine);
      const s = Number(q.score) || 0;
      max += s;
      if (correct) { total += s; correctCount += 1; }
      if (mine.length > 0) answeredCount += 1;
      items.push({ id: q.id, type: q.type, correct: correct, earned: correct ? s : 0, score: s, answered: mine.length > 0, answer: mine });
    });
    return { total: total, max: max, correctCount: correctCount, answeredCount: answeredCount, items: items };
  }

  /**
   * 整份答卷评分（考试记录或练习均可）
   * @param {Array} questions 试卷题目（按顺序）
   * @param {Object} record 含 answers、selfAssess
   */
  function gradeRecord(questions, record) {
    const r = record || {};
    const answers = r.answers || {};
    const saMap = r.selfAssess || {};
    const obj = gradeObjective(questions, answers);
    let subEarned = 0, subMax = 0, allAssessed = true, pendingCount = 0;
    const subItems = [];
    (questions || []).forEach(function (q) {
      if (!isSubjective(q)) return;
      const sa = saMap[q.id];
      const assessed = !!(sa && sa.assessed === true);
      const s = Number(q.score) || 0;
      const e = assessed ? selfScore(q, sa) : 0;
      if (!assessed) { allAssessed = false; pendingCount += 1; }
      subEarned += e;
      subMax += s;
      subItems.push({ id: q.id, type: q.type, earned: e, score: s, assessed: assessed, checked: assessed && Array.isArray(sa.checked) ? sa.checked.slice() : [] });
    });
    const cfg = conf();
    const total = obj.total + subEarned;
    const max = obj.max + subMax;
    return {
      objective: obj,
      subjective: { earned: subEarned, max: subMax, items: subItems, allAssessed: allAssessed, pendingCount: pendingCount },
      total: total,
      max: max,
      passScore: cfg.passScore,
      recommendScore: cfg.recommendScore,
      pass: allAssessed ? total >= cfg.passScore : null,
      recommend: allAssessed ? total >= cfg.recommendScore : null
    };
  }

  /** 依据 paper 题号列表取出有序题目（跳过缺失题号） */
  function paperQuestions(questions, paperIds) {
    const map = new Map();
    (questions || []).forEach(function (q) { map.set(q.id, q); });
    const out = [];
    (paperIds || []).forEach(function (id) { if (map.has(id)) out.push(map.get(id)); });
    return out;
  }

  /** 可复现的伪随机数（mulberry32），种子为数字 */
  function seededRng(seed) {
    let a = (Number(seed) || 1) >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Fisher–Yates 洗牌，返回新数组，不改原数组 */
  function shuffle(list, rng) {
    const rand = rng || Math.random;
    const a = (list || []).slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  /**
   * 抽取练习题
   * @param {Array} questions 同科目题目池
   * @param {Object} opts {chapters?:[], types?:[], count?:number, order?:"smart"|"bank"|"random", stats?:{}, rng?:fn}
   */
  function selectQuestions(questions, opts) {
    const o = opts || {};
    const chapters = o.chapters && o.chapters.length ? o.chapters : null;
    const types = o.types && o.types.length ? o.types : null;
    let pool = (questions || []).filter(function (q) {
      if (chapters && chapters.indexOf(q.chapter) === -1) return false;
      if (types && types.indexOf(q.type) === -1) return false;
      return true;
    });
    if (!pool.length) return [];
    const order = o.order || "bank";
    const rng = o.rng || Math.random;
    if (order === "bank") {
      // 保持题库顺序
    } else if (order === "random") {
      pool = shuffle(pool, rng);
    } else {
      // smart：先洗牌，再按“未做 → 做错过 → 已掌握”的权重稳定排序
      const stats = o.stats || {};
      const weight = function (q) {
        const st = stats[q.id];
        if (!st || !st.seen) return 0;
        if ((st.wrong || 0) > 0) return 1;
        return 2;
      };
      pool = shuffle(pool, rng)
        .map(function (q, i) { return { q: q, i: i, w: weight(q) }; })
        .sort(function (a, b) { return a.w === b.w ? a.i - b.i : a.w - b.w; })
        .map(function (x) { return x.q; });
    }
    const n = o.count === undefined || o.count === null || o.count <= 0 ? pool.length : Math.min(Number(o.count) || 0, pool.length);
    return pool.slice(0, n);
  }

  /* ───────────── 时间与格式化 ───────────── */

  function remainingMs(endAt, now) {
    const cfg = conf();
    const end = Number(endAt);
    const t = now === undefined ? Date.now() : Number(now);
    if (!isFinite(end)) return 0;
    return Math.max(0, end - t);
  }

  function isExpired(endAt, now) {
    const t = now === undefined ? Date.now() : Number(now);
    return remainingMs(endAt, t) <= 0;
  }

  /** 毫秒 → "mm:ss" 或 "h:mm:ss"（向上取整到秒；非数值按 0 处理） */
  function formatClock(ms) {
    const n = Number(ms);
    const total = isFinite(n) ? Math.max(0, Math.ceil(n / 1000)) : 0;
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
    return (h > 0 ? h + ":" : "") + mm + ":" + String(s).padStart(2, "0");
  }

  /** 毫秒 → "12 分 30 秒"（非数值按 0 处理） */
  function formatDuration(ms) {
    const n = Number(ms);
    const total = isFinite(n) ? Math.max(0, Math.round(n / 1000)) : 0;
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return h + " 小时 " + m + " 分";
    if (m > 0) return m + " 分 " + s + " 秒";
    return s + " 秒";
  }

  function pad2(n) { return String(n).padStart(2, "0"); }

  /** 时间戳 → "2026-12-21 17:45"（本地时间） */
  function formatDateTime(ts) {
    const d = new Date(Number(ts));
    if (isNaN(d.getTime())) return "—";
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()) + " " + pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }

  function formatDate(ts) {
    const d = new Date(Number(ts));
    if (isNaN(d.getTime())) return "—";
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  /** 根据题干与题型给出简短题型标签 */
  function typeLabel(type) { return typeInfo(type).label || type; }

  /** 生成稳定前缀 + 时间 + 随机的记录 ID */
  function makeId(prefix, now, rng) {
    const rand = rng || Math.random;
    return prefix + "-" + Number(now).toString(36) + "-" + Math.floor(rand() * 1679616).toString(36);
  }

  CCAA.engine = {
    isObjective: isObjective,
    isSubjective: isSubjective,
    keysOf: keysOf,
    isCorrect: isCorrect,
    earned: earned,
    selfScore: selfScore,
    gradeObjective: gradeObjective,
    gradeRecord: gradeRecord,
    paperQuestions: paperQuestions,
    seededRng: seededRng,
    shuffle: shuffle,
    selectQuestions: selectQuestions,
    remainingMs: remainingMs,
    isExpired: isExpired,
    formatClock: formatClock,
    formatDuration: formatDuration,
    formatDateTime: formatDateTime,
    formatDate: formatDate,
    typeLabel: typeLabel,
    makeId: makeId
  };
})();
