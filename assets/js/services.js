/*
 * 研习室 · CCAA 五科备考站 —— 业务流程层（进度 / 练习 / 错题 / 模拟考试 / 导入导出）
 * 依赖注入 store 与时钟，便于在 Node 中做可重复的流程测试；不直接操作 DOM。
 */
(function () {
  "use strict";
  const CCAA = (globalThis.CCAA = globalThis.CCAA || {});
  const WEEK_ITEMS = ["d1", "d2", "d3", "d4", "d5", "weekend"];

  function createServices(store, options) {
    const opt = options || {};
    const nowFn = opt.now || function () { return Date.now(); };
    const randFn = opt.rand || Math.random;
    const E = CCAA.engine;
    const config = CCAA.CONFIG || { passScore: 70, recommendScore: 80, examMinutes: 120, totalWeeks: 16 };
    let qIndex = null;

    function t(at) { return at === undefined || at === null ? nowFn() : at; }
    function banks() { return opt.banks || CCAA.BANK || {}; }
    function bank(subject) { return banks()[subject] || null; }
    function bankQuestions(subject) { const b = bank(subject); return b && Array.isArray(b.questions) ? b.questions : []; }
    function paperOf(subject) {
      const b = bank(subject);
      if (!b) return [];
      if (Array.isArray(b.paper) && b.paper.length) return b.paper;
      if (Array.isArray(b.papers) && b.papers.length && b.papers[0] && Array.isArray(b.papers[0].questions)) return b.papers[0].questions;
      return [];
    }
    /** 某科目的全部固定卷（每科 5 套；旧题库只有 bank.paper 时退化为 1 套） */
    function papersOf(subject) {
      const b = bank(subject);
      if (!b) return [];
      if (Array.isArray(b.papers) && b.papers.length) {
        return b.papers.filter(function (p) { return p && Array.isArray(p.questions) && p.questions.length; }).map(function (p, i) {
          const no = Number(p.no) || (i + 1);
          return { no: no, id: p.id || (subject + "-p" + no), title: p.title || ("固定卷 " + no), questions: p.questions };
        });
      }
      if (Array.isArray(b.paper) && b.paper.length) return [{ no: 1, id: subject + "-p1", title: "整卷", questions: b.paper }];
      return [];
    }
    function paperInfo(subject, no) {
      const want = Number(no);
      const ps = papersOf(subject);
      const hit = ps.filter(function (p) { return p.no === want; })[0];
      return hit || null;
    }

    /* ───────────── 历史考点校准卷（单独注册，不计入固定卷） ───────────── */

    /** 校准卷的卷 ID 形如 cal-general / cal-itsms（数据来自 CCAA.CALIBRATION 离线生成文件） */
    function isCalibrationPaperId(id) { return typeof id === "string" && /^cal-[a-z]+$/.test(id); }
    function calibrationData() {
      const c = CCAA.CALIBRATION;
      return c && c.subjects && typeof c.subjects === "object" ? c : null;
    }
    /**
     * 取某科的历史校准卷（只读注册信息）：校验卷 ID 均存在于原题库且卷内不重复。
     * 不修改固定卷列表（papersOf 仍只返回每科 5 套固定卷），不影响默认卷号。
     */
    function calibrationPaper(subject) {
      const c = calibrationData();
      if (!c || !subject || !c.subjects[subject]) return null;
      const ids = Array.isArray(c.subjectIds) ? c.subjectIds : Object.keys(c.subjects);
      if (ids.indexOf(subject) === -1) return null;
      const s = c.subjects[subject];
      const p = s && s.paper;
      if (!p || !Array.isArray(p.questions) || !p.questions.length) return null;
      const known = {};
      bankQuestions(subject).forEach(function (q) { known[q.id] = true; });
      const seen = {};
      for (let i = 0; i < p.questions.length; i++) {
        const id = p.questions[i];
        if (!known[id] || seen[id]) return null;
        seen[id] = true;
      }
      return {
        kind: "calibration",
        no: null,
        id: p.id,
        subject: subject,
        title: p.title || "历史校准卷",
        date: s.date || null,
        dateLabel: s.dateLabel || null,
        totalQuestions: p.totalQuestions || p.questions.length,
        score: Number(p.score) || 100,
        questions: p.questions.slice()
      };
    }
    /** 全部已注册校准卷（可按科目过滤）；与固定卷分开，不进入 papersOf */
    function calibrationPapersOf(subject) {
      const c = calibrationData();
      if (!c) return [];
      const ids = Array.isArray(c.subjectIds) ? c.subjectIds : Object.keys(c.subjects);
      const out = [];
      ids.forEach(function (sid) {
        if (subject && sid !== subject) return;
        const p = calibrationPaper(sid);
        if (p) out.push(p);
      });
      return out;
    }
    /** 卷记录的类型：calibration 校准卷 / fixed 固定卷 / legacy 旧版整卷（无卷号） */
    function paperKindOf(item) {
      if (!item) return "legacy";
      if (item.kind === "calibration" || item.paperKind === "calibration" || isCalibrationPaperId(item.paperId)) return "calibration";
      const n = Number(item.paperNo);
      return n >= 1 ? "fixed" : "legacy";
    }
    /** 记录/会话上的卷标注：校准卷用卷标题，固定卷用卷号，无卷号的旧数据返回「旧版整卷」 */
    function paperLabel(item) {
      if (!item) return "旧版整卷";
      if (paperKindOf(item) === "calibration") {
        if (typeof item.paperTitle === "string" && item.paperTitle.trim()) return item.paperTitle.trim();
        const c = calibrationData();
        let found = null;
        if (c && c.subjects) {
          Object.keys(c.subjects).forEach(function (sid) {
            const p = c.subjects[sid] && c.subjects[sid].paper;
            if (!found && p && (p.id === item.paperId || (!item.paperId && item.subject === sid))) found = p.title || "历史校准卷";
          });
        }
        return found || "历史校准卷";
      }
      const n = Number(item.paperNo);
      return n >= 1 ? "固定卷 " + n : "旧版整卷";
    }
    function qmap() {
      if (qIndex) return qIndex;
      qIndex = new Map();
      const all = banks();
      Object.keys(all).forEach(function (sid) {
        const qs = all[sid] && all[sid].questions ? all[sid].questions : [];
        qs.forEach(function (q) { qIndex.set(q.id, q); });
      });
      return qIndex;
    }
    function questionOf(qid) { return qmap().get(qid) || null; }
    function subjectName(subject) { const s = CCAA.SUBJECT_MAP && CCAA.SUBJECT_MAP[subject]; return s ? s.short : "综合"; }
    /** 错题复刷：需要连续答对几次才移出错题本（默认 2，见 CCAA.CONFIG.drillStreak） */
    function drillNeed() { const n = Number(config.drillStreak); return isFinite(n) && n >= 1 ? Math.floor(n) : 2; }

    /* ───────────── 学习进度 ───────────── */

    function getProgress() {
      const p = store.get("progress");
      const weeks = p && p.weeks && typeof p.weeks === "object" ? p.weeks : {};
      return { weeks: weeks };
    }
    function isWeekItemDone(week, item) {
      const w = getProgress().weeks[String(week)];
      return !!(w && w.items && w.items[item] === true);
    }
    function setWeekItem(week, item, done) {
      if (WEEK_ITEMS.indexOf(item) === -1) return false;
      const p = getProgress();
      const k = String(week);
      if (!p.weeks[k]) p.weeks[k] = { items: {} };
      p.weeks[k].items[item] = !!done;
      return store.set("progress", p);
    }
    function setWeekDone(week, done) {
      const p = getProgress();
      const k = String(week);
      if (done) {
        p.weeks[k] = { items: {} };
        WEEK_ITEMS.forEach(function (it) { p.weeks[k].items[it] = true; });
      } else {
        delete p.weeks[k];
      }
      return store.set("progress", p);
    }
    function weekDoneCount(week) {
      return WEEK_ITEMS.filter(function (it) { return isWeekItemDone(week, it); }).length;
    }
    function isWeekDone(week) { return weekDoneCount(week) === WEEK_ITEMS.length; }
    function completedWeeks() {
      const out = [];
      for (let w = 1; w <= config.totalWeeks; w++) if (isWeekDone(w)) out.push(w);
      return out;
    }
    function courseWeek(week) {
      const c = CCAA.COURSE;
      if (!c || !Array.isArray(c.weeks)) return null;
      for (let i = 0; i < c.weeks.length; i++) if (c.weeks[i].week === week) return c.weeks[i];
      return null;
    }
    /** 今日任务：第一个未完成周里的第一个未完成项（学习日 d1–d5 或 weekend） */
    function todayTask() {
      for (let w = 1; w <= config.totalWeeks; w++) {
        const cw = courseWeek(w);
        if (!cw) continue;
        for (let i = 0; i < WEEK_ITEMS.length; i++) {
          if (!isWeekItemDone(w, WEEK_ITEMS[i])) {
            return { allDone: false, week: w, item: WEEK_ITEMS[i], itemIndex: i, courseWeek: cw, weekDone: weekDoneCount(w) };
          }
        }
      }
      return { allDone: true };
    }

    /* ───────────── 错题本 / 收藏 / 统计 ───────────── */

    function getWrong() { const w = store.get("wrong"); return w && typeof w === "object" ? w : {}; }
    function addWrong(q, reason, at) {
      if (!q) return null;
      const w = getWrong();
      const prev = w[q.id];
      w[q.id] = {
        subject: q.subject,
        count: prev ? (prev.count || 0) + 1 : 1,
        lastAt: at === undefined ? nowFn() : at,
        reason: reason || "practice",
        streak: 0, // 又答错了：复刷连对清零
        rounds: prev && isFinite(Number(prev.rounds)) ? Number(prev.rounds) : 0
      };
      store.set("wrong", w);
      return w[q.id];
    }
    function removeWrong(qid) {
      const w = getWrong();
      if (!w[qid]) return false;
      delete w[qid];
      store.set("wrong", w);
      return true;
    }
    function wrongIds(subject) {
      const w = getWrong();
      return Object.keys(w)
        .filter(function (id) {
          if (!questionOf(id)) return false;
          return !subject || w[id].subject === subject || questionOf(id).subject === subject;
        })
        .sort(function (a, b) { return (w[b].lastAt || 0) - (w[a].lastAt || 0); });
    }
    function wrongCount(subject) { return wrongIds(subject).length; }

    function getFav() { const f = store.get("fav"); return f && typeof f === "object" ? f : {}; }
    function isFavorite(qid) { return !!getFav()[qid]; }
    function toggleFavorite(q, at) {
      const f = getFav();
      let on;
      if (f[q.id]) { delete f[q.id]; on = false; }
      else { f[q.id] = { subject: q.subject, at: at === undefined ? nowFn() : at }; on = true; }
      store.set("fav", f);
      return on;
    }
    function favIds(subject) {
      const f = getFav();
      return Object.keys(f)
        .filter(function (id) { const q = questionOf(id); return q && (!subject || q.subject === subject); })
        .sort(function (a, b) { return (f[b].at || 0) - (f[a].at || 0); });
    }
    function favCount(subject) { return favIds(subject).length; }

    function getStats() { const s = store.get("stats"); return s && typeof s === "object" ? s : {}; }
    function recordStat(qid, correct) {
      const s = getStats();
      const st = s[qid] || { seen: 0, correct: 0, wrong: 0 };
      st.seen += 1;
      if (correct) st.correct += 1; else st.wrong += 1;
      s[qid] = st;
      store.set("stats", s);
      return st;
    }
    /** 练习中提交客观题：统计 + 错题本（答对移出，答错加入） */
    function recordPracticeResult(q, correct, at) {
      recordStat(q.id, !!correct);
      if (correct) removeWrong(q.id); else addWrong(q, "practice", at);
      return { correct: !!correct, inWrong: !correct };
    }
    /** 练习中提交主观题（对照参考要点自评掌握/未掌握） */
    function recordSubjectivePractice(q, mastered, at) {
      recordStat(q.id, !!mastered);
      if (mastered) removeWrong(q.id); else addWrong(q, "practice", at);
      return { correct: !!mastered, inWrong: !mastered };
    }

    /** 查看某道错题的复刷进度（不在错题本返回 null） */
    function wrongMeta(qid) {
      const w = getWrong();
      const cur = w[qid];
      if (!cur) return null;
      return { streak: Number(cur.streak) || 0, rounds: Number(cur.rounds) || 0, need: drillNeed() };
    }

    /**
     * 错题复刷模式下的作答结果：
     *   答对 → streak + 1；达到 drillStreak 次连续答对才移出错题本（默认需连对 2 次）
     *   答错 → streak 清零，count + 1，保留在错题本
     *   两种结果都会 rounds + 1（累计复刷作答次数）
     * 与普通重练（recordPracticeResult：答对即移出）相互独立。
     */
    function recordDrillResult(q, correct, at) {
      if (!q) return null;
      const nowAt = at === undefined ? nowFn() : at;
      const ok = !!correct;
      const need = drillNeed();
      recordStat(q.id, ok);
      const w = getWrong();
      const cur = w[q.id];
      if (!cur) {
        if (!ok) {
          w[q.id] = { subject: q.subject, count: 1, lastAt: nowAt, reason: "drill", streak: 0, rounds: 1 };
          store.set("wrong", w);
          return { correct: false, mastered: false, removed: false, already: false, streak: 0, need: need, rounds: 1 };
        }
        return { correct: true, mastered: true, removed: false, already: true, streak: need, need: need, rounds: 0 };
      }
      const rounds = (Number(cur.rounds) || 0) + 1;
      if (ok) {
        const streak = (Number(cur.streak) || 0) + 1;
        if (streak >= need) {
          delete w[q.id];
          store.set("wrong", w);
          return { correct: true, mastered: true, removed: true, already: false, streak: need, need: need, rounds: rounds };
        }
        w[q.id] = Object.assign({}, cur, { streak: streak, rounds: rounds });
        store.set("wrong", w);
        return { correct: true, mastered: false, removed: false, already: false, streak: streak, need: need, rounds: rounds };
      }
      w[q.id] = Object.assign({}, cur, {
        streak: 0, rounds: rounds, count: (Number(cur.count) || 1) + 1, lastAt: nowAt
      });
      store.set("wrong", w);
      return { correct: false, mastered: false, removed: false, already: false, streak: 0, need: need, rounds: rounds };
    }

    function getActivity() { const a = store.get("activity"); return Array.isArray(a) ? a : []; }
    function finishPractice(summary) {
      const a = getActivity();
      a.push({
        type: "practice",
        at: t(summary && summary.at),
        subject: summary && summary.subject ? summary.subject : null,
        mode: summary && summary.mode ? summary.mode : "smart",
        total: summary && summary.total ? summary.total : 0,
        correct: summary && summary.correct ? summary.correct : 0,
        title: summary && summary.title ? String(summary.title).slice(0, 60) : "专项练习"
      });
      store.set("activity", a.slice(-30));
      return a.length;
    }

    /* ───────────── 专项练习抽题 ───────────── */

    /** 五科题目按给定筛选条件汇总（仅用于错题本为空时的智能练习回退） */
    function smartPool(params) {
      const p = params || {};
      const chapters = p.chapters || [];
      const types = p.types || [];
      let source = [];
      if (p.subject) {
        if (!bank(p.subject)) return [];
        source = bankQuestions(p.subject);
      } else {
        Object.keys(banks()).sort().forEach(function (sid) { source = source.concat(bankQuestions(sid)); });
      }
      return source.filter(function (q) {
        if (chapters.length && chapters.indexOf(q.chapter) === -1) return false;
        if (types.length && types.indexOf(q.type) === -1) return false;
        return true;
      });
    }

    /**
     * 错题复刷题目池：只取当前错题本里的题（可再用 ids 限定为“本轮剩余”）。
     * 排序：连对次数少的优先 → 答错次数多的优先 → 最近答错的优先。
     */
    function drillQuestions(params) {
      const p = params || {};
      const w = getWrong();
      let ids = Object.keys(w).filter(function (id) { return !!questionOf(id); });
      if (p.ids !== undefined && p.ids !== null && p.ids !== "") {
        const raw = Array.isArray(p.ids) ? p.ids : String(p.ids).split(",");
        const allowed = raw.map(function (x) { return String(x).trim(); }).filter(Boolean);
        ids = ids.filter(function (id) { return allowed.indexOf(id) !== -1; });
      }
      if (p.subject) ids = ids.filter(function (id) { const q = questionOf(id); return q.subject === p.subject || w[id].subject === p.subject; });
      if (p.chapters && p.chapters.length) ids = ids.filter(function (id) { return p.chapters.indexOf(questionOf(id).chapter) !== -1; });
      if (p.types && p.types.length) ids = ids.filter(function (id) { return p.types.indexOf(questionOf(id).type) !== -1; });
      const qs = ids.map(questionOf).filter(Boolean);
      qs.sort(function (a, b) {
        const A = w[a.id], B = w[b.id];
        const sa = Number(A.streak) || 0, sb = Number(B.streak) || 0;
        if (sa !== sb) return sa - sb;
        const ca = Number(A.count) || 0, cb = Number(B.count) || 0;
        if (ca !== cb) return cb - ca;
        return (B.lastAt || 0) - (A.lastAt || 0);
      });
      return qs;
    }

    /* ───────────── 常考题型（按本地作答记录自动排序） ───────────── */

    /** 每道题在整卷里出现过的次数（按已交卷记录统计） */
    function examAppearMap() {
      const map = {};
      getExams().forEach(function (rec) {
        if (!rec || !Array.isArray(rec.paper)) return;
        rec.paper.forEach(function (qid) { if (qid) map[qid] = (map[qid] || 0) + 1; });
      });
      return map;
    }

    /**
     * 单题的“常考”热度分：只依据学习者在本站的练习 / 整卷 / 错题本记录，不代表任何外部考频。
     *   score = 作答次数 + 答错次数 × 3 + 整卷出现次数 × 2 + 仍在错题本 × 4
     */
    function hotScore(qid, stats, wrong, examMap) {
      const st = stats[qid] || {};
      const seen = Number(st.seen) || 0;
      const wrongN = Number(st.wrong) || 0;
      const ex = examMap[qid] || 0;
      return seen + wrongN * 3 + ex * 2 + (wrong[qid] ? 4 : 0);
    }

    /**
     * 常考题型题目池：在给定科目 / 章节 / 题型范围内，按热度分从高到低排序（同分保持题库顺序）。
     * 没有任何作答记录时退化为题库顺序，保证始终可练。
     */
    function hotQuestions(params) {
      const p = params || {};
      const pool = smartPool({ subject: p.subject || null, chapters: p.chapters || [], types: p.types || [] });
      const stats = getStats();
      const wrong = getWrong();
      const examMap = examAppearMap();
      const base = {};
      pool.forEach(function (q, i) { base[q.id] = i; });
      return pool.slice().sort(function (a, b) {
        const sa = hotScore(a.id, stats, wrong, examMap), sb = hotScore(b.id, stats, wrong, examMap);
        if (sa !== sb) return sb - sa;
        return base[a.id] - base[b.id];
      });
    }

    /**
     * 常考题型汇总（供练习页展示）：
     *   total 范围内题量；active 有作答 / 整卷 / 错题记录的题量；
     *   seen / wrong / exams 总作答次数、总答错次数、整卷出现总次数；
     *   types 按题型聚合（按练习热度降序）；top 热度前 5 的题号。
     */
    function hotSummary(params) {
      const p = params || {};
      const pool = smartPool({ subject: p.subject || null, chapters: p.chapters || [], types: p.types || [] });
      const stats = getStats();
      const wrong = getWrong();
      const examMap = examAppearMap();
      const byType = {};
      let active = 0, seenTotal = 0, wrongTotal = 0, examTotal = 0;
      const scored = [];
      pool.forEach(function (q) {
        const st = stats[q.id] || {};
        const seen = Number(st.seen) || 0;
        const wrongN = Number(st.wrong) || 0;
        const ex = examMap[q.id] || 0;
        const score = hotScore(q.id, stats, wrong, examMap);
        if (score > 0) active += 1;
        seenTotal += seen; wrongTotal += wrongN; examTotal += ex;
        scored.push({ id: q.id, score: score });
        const label = CCAA.TYPES && CCAA.TYPES[q.type] ? CCAA.TYPES[q.type].label : q.type;
        const t = byType[q.type] || (byType[q.type] = { type: q.type, label: label, total: 0, active: 0, seen: 0, wrong: 0 });
        t.total += 1;
        if (score > 0) t.active += 1;
        t.seen += seen; t.wrong += wrongN;
      });
      const types = Object.keys(byType).map(function (k) { return byType[k]; }).sort(function (a, b) {
        const av = a.seen + a.wrong * 3, bv = b.seen + b.wrong * 3;
        if (av !== bv) return bv - av;
        return b.total - a.total;
      });
      scored.sort(function (a, b) { return b.score - a.score; });
      return {
        total: pool.length, active: active, seen: seenTotal, wrong: wrongTotal, exams: examTotal,
        types: types,
        top: scored.filter(function (x) { return x.score > 0; }).slice(0, 5).map(function (x) { return x.id; })
      };
    }

    /**
     * 某个练习配置“实际能抽到多少题”——供首页 / 学习路线如实显示题量。
     * 返回 {mode, requested, available, take, fallback}
     *   requested：配置里写的题数（0 表示全部）
     *   available：当前可用的题量
     *   take：实际会练到的题量
     *   fallback：错题重练时错题本为空、实际改为智能练习
     */
    function practiceAvailability(params) {
      const p = params || {};
      const mode = p.mode || "smart";
      const rawCount = Number(p.count);
      const requested = isFinite(rawCount) && rawCount > 0 ? Math.floor(rawCount) : 0;
      if (mode === "drill") {
        const qs = drillQuestions(p);
        return { mode: mode, requested: requested, available: qs.length, take: requested > 0 ? Math.min(requested, qs.length) : qs.length, fallback: false };
      }
      if (mode === "hot") {
        const qs = hotQuestions(p);
        return { mode: mode, requested: requested, available: qs.length, take: requested > 0 ? Math.min(requested, qs.length) : qs.length, fallback: false };
      }
      if (mode === "wrong" || mode === "fav") {
        const ids = mode === "wrong" ? wrongIds(p.subject || null) : favIds(p.subject || null);
        let qs = ids.map(questionOf).filter(Boolean);
        if (p.types && p.types.length) qs = qs.filter(function (q) { return p.types.indexOf(q.type) !== -1; });
        if (p.chapters && p.chapters.length) qs = qs.filter(function (q) { return p.chapters.indexOf(q.chapter) !== -1; });
        if (mode === "wrong" && qs.length === 0) {
          const pool = smartPool({ subject: p.subject || null, chapters: p.chapters || [], types: p.types || [] });
          const want = requested > 0 ? requested : 12;
          return { mode: mode, requested: requested, available: 0, take: Math.min(want, pool.length), fallback: true };
        }
        return { mode: mode, requested: requested, available: qs.length, take: requested > 0 ? Math.min(requested, qs.length) : qs.length, fallback: false };
      }
      if (mode === "ids") {
        const rawIds = Array.isArray(p.ids) ? p.ids : String(p.ids || "").split(",");
        const seen = {};
        let n = 0;
        rawIds.forEach(function (id) { const q = questionOf(String(id).trim()); if (q && !seen[q.id]) { seen[q.id] = true; n += 1; } });
        return { mode: mode, requested: requested, available: n, take: requested > 0 ? Math.min(requested, n) : n, fallback: false };
      }
      const pool = smartPool({ subject: p.subject, chapters: p.chapters || [], types: p.types || [] });
      return { mode: "smart", requested: requested, available: pool.length, take: requested > 0 ? Math.min(requested, pool.length) : pool.length, fallback: false };
    }

    function buildPractice(params) {
      const p = params || {};
      const mode = p.mode || "smart";
      const stats = getStats();
      let list = [];
      let title = "专项练习";
      let fallback = false;
      if (mode === "drill") {
        list = drillQuestions(p);
        title = "错题复刷";
      } else if (mode === "hot") {
        list = hotQuestions(p);
        title = "常考题型";
      } else if (mode === "ids") {
        const rawIds = Array.isArray(p.ids) ? p.ids : String(p.ids || "").split(",");
        const picked = [];
        rawIds.forEach(function (id) {
          const q = questionOf(String(id).trim());
          if (q && picked.indexOf(q) === -1) picked.push(q);
        });
        list = picked;
        title = "单题重练";
      } else if (mode === "wrong" || mode === "fav") {
        const ids = mode === "wrong" ? wrongIds(p.subject || null) : favIds(p.subject || null);
        let qs = ids.map(questionOf).filter(Boolean);
        if (p.types && p.types.length) qs = qs.filter(function (q) { return p.types.indexOf(q.type) !== -1; });
        if (p.chapters && p.chapters.length) qs = qs.filter(function (q) { return p.chapters.indexOf(q.chapter) !== -1; });
        title = mode === "wrong" ? "错题重练" : "收藏重练";
        if (mode === "wrong" && qs.length === 0) {
          // 错题本为空（常见于复盘周刚开始）：自动改为同范围智能练习，避免学习日没有可答题
          const pool = smartPool({ subject: p.subject || null, chapters: p.chapters || [], types: p.types || [] });
          const want = Number(p.count) > 0 ? Math.floor(Number(p.count)) : 12;
          list = E.selectQuestions(pool, {
            chapters: p.chapters || [],
            types: p.types || [],
            count: want,
            order: "smart",
            stats: stats,
            rng: p.rng || randFn
          });
          fallback = true;
        } else {
          list = qs;
        }
      } else {
        const subject = p.subject;
        if (!subject || !bank(subject)) return { error: "请先选择科目", questions: [], title: title, mode: mode, totalAvailable: 0, fallback: false };
        const order = p.order === "bank" || p.order === "random" ? p.order : "smart";
        list = E.selectQuestions(bankQuestions(subject), {
          chapters: p.chapters || [],
          types: p.types || [],
          count: 0,
          order: order,
          stats: stats,
          rng: p.rng || randFn
        });
        title = "专项练习";
      }
      const count = p.count === undefined || p.count === null || Number(p.count) <= 0 ? list.length : Math.min(Number(p.count) || 0, list.length);
      return {
        error: null,
        questions: list.slice(0, Math.max(0, count)),
        mode: mode,
        subject: p.subject || null,
        title: title,
        totalAvailable: list.length,
        fallback: fallback
      };
    }

    /* ───────────── 模拟考试 ───────────── */

    /** 旧版记录 / 会话没有卷号字段时统一补齐；校准卷保持 paperNo=null 并保留 paperId / paperTitle / paperKind */
    function withPaperFields(obj) {
      if (!obj || typeof obj !== "object") return obj;
      const kind = paperKindOf(obj);
      if (kind === "calibration") {
        const calId = isCalibrationPaperId(obj.paperId) ? obj.paperId : null;
        const calTitle = typeof obj.paperTitle === "string" && obj.paperTitle ? obj.paperTitle : null;
        if (obj.paperNo === null && obj.paperKind === "calibration" && obj.paperId === calId && obj.paperTitle === calTitle) return obj;
        return Object.assign({}, obj, {
          paperKind: "calibration",
          paperNo: null,
          paperId: calId,
          paperTitle: calTitle
        });
      }
      if (obj.paperNo !== undefined && obj.paperNo !== null) {
        if (obj.paperKind === "fixed") return obj;
        return Object.assign({}, obj, { paperKind: "fixed" });
      }
      return Object.assign({}, obj, {
        paperKind: "legacy",
        paperNo: null,
        paperId: typeof obj.paperId === "string" && obj.paperId ? obj.paperId : null,
        paperTitle: typeof obj.paperTitle === "string" && obj.paperTitle ? obj.paperTitle : null
      });
    }
    function getSession() {
      const s = store.get("session");
      if (!(s && typeof s === "object" && Array.isArray(s.paper) && s.paper.length)) return null;
      return withPaperFields(s);
    }
    function saveSession(s) { return store.set("session", s); }
    function getExams() {
      const e = store.get("exams");
      return Array.isArray(e) ? e.map(withPaperFields) : [];
    }
    function listExams() {
      return getExams().slice().sort(function (a, b) { return (b.submittedAt || 0) - (a.submittedAt || 0); });
    }
    function getExam(id) { return getExams().filter(function (r) { return r.id === id; })[0] || null; }
    function questionsForRecord(record) {
      if (!record) return [];
      return E.paperQuestions(bankQuestions(record.subject), record.paper || []);
    }
    function gradeExam(record) { return E.gradeRecord(questionsForRecord(record), record); }

    function finalizeSession(session, at, auto) {
      const questions = E.paperQuestions(bankQuestions(session.subject), session.paper);
      const submittedAt = t(at);
      const durationMs = Math.max(0, Math.min(submittedAt, session.endAt) - session.startedAt);
      const exams = getExams();
      let id = E.makeId("ex", session.startedAt, randFn);
      let guard = 0;
      while (exams.some(function (r) { return r.id === id; }) && guard++ < 10) id = E.makeId("ex", submittedAt + guard, randFn);
      const kind = paperKindOf(session);
      const paperNo = kind === "fixed" && Number(session.paperNo) >= 1 ? Number(session.paperNo) : null;
      let paperId = null, paperTitle = null;
      if (kind === "calibration") {
        const cp = calibrationPaper(session.subject);
        paperId = isCalibrationPaperId(session.paperId) ? session.paperId : (cp ? cp.id : null);
        paperTitle = typeof session.paperTitle === "string" && session.paperTitle ? session.paperTitle : (cp ? cp.title : "历史校准卷");
      } else if (paperNo) {
        paperId = session.paperId || (session.subject + "-p" + paperNo);
        paperTitle = session.paperTitle || ("固定卷 " + paperNo);
      }
      const record = {
        id: id,
        subject: session.subject,
        paperKind: kind,
        paperNo: paperNo,
        paperId: paperId,
        paperTitle: paperTitle,
        paper: session.paper.slice(),
        answers: Object.assign({}, session.answers || {}),
        marks: Object.assign({}, session.marks || {}),
        notes: Object.assign({}, session.notes || {}),
        selfAssess: {},
        startedAt: session.startedAt,
        submittedAt: submittedAt,
        endAt: session.endAt,
        durationMs: durationMs,
        autoSubmitted: !!auto
      };
      // 交卷即判客观题；答错/未答的客观题进入错题本
      questions.forEach(function (q) {
        if (E.isObjective(q) && !E.isCorrect(q, record.answers[q.id])) {
          addWrong(q, auto ? "exam-auto" : "exam", submittedAt);
        }
      });
      exams.push(record);
      store.set("exams", exams.slice(-200));
      store.del("session");
      return record;
    }

    /**
     * 同步进行中的考试：不存在返回 null；已超时则自动交卷并返回记录。
     * @returns {{session: Object|null, expiredRecord: Object|null}}
     */
    function syncExam(at) {
      const now = t(at);
      const s = getSession();
      if (!s) return { session: null, expiredRecord: null };
      if (E.isExpired(s.endAt, now)) {
        const rec = finalizeSession(s, now, true);
        return { session: null, expiredRecord: rec };
      }
      return { session: s, expiredRecord: null };
    }
    function getActiveSession(at) { return syncExam(at).session; }

    function isCalibrationSelector(paperNo) {
      return paperNo === "cal" || paperNo === "calibration" || isCalibrationPaperId(paperNo);
    }
    /** 同一时间只保留一场进行中的考试：未超时则续考，已超时先自动交卷 */
    function resumeOrExpire(now) {
      const existing = getSession();
      if (!existing) return null;
      if (!E.isExpired(existing.endAt, now)) return { ok: true, resumed: true, session: existing };
      finalizeSession(existing, now, true);
      return null;
    }
    function buildSession(subject, now, p, kind) {
      const session = {
        id: E.makeId("ses", now, randFn),
        subject: subject,
        paperKind: kind,
        paperNo: kind === "calibration" ? null : p.no,
        paperId: p.id,
        paperTitle: p.title,
        paper: p.questions.slice(),
        answers: {},
        marks: {},
        notes: {},
        index: 0,
        startedAt: now,
        endAt: now + config.examMinutes * 60000
      };
      saveSession(session);
      return session;
    }

    /**
     * 开始考试；若已有未超时的考试则续考（resumed=true，保留原卷号 / 原校准卷）。
     * paperNo 省略时默认第 1 套固定卷；传 "cal"（或 "cal-general" 等校准卷 ID）则开始该科历史校准卷。
     * 记录与会话都会带上 paperKind / paperNo / paperId / paperTitle；校准卷 paperNo 恒为 null。
     */
    function startExam(subject, at, paperNo) {
      const now = t(at);
      if (!bank(subject)) return { ok: false, error: "科目不存在或题库尚未加载" };
      if (isCalibrationSelector(paperNo)) {
        const cp = calibrationPaper(subject);
        if (!cp) return { ok: false, error: "该科目没有可用的历史校准卷" };
        if (typeof paperNo === "string" && paperNo !== "cal" && paperNo !== "calibration" && paperNo !== cp.id) {
          return { ok: false, error: "该科目没有找到这份历史校准卷" };
        }
        const resumedCal = resumeOrExpire(now);
        if (resumedCal) return resumedCal;
        return { ok: true, resumed: false, session: buildSession(subject, now, cp, "calibration") };
      }
      const ps = papersOf(subject);
      if (!ps.length) return { ok: false, error: "该科目还没有可用的整卷" };
      const resumedFixed = resumeOrExpire(now);
      if (resumedFixed) return resumedFixed;
      const wantNo = paperNo === undefined || paperNo === null || paperNo === "" ? 1 : Number(paperNo);
      if (!isFinite(wantNo) || Math.floor(wantNo) !== wantNo) return { ok: false, error: "固定卷编号无效" };
      const p = ps.filter(function (x) { return x.no === wantNo; })[0];
      if (!p || !p.questions.length) return { ok: false, error: "没有找到固定卷 " + wantNo + "（可选 1–" + ps.length + "）" };
      return { ok: true, resumed: false, session: buildSession(subject, now, p, "fixed") };
    }
    /** 开始（或续考）某科的历史校准卷；沿用固定卷的计时、续考、交卷、自评与记录流程 */
    function startCalibrationExam(subject, at) { return startExam(subject, at, "cal"); }

    function saveExamAnswer(qid, value, at) {
      const now = t(at);
      const s = getSession();
      if (!s) return { ok: false, reason: "no-session" };
      if (E.isExpired(s.endAt, now)) return { ok: false, reason: "expired", record: finalizeSession(s, now, true) };
      if (s.paper.indexOf(qid) === -1) return { ok: false, reason: "not-in-paper" };
      const q = questionOf(qid);
      const validKeys = q && Array.isArray(q.options) ? q.options.map(function (o) { return o.key; }) : ["A", "B", "C", "D", "E"];
      const val = E.keysOf(value).filter(function (k) { return validKeys.indexOf(k) !== -1; });
      if (!val.length) delete s.answers[qid]; else s.answers[qid] = val;
      saveSession(s);
      return { ok: true, answer: val };
    }
    function saveExamNote(qid, text, at) {
      const now = t(at);
      const s = getSession();
      if (!s) return { ok: false, reason: "no-session" };
      if (E.isExpired(s.endAt, now)) return { ok: false, reason: "expired", record: finalizeSession(s, now, true) };
      const clean = String(text === undefined || text === null ? "" : text).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").slice(0, 5000);
      if (!clean) delete s.notes[qid]; else s.notes[qid] = clean;
      saveSession(s);
      return { ok: true, note: clean };
    }
    function setExamIndex(i, at) {
      const s = getSession();
      if (!s) return false;
      const idx = Math.max(0, Math.min(s.paper.length - 1, Number(i) || 0));
      s.index = idx;
      return saveSession(s);
    }
    function toggleExamMark(qid, at) {
      const now = t(at);
      const s = getSession();
      if (!s) return { ok: false, reason: "no-session" };
      if (E.isExpired(s.endAt, now)) return { ok: false, reason: "expired", record: finalizeSession(s, now, true) };
      if (s.marks[qid]) delete s.marks[qid]; else s.marks[qid] = true;
      saveSession(s);
      return { ok: true, marked: !!s.marks[qid] };
    }
    function submitExam(at, opts) {
      const now = t(at);
      const s = getSession();
      if (!s) return { ok: false, reason: "no-session" };
      const rec = finalizeSession(s, now, !!(opts && opts.auto));
      return { ok: true, record: rec };
    }

    /** 主观题自评：checked 为勾选的要点下标数组；assessed=true 表示本题已自评 */
    function assessSubjective(examId, qid, checked, assessed, at) {
      const exams = getExams();
      const rec = exams.filter(function (r) { return r.id === examId; })[0];
      if (!rec) return null;
      const q = questionOf(qid);
      if (!q || !E.isSubjective(q)) return null;
      const valid = [];
      (Array.isArray(checked) ? checked : []).forEach(function (i) {
        const n = Number(i);
        if (Number.isInteger(n) && n >= 0 && n < q.points.length && valid.indexOf(n) === -1) valid.push(n);
      });
      valid.sort(function (a, b) { return a - b; });
      if (!rec.selfAssess || typeof rec.selfAssess !== "object") rec.selfAssess = {};
      rec.selfAssess[qid] = { checked: valid, assessed: assessed === true };
      store.set("exams", exams);
      return E.gradeRecord(E.paperQuestions(bankQuestions(rec.subject), rec.paper), rec);
    }

    /* ───────────── 按章节薄弱分析（只统计真实客观题作答记录） ───────────── */

    /**
     * 按科目逐章统计：样本量 attempts（客观题作答次数）、正确率 accuracy、覆盖题数、
     * 错题本内客观题数量 wrong；样本不足 / 暂无记录会明确标注。
     * 主观题不参与正确率计算；错题只计客观题，与「真实客观题记录」口径一致。
     */
    function chapterAnalysis(subjectId) {
      const subj = CCAA.SUBJECT_MAP && CCAA.SUBJECT_MAP[subjectId];
      if (!subj) return null;
      const stats = getStats();
      const wrong = getWrong();
      const qs = bankQuestions(subjectId);
      const minSample = Number(config.weakMinSample) > 0 ? Math.floor(Number(config.weakMinSample)) : 8;
      const weakAcc = Number(config.weakAccuracy) > 0 ? Number(config.weakAccuracy) : 60;
      const watchAcc = Number(config.weakWatch) > 0 ? Number(config.weakWatch) : 80;
      const chapters = subj.chapters.map(function (c) {
        const scope = qs.filter(function (q) { return q.chapter === c.id; });
        const obj = scope.filter(function (q) { return E.isObjective(q); });
        let attempts = 0, correct = 0, covered = 0;
        const wrongIds = [];
        obj.forEach(function (q) {
          const st = stats[q.id];
          if (st && st.seen > 0) {
            covered += 1;
            attempts += st.seen;
            correct += Math.max(0, Math.min(st.seen, Number(st.correct) || 0));
          }
          if (wrong[q.id]) wrongIds.push(q.id);
        });
        const accuracy = attempts > 0 ? Math.round((correct / attempts) * 100) : null;
        let status = "empty";
        if (attempts > 0) {
          if (attempts < minSample) status = "low";
          else if (accuracy < weakAcc) status = "weak";
          else if (accuracy < watchAcc) status = "watch";
          else status = "good";
        }
        return {
          id: c.id, title: c.title, attempts: attempts, correct: correct, accuracy: accuracy,
          covered: covered, total: obj.length, totalAll: scope.length,
          wrong: wrongIds.length, wrongIds: wrongIds, status: status
        };
      });
      const sum = function (k, rows) { return rows.reduce(function (a, r) { return a + r[k]; }, 0); };
      const attempts = sum("attempts", chapters);
      const correct = sum("correct", chapters);
      const wrongTotal = sum("wrong", chapters);
      const covered = sum("covered", chapters);
      const total = sum("total", chapters);
      const weak = chapters.filter(function (r) { return r.status === "weak"; }).map(function (r) { return r.id; });
      return {
        subject: subjectId,
        chapters: chapters,
        attempts: attempts, correct: correct, accuracy: attempts > 0 ? Math.round((correct / attempts) * 100) : null,
        covered: covered, total: total, wrong: wrongTotal,
        wrongOpen: wrongIds(subjectId).filter(function (id) { const q = questionOf(id); return q && E.isObjective(q); }).length,
        hasRecords: attempts > 0,
        weak: weak,
        sampleEnough: attempts >= minSample,
        thresholds: { minSample: minSample, weak: weakAcc, watch: watchAcc }
      };
    }

    /* ───────────── 首页统计 ───────────── */

    function subjectStats(subjectId) {
      const b = bank(subjectId);
      const qs = b ? b.questions : [];
      const stats = getStats();
      let seen = 0, attempts = 0, correctAttempts = 0;
      qs.forEach(function (q) {
        const st = stats[q.id];
        if (st && st.seen > 0) {
          seen += 1;
          attempts += st.seen;
          correctAttempts += st.correct || 0;
        }
      });
      const subj = CCAA.SUBJECT_MAP[subjectId];
      const weeks = subj ? subj.weeks : [];
      const weeksDone = weeks.filter(function (w) { return isWeekDone(w); }).length;
      return {
        subject: subjectId,
        total: qs.length,
        seen: seen,
        attempts: attempts,
        correctAttempts: correctAttempts,
        accuracy: attempts > 0 ? Math.round((correctAttempts / attempts) * 100) : null,
        wrong: wrongCount(subjectId),
        fav: favCount(subjectId),
        weeksDone: weeksDone,
        weeksTotal: weeks.length
      };
    }

    function recentRecords(limit) {
      const n = limit || 5;
      const out = [];
      listExams().slice(0, n).forEach(function (r) {
        const g = gradeExam(r);
        out.push({ type: "exam", at: r.submittedAt || r.startedAt, subject: r.subject, record: r, grade: g });
      });
      getActivity().slice(-n).forEach(function (a) {
        out.push({ type: "practice", at: a.at, activity: a });
      });
      out.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
      return out.slice(0, n);
    }

    /* ───────────── 数据导出 / 导入 ───────────── */

    function exportText(at) { return store.exportText(at === undefined ? nowFn() : at); }
    function previewImport(text) { return store.parseImport(text); }
    function applyImport(parsed) {
      if (!parsed || !parsed.ok || !parsed.data) return { ok: false, error: "请先通过校验" };
      return store.applyImport(parsed.data, nowFn());
    }
    function undoImport() { return store.undoImport(); }
    function backupInfo() { return store.backupInfo(); }
    function resetAll() { return store.reset(); }
    function isPersistent() { return store.isPersistent(); }

    return {
      // 进度
      getProgress: getProgress,
      isWeekItemDone: isWeekItemDone,
      setWeekItem: setWeekItem,
      setWeekDone: setWeekDone,
      weekDoneCount: weekDoneCount,
      isWeekDone: isWeekDone,
      completedWeeks: completedWeeks,
      courseWeek: courseWeek,
      todayTask: todayTask,
      // 错题 / 收藏 / 统计
      getWrong: getWrong,
      addWrong: addWrong,
      removeWrong: removeWrong,
      wrongIds: wrongIds,
      wrongCount: wrongCount,
      getFav: getFav,
      isFavorite: isFavorite,
      toggleFavorite: toggleFavorite,
      favIds: favIds,
      favCount: favCount,
      getStats: getStats,
      recordPracticeResult: recordPracticeResult,
      recordSubjectivePractice: recordSubjectivePractice,
      wrongMeta: wrongMeta,
      recordDrillResult: recordDrillResult,
      drillNeed: drillNeed,
      drillQuestions: drillQuestions,
      hotQuestions: hotQuestions,
      hotSummary: hotSummary,
      getActivity: getActivity,
      finishPractice: finishPractice,
      buildPractice: buildPractice,
      practiceAvailability: practiceAvailability,
      // 考试
      getSession: getSession,
      syncExam: syncExam,
      getActiveSession: getActiveSession,
      startExam: startExam,
      startCalibrationExam: startCalibrationExam,
      paperOf: paperOf,
      papersOf: papersOf,
      paperInfo: paperInfo,
      paperLabel: paperLabel,
      paperKindOf: paperKindOf,
      isCalibrationPaperId: isCalibrationPaperId,
      calibrationPaper: calibrationPaper,
      calibrationPapersOf: calibrationPapersOf,
      chapterAnalysis: chapterAnalysis,
      saveExamAnswer: saveExamAnswer,
      saveExamNote: saveExamNote,
      setExamIndex: setExamIndex,
      toggleExamMark: toggleExamMark,
      submitExam: submitExam,
      assessSubjective: assessSubjective,
      getExams: getExams,
      listExams: listExams,
      getExam: getExam,
      questionsForRecord: questionsForRecord,
      gradeExam: gradeExam,
      // 首页
      subjectStats: subjectStats,
      recentRecords: recentRecords,
      subjectName: subjectName,
      // 数据
      exportText: exportText,
      previewImport: previewImport,
      applyImport: applyImport,
      undoImport: undoImport,
      backupInfo: backupInfo,
      resetAll: resetAll,
      isPersistent: isPersistent
    };
  }

  CCAA.createServices = createServices;
  if (typeof window !== "undefined") {
    // 即使 store.js 的初始化因存储异常而未能创建 store，这里也退回内存 store，保证页面可用
    CCAA.services = createServices(typeof CCAA.store !== "undefined" && CCAA.store ? CCAA.store : CCAA.createStore(null));
  }
})();
