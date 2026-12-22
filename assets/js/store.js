/*
 * 研习室 · CCAA 五科备考站 —— 本地存储层
 * - localStorage 版本化 + 命名空间隔离（前缀 ccaa-study:v1:）
 * - 所有读写带异常保护；localStorage 不可用时自动退回内存存储（并标记 persistent=false）
 * - 导出 / 导入校验（只接受 app=ccaa-study、schema=1 的对象；逐字段清洗；不执行、不渲染任何导入文本）
 * - 导入前自动把现有数据快照到 backup，可一键撤销
 */
(function () {
  "use strict";
  const CCAA = (globalThis.CCAA = globalThis.CCAA || {});

  const DATA_KEYS = ["meta", "progress", "wrong", "fav", "stats", "exams", "session", "activity"];
  const EXPORT_KEYS = ["meta", "progress", "wrong", "fav", "stats", "exams", "activity"];
  const WEEK_ITEMS = ["d1", "d2", "d3", "d4", "d5", "weekend"];
  const QID_RE = /^[A-Z]{3}-[SMJECI]-\d{3}$/;
  const SUBJECT_IDS = ["general", "itsms", "qms", "mgmt", "isms"];
  const SUBJECT_BY_CODE = { GEN: "general", ITS: "itsms", QMS: "qms", MGT: "mgmt", ISM: "isms" };
  const MAX_BYTES = 2 * 1024 * 1024;

  function isPlain(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function intIn(v, min, max, dflt) {
    const n = Number(v);
    if (!isFinite(n)) return dflt;
    return Math.max(min, Math.min(max, Math.round(n)));
  }
  function cleanText(s, max) {
    if (typeof s !== "string") return "";
    // 去掉控制字符（保留换行与制表符），并按上限截断；文本始终由页面用 textContent 渲染
    return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").slice(0, max || 5000);
  }
  function guessSubject(qid) { return SUBJECT_BY_CODE[String(qid).slice(0, 3)] || "general"; }
  function cleanAnswerValue(v) {
    const arr = Array.isArray(v) ? v : [v];
    const out = [];
    arr.forEach(function (k) {
      if (typeof k === "string" && /^[A-E]$/.test(k) && out.indexOf(k) === -1) out.push(k);
    });
    return out.sort();
  }
  function cleanStringMap(obj, maxLen) {
    const out = {};
    if (!isPlain(obj)) return out;
    Object.keys(obj).slice(0, 500).forEach(function (k) {
      if (QID_RE.test(k) && typeof obj[k] === "string") out[k] = cleanText(obj[k], maxLen || 5000);
    });
    return out;
  }

  function createStore(rawStorage, options) {
    const opt = Object.assign(
      { prefix: (CCAA.CONFIG && CCAA.CONFIG.storagePrefix) || "ccaa-study:v1:", appId: "ccaa-study", schema: 1 },
      options || {}
    );
    const prefix = opt.prefix;
    const mem = new Map();
    let persistent = false;
    let lastError = "";
    try {
      if (rawStorage && typeof rawStorage.getItem === "function" && typeof rawStorage.setItem === "function") {
        rawStorage.setItem(prefix + "__probe", "1");
        rawStorage.removeItem(prefix + "__probe");
        persistent = true;
      }
    } catch (e) {
      persistent = false;
      lastError = String(e && e.message ? e.message : e);
    }

    function backend() { return persistent ? rawStorage : null; }

    function readRaw(name) {
      try {
        const key = prefix + name;
        const text = backend() ? backend().getItem(key) : (mem.has(key) ? mem.get(key) : null);
        if (text === null || text === undefined) return null;
        return JSON.parse(text);
      } catch (e) {
        lastError = "读取本地数据失败";
        return null;
      }
    }

    function writeRaw(name, value) {
      try {
        const key = prefix + name;
        const text = JSON.stringify(value);
        if (backend()) backend().setItem(key, text);
        else mem.set(key, text);
        return true;
      } catch (e) {
        lastError = "写入本地数据失败（可能是存储空间不足或浏览器禁用了本地存储）";
        return false;
      }
    }

    function removeRaw(name) {
      try {
        const key = prefix + name;
        if (backend()) backend().removeItem(key);
        else mem.delete(key);
        return true;
      } catch (e) {
        lastError = "清除本地数据失败";
        return false;
      }
    }

    function get(name) { return readRaw(name); }
    function set(name, value) { return writeRaw(name, value); }
    function del(name) { return removeRaw(name); }

    function namespacedKeys() {
      const out = [];
      try {
        if (backend()) {
          for (let i = 0; i < backend().length; i++) {
            const k = backend().key(i);
            if (typeof k === "string" && k.indexOf(prefix) === 0) out.push(k);
          }
        } else {
          mem.forEach(function (_v, k) { if (k.indexOf(prefix) === 0) out.push(k); });
        }
      } catch (e) { /* 忽略遍历异常 */ }
      return out;
    }

    /** 只清除本应用命名空间下的键，不影响同域其他数据 */
    function reset() {
      namespacedKeys().forEach(function (k) {
        try { if (backend()) backend().removeItem(k); else mem.delete(k); } catch (e) { /* 忽略 */ }
      });
      return true;
    }

    function snapshot(keys) {
      const out = {};
      (keys || DATA_KEYS).forEach(function (k) {
        const v = readRaw(k);
        if (v !== null && v !== undefined) out[k] = v;
      });
      return out;
    }

    /* ───────────── 导出 ───────────── */

    function exportObject(now) {
      const ts = now === undefined ? Date.now() : now;
      const data = snapshot(EXPORT_KEYS);
      // 即使用户还没产生任何记录，也导出完整的 meta，保证备份结构稳定
      if (!isPlain(data.meta)) data.meta = { schema: opt.schema, createdAt: ts, lastOpenedAt: ts };
      return {
        app: opt.appId,
        schema: opt.schema,
        exportedAt: new Date(ts).toISOString(),
        data: data
      };
    }

    function exportText(now) {
      return JSON.stringify(exportObject(now), null, 2);
    }

    /* ───────────── 导入校验与清洗 ───────────── */

    function parseImport(text) {
      const errors = [];
      const warnings = [];
      let dropped = 0;
      function fail(msg) {
        errors.push(msg);
        return { ok: false, errors: errors, warnings: warnings, data: null, summary: null, dropped: 0 };
      }
      if (typeof text !== "string" || text.trim() === "") return fail("导入内容为空");
      if (text.length > MAX_BYTES) return fail("文件过大（超过 2MB），已拒绝导入");
      let obj;
      try { obj = JSON.parse(text); } catch (e) { return fail("不是有效的 JSON 文件，请检查是否选对了备份文件"); }
      if (!isPlain(obj)) return fail("备份文件格式不正确：顶层应为对象");
      if (obj.app !== opt.appId) return fail("这不是研习室的备份文件（app 标识不匹配）");
      if (obj.schema !== opt.schema) {
        return fail("数据版本不兼容：当前仅支持 schema " + opt.schema + (isNum(obj.schema) && obj.schema > opt.schema ? "，备份来自更新版本" : ""));
      }
      if (!isPlain(obj.data)) return fail("备份文件缺少 data 内容");

      const src = obj.data;
      const data = {};

      // meta
      data.meta = {
        schema: opt.schema,
        createdAt: isNum(src.meta && src.meta.createdAt) ? src.meta.createdAt : Date.now(),
        lastOpenedAt: Date.now()
      };

      // progress：仅保留 1–16 周、固定 6 个打卡项
      data.progress = { weeks: {} };
      if (isPlain(src.progress) && isPlain(src.progress.weeks)) {
        for (let w = 1; w <= 16; w++) {
          const raw = src.progress.weeks[String(w)] || src.progress.weeks[w];
          if (!isPlain(raw)) continue;
          const items = {};
          let any = false;
          WEEK_ITEMS.forEach(function (it) {
            const v = raw.items && raw.items[it] === true;
            if (v) any = true;
            items[it] = v;
          });
          if (any) data.progress.weeks[String(w)] = { items: items };
        }
      } else if (src.progress !== undefined) {
        warnings.push("学习进度格式无效，已忽略");
      }

      // wrong
      data.wrong = {};
      if (isPlain(src.wrong)) {
        Object.keys(src.wrong).slice(0, 5000).forEach(function (id) {
          const v = src.wrong[id];
          if (!QID_RE.test(id) || !isPlain(v)) { dropped += 1; return; }
          data.wrong[id] = {
            subject: SUBJECT_IDS.indexOf(v.subject) !== -1 ? v.subject : guessSubject(id),
            count: intIn(v.count, 1, 9999, 1),
            lastAt: isNum(v.lastAt) ? v.lastAt : Date.now(),
            reason: cleanText(v.reason, 40),
            // 错题复刷：streak 为连续答对次数（达到 drillStreak 移出），rounds 为累计复刷作答次数
            streak: intIn(v.streak, 0, 10, 0),
            rounds: intIn(v.rounds, 0, 99999, 0)
          };
        });
      } else if (src.wrong !== undefined) warnings.push("错题本数据格式无效，已忽略");

      // fav
      data.fav = {};
      if (isPlain(src.fav)) {
        Object.keys(src.fav).slice(0, 5000).forEach(function (id) {
          const v = isPlain(src.fav[id]) ? src.fav[id] : {};
          if (!QID_RE.test(id)) { dropped += 1; return; }
          data.fav[id] = {
            subject: SUBJECT_IDS.indexOf(v.subject) !== -1 ? v.subject : guessSubject(id),
            at: isNum(v.at) ? v.at : Date.now()
          };
        });
      } else if (src.fav !== undefined) warnings.push("收藏数据格式无效，已忽略");

      // stats
      data.stats = {};
      if (isPlain(src.stats)) {
        Object.keys(src.stats).slice(0, 5000).forEach(function (id) {
          const v = src.stats[id];
          if (!QID_RE.test(id) || !isPlain(v)) { dropped += 1; return; }
          const seen = intIn(v.seen, 0, 9999, 0);
          const correct = intIn(v.correct, 0, seen, 0);
          const wrong = intIn(v.wrong, 0, seen - correct, 0);
          data.stats[id] = { seen: seen, correct: correct, wrong: wrong };
        });
      } else if (src.stats !== undefined) warnings.push("答题统计格式无效，已忽略");

      // exams
      data.exams = [];
      if (Array.isArray(src.exams)) {
        src.exams.slice(0, 500).forEach(function (r) {
          const clean = cleanExam(r);
          if (clean) data.exams.push(clean); else dropped += 1;
        });
      } else if (src.exams !== undefined) warnings.push("考试记录格式无效，已忽略");

      // session：进行中的考试；校验不通过则丢弃（不影响其他数据）
      data.session = isPlain(src.session) ? cleanSession(src.session) : null;
      if (data.session === null && src.session) { dropped += 1; warnings.push("进行中的考试状态无效，已忽略"); }

      // activity
      data.activity = [];
      if (Array.isArray(src.activity)) {
        src.activity.slice(0, 100).forEach(function (a) {
          if (!isPlain(a)) return;
          const at = isNum(a.at) ? a.at : 0;
          if (!at) return;
          data.activity.push({
            type: "practice",
            at: at,
            subject: SUBJECT_IDS.indexOf(a.subject) !== -1 ? a.subject : null,
            mode: ["smart", "wrong", "fav", "drill", "ids", "hot"].indexOf(a.mode) !== -1 ? a.mode : "smart",
            total: intIn(a.total, 0, 500, 0),
            correct: intIn(a.correct, 0, 500, 0),
            title: cleanText(a.title, 60)
          });
        });
      }

      // 统计摘要（供导入确认弹层展示）
      let weeksDone = 0;
      for (let w = 1; w <= 16; w++) {
        const raw = data.progress.weeks[String(w)];
        if (raw && WEEK_ITEMS.every(function (it) { return raw.items[it] === true; })) weeksDone += 1;
      }
      const summary = {
        exportedAt: typeof obj.exportedAt === "string" ? cleanText(obj.exportedAt, 40) : "",
        wrong: Object.keys(data.wrong).length,
        fav: Object.keys(data.fav).length,
        stats: Object.keys(data.stats).length,
        exams: data.exams.length,
        weeksDone: weeksDone,
        activity: data.activity.length,
        hasSession: !!data.session,
        dropped: dropped
      };
      if (dropped > 0) warnings.push("有 " + dropped + " 条格式不正确的内容已被忽略");
      return { ok: errors.length === 0, errors: errors, warnings: warnings, data: data, summary: summary, dropped: dropped };
    }

    /**
     * 考试记录 / 会话的卷字段清洗：
     *   固定卷：paperNo 1–5 + paperId（形如 general-p1）+ paperTitle（默认「固定卷 N」）
     *   历史校准卷（单独注册）：paperKind="calibration"、paperNo=null、paperId 形如 cal-general、paperTitle 保留；
     *   旧版记录（无卷号）：全部 null。校准卷记录不会挤占固定卷号，也不会被误标成固定卷或旧版整卷。
     */
    function paperMeta(r) {
      const rawId = r && typeof r.paperId === "string" ? r.paperId : "";
      const calId = /^cal-[a-z]+$/.test(rawId);
      if ((r && r.paperKind === "calibration") || calId) {
        const rawTitle = r && typeof r.paperTitle === "string" && r.paperTitle.trim() ? cleanText(r.paperTitle, 40) : "";
        return { paperKind: "calibration", paperNo: null, paperId: calId ? rawId : null, paperTitle: rawTitle || "历史校准卷" };
      }
      const no = r && Number(r.paperNo);
      if (!Number.isInteger(no) || no < 1 || no > 5) return { paperKind: "legacy", paperNo: null, paperId: null, paperTitle: null };
      const pid = r && typeof r.paperId === "string" && /^[a-z]+-p[1-5]$/.test(r.paperId) ? r.paperId : null;
      const title = r && typeof r.paperTitle === "string" && r.paperTitle.trim() ? cleanText(r.paperTitle, 40) : ("固定卷 " + no);
      return { paperKind: "fixed", paperNo: no, paperId: pid, paperTitle: title };
    }

    function cleanExam(r) {
      if (!isPlain(r)) return null;
      if (SUBJECT_IDS.indexOf(r.subject) === -1) return null;
      if (!Array.isArray(r.paper) || r.paper.length === 0 || r.paper.length > 120) return null;
      const paper = [];
      for (const id of r.paper) {
        if (typeof id !== "string" || !QID_RE.test(id)) return null;
        if (paper.indexOf(id) === -1) paper.push(id);
      }
      if (!isNum(r.startedAt) || !isNum(r.submittedAt)) return null;
      const answers = {};
      if (isPlain(r.answers)) {
        Object.keys(r.answers).slice(0, 200).forEach(function (qid) {
          if (!QID_RE.test(qid)) return;
          const val = cleanAnswerValue(r.answers[qid]);
          if (val.length) answers[qid] = val;
        });
      }
      const marks = {};
      if (isPlain(r.marks)) {
        Object.keys(r.marks).slice(0, 200).forEach(function (qid) { if (QID_RE.test(qid) && r.marks[qid] === true) marks[qid] = true; });
      }
      const selfAssess = {};
      if (isPlain(r.selfAssess)) {
        Object.keys(r.selfAssess).slice(0, 100).forEach(function (qid) {
          const sa = r.selfAssess[qid];
          if (!QID_RE.test(qid) || !isPlain(sa)) return;
          const checked = [];
          (Array.isArray(sa.checked) ? sa.checked : []).slice(0, 30).forEach(function (i) {
            const n = Number(i);
            if (Number.isInteger(n) && n >= 0 && n < 30 && checked.indexOf(n) === -1) checked.push(n);
          });
          checked.sort(function (a, b) { return a - b; });
          selfAssess[qid] = { checked: checked, assessed: sa.assessed === true };
        });
      }
      const pm = paperMeta(r);
      return {
        id: typeof r.id === "string" && /^[\w-]{1,64}$/.test(r.id) ? r.id : "ex-import-" + Math.floor(Math.random() * 1e9).toString(36),
        subject: r.subject,
        paperKind: pm.paperKind,
        paperNo: pm.paperNo,
        paperId: pm.paperId,
        paperTitle: pm.paperTitle,
        paper: paper,
        answers: answers,
        marks: marks,
        notes: cleanStringMap(r.notes, 5000),
        selfAssess: selfAssess,
        startedAt: r.startedAt,
        submittedAt: r.submittedAt,
        endAt: isNum(r.endAt) ? r.endAt : r.startedAt + 120 * 60000,
        durationMs: isNum(r.durationMs) ? Math.max(0, r.durationMs) : Math.max(0, r.submittedAt - r.startedAt),
        autoSubmitted: r.autoSubmitted === true
      };
    }

    function cleanSession(s) {
      if (!isPlain(s)) return null;
      if (SUBJECT_IDS.indexOf(s.subject) === -1) return null;
      if (!Array.isArray(s.paper) || s.paper.length === 0 || s.paper.length > 120) return null;
      for (const id of s.paper) if (typeof id !== "string" || !QID_RE.test(id)) return null;
      if (!isNum(s.startedAt) || !isNum(s.endAt) || s.endAt <= s.startedAt) return null;
      const answers = {};
      if (isPlain(s.answers)) Object.keys(s.answers).slice(0, 200).forEach(function (qid) {
        if (!QID_RE.test(qid)) return;
        const val = cleanAnswerValue(s.answers[qid]);
        if (val.length) answers[qid] = val;
      });
      const marks = {};
      if (isPlain(s.marks)) Object.keys(s.marks).slice(0, 200).forEach(function (qid) { if (QID_RE.test(qid) && s.marks[qid] === true) marks[qid] = true; });
      const pm = paperMeta(s);
      return {
        id: typeof s.id === "string" && /^[\w-]{1,64}$/.test(s.id) ? s.id : "ex-" + s.startedAt.toString(36),
        subject: s.subject,
        paperKind: pm.paperKind,
        paperNo: pm.paperNo,
        paperId: pm.paperId,
        paperTitle: pm.paperTitle,
        paper: s.paper.slice(),
        answers: answers,
        marks: marks,
        notes: cleanStringMap(s.notes, 5000),
        index: intIn(s.index, 0, s.paper.length - 1, 0),
        startedAt: s.startedAt,
        endAt: s.endAt
      };
    }

    /* ───────────── 导入应用 / 撤销 ───────────── */

    function applyImport(cleanData, now) {
      if (!isPlain(cleanData)) return { ok: false, error: "导入数据无效" };
      const at = now === undefined ? Date.now() : now;
      const backup = { at: at, data: snapshot(DATA_KEYS) };
      if (!writeRaw("backup", backup)) return { ok: false, error: "无法保存导入前快照，已取消导入" };
      DATA_KEYS.forEach(function (k) { removeRaw(k); });
      const failed = [];
      DATA_KEYS.forEach(function (k) {
        if (k === "backup") return;
        const v = cleanData[k];
        if (v !== undefined && v !== null) {
          if (!writeRaw(k, v)) failed.push(k);
        }
      });
      if (failed.length) return { ok: false, error: "部分数据写入失败：" + failed.join("、") };
      return { ok: true, at: at };
    }

    function backupInfo() {
      const b = readRaw("backup");
      if (!isPlain(b) || !isPlain(b.data)) return null;
      let exams = 0, wrong = 0, fav = 0;
      if (Array.isArray(b.data.exams)) exams = b.data.exams.length;
      if (isPlain(b.data.wrong)) wrong = Object.keys(b.data.wrong).length;
      if (isPlain(b.data.fav)) fav = Object.keys(b.data.fav).length;
      return { at: isNum(b.at) ? b.at : 0, exams: exams, wrong: wrong, fav: fav };
    }

    function undoImport() {
      const b = readRaw("backup");
      if (!isPlain(b) || !isPlain(b.data)) return false;
      DATA_KEYS.forEach(function (k) { removeRaw(k); });
      DATA_KEYS.forEach(function (k) {
        if (b.data[k] !== undefined && b.data[k] !== null) writeRaw(k, b.data[k]);
      });
      removeRaw("backup");
      return true;
    }

    return {
      prefix: prefix,
      appId: opt.appId,
      schema: opt.schema,
      isPersistent: function () { return persistent; },
      lastError: function () { return lastError; },
      get: get,
      set: set,
      del: del,
      namespacedKeys: namespacedKeys,
      reset: reset,
      snapshot: snapshot,
      exportObject: exportObject,
      exportText: exportText,
      parseImport: parseImport,
      applyImport: applyImport,
      backupInfo: backupInfo,
      undoImport: undoImport
    };
  }

  CCAA.createStore = createStore;
  CCAA.STORE_KEYS = DATA_KEYS;
  CCAA.STORE_EXPORT_KEYS = EXPORT_KEYS;
  CCAA.STORE_WEEK_ITEMS = WEEK_ITEMS;

  // 浏览器环境自动创建默认 store（Node 测试不触发）
  // 注意：读取 window.localStorage 的 getter 本身也可能抛错（隐私模式 / 企业策略 / 沙箱 iframe），
  // 必须整体放进 try，失败时退回内存存储，绝不能让初始化异常冒泡成白屏。
  if (typeof window !== "undefined") {
    let raw = null;
    try { raw = window.localStorage; } catch (e) { raw = null; }
    try {
      CCAA.store = createStore(raw);
    } catch (e) {
      try { CCAA.store = createStore(null); } catch (e2) { /* 极端情况：交由 services 自行创建 */ }
    }
  }
})();
