/*
 * 研习室 · 历史考点校准卷
 * 数据只来自 data/calibration.js（CCAA.CALIBRATION，离线生成）；不读取第三方页面、不复制任何历史题面或答案，
 * 也不直接读写浏览器本地存储（作答与考试记录一律走 CCAA.services）。
 * 页面结构：科目标签 → 开始考试主卡 → 样本来源与旧版差异 → 逐题考点（可筛选 / 折叠）
 *          → 各章客观题数量对照 → 新卷结构与校准算法 → 口径与声明。
 * 统计口径独立于历年考情分析的 160 条样本，任何数字都不与之合并或相加。
 */
(function () {
  "use strict";
  const CCAA = (globalThis.CCAA = globalThis.CCAA || {});
  const ui = CCAA.ui;
  const h = ui.h;
  const icon = ui.icon;
  const L = CCAA.links;
  const E = CCAA.engine;
  CCAA.views = CCAA.views || {};

  function fmtAvg(v) {
    const n = Number(v);
    if (!isFinite(n)) return "—";
    return Number.isInteger(n) ? String(n) : n.toFixed(2);
  }
  function fmtRaw(v) {
    const n = Number(v);
    return isFinite(n) ? n.toFixed(4) : "—";
  }
  function pct(a, b) {
    const na = Number(a), nb = Number(b);
    if (!isFinite(na) || !isFinite(nb) || nb <= 0) return "—";
    return ((na / nb) * 100).toFixed(1) + "%";
  }
  function pad2(n) { return n < 10 ? "0" + n : String(n); }

  CCAA.views.calibration = function (ctx) {
    const C = CCAA.CALIBRATION;
    const svc = CCAA.services;
    const q = (ctx && ctx.query) || {};
    const PAGE_TITLE = "历史考点校准卷";

    function emptyCard(title, text, action) {
      return h("div", { class: "page calib-page" },
        ui.pageHead({ eyebrow: "历史考点校准卷", title: title, desc: "通用基础（2024-08 样本）与 IT 服务（2024-03 样本）各有一套历史考点校准卷；历史样本单独统计，不与固定卷、历年考情分析合并。" }),
        h("section", { class: "card card-pad" }, ui.emptyState({
          icon: "compass", title: title, text: text,
          action: action || ui.linkBtn("#/exam", "返回模拟考试", "btn-primary", "timer")
        }))
      );
    }

    if (!C || !C.subjects || !Array.isArray(C.subjectIds)) {
      return { el: emptyCard("校准卷数据未加载", "data/calibration.js 没有加载成功，请检查页面资源后重试。"), title: PAGE_TITLE };
    }
    const ids = C.subjectIds.filter(function (id) { return C.subjects[id] && C.subjects[id].paper && CCAA.SUBJECT_MAP[id]; });
    if (!ids.length) {
      return { el: emptyCard("校准卷数据未加载", "data/calibration.js 中没有可用的校准卷注册信息。"), title: PAGE_TITLE };
    }
    let sid = null;
    if (q.subject === undefined || q.subject === "") sid = ids[0];
    else if (ids.indexOf(q.subject) !== -1) sid = q.subject;
    if (!sid) {
      const links = h("div", { class: "chip-row calib-empty-links" }, ids.map(function (id) {
        return ui.linkBtn("#/calibration?subject=" + id, CCAA.SUBJECT_MAP[id].short + " · 历史校准卷", "btn-primary", "layers");
      }));
      return {
        el: emptyCard("该科目没有历史考点校准卷", "目前只有通用基础（2024-08 样本）与 IT 服务（2024-03 样本）两套历史考点校准卷；其他科目请使用 5 套固定卷与章节练习。", links),
        title: PAGE_TITLE
      };
    }

    const S = C.subjects[sid];
    const P = S.paper;
    const subj = CCAA.SUBJECT_MAP[sid];
    const sample = S.sample || {};
    const chapters = S.chapters || [];
    const chapterById = {};
    chapters.forEach(function (ch) { chapterById[ch.id] = ch; });
    const statusLabels = C.statusLabels || {};
    const typeLabels = C.itemTypeLabels || {};
    const basisKinds = C.basisKinds || {};
    const algo = C.algorithm || {};
    const items = Array.isArray(S.items) ? S.items : [];
    const typeSections = Array.isArray(sample.typeSections) ? sample.typeSections : [];
    const typeRangeByType = {};
    typeSections.forEach(function (r) { if (r && r.type) typeRangeByType[r.type] = r; });

    function chapterLabel(ch) { return "第 " + ch.no + " 章 · " + ch.title; }

    function typeLabel(t) {
      if (typeLabels[t]) return typeLabels[t];
      return (CCAA.TYPES[t] && (CCAA.TYPES[t].short || CCAA.TYPES[t].label)) || t;
    }
    function typeSectionText(t) {
      const r = typeRangeByType[t];
      return r ? "原卷第 " + r.from + "–" + r.to + " 题分段" : "原卷题号分段";
    }

    /* ───────────── 考试状态与记录（沿用服务层，不直接读写存储） ───────────── */

    const sync = svc.syncExam();
    const active = sync.session;
    const expired = sync.expiredRecord;
    const isCalKind = function (item) { return !!item && svc.paperKindOf(item) === "calibration"; };
    const isThisCal = function (item) { return isCalKind(item) && (item.paperId === P.id || (!item.paperId && item.subject === sid)); };
    const activeSame = isThisCal(active);
    const records = svc.listExams().filter(function (r) { return r.subject === sid && isCalKind(r); });
    let best = null;
    records.forEach(function (r) {
      const g = svc.gradeExam(r);
      if (g.subjective.allAssessed && (best === null || g.total > best)) best = g.total;
    });
    const last = records[0] || null;
    const lastGrade = last ? svc.gradeExam(last) : null;

    const frag = h("div", { class: "page calib-page", dataset: { subject: sid } });

    frag.appendChild(ui.pageHead({
      eyebrow: "历史考点校准卷 · " + subj.short,
      title: (S.short || subj.short) + " 历史考点校准卷",
      desc: "按 " + (S.dateLabel || S.date) + " 历史样本与五套固定卷客观题平均各 50% 校准各章题量，题目全部来自本站原题库。历史样本单独统计，不与历年考情分析的 160 条叠加。",
      actions: [
        ui.linkBtn("#/exam", "返回模拟考试", "btn-ghost", "timer"),
        ui.linkBtn("#/history?subject=" + sid, "考试记录", "btn-ghost", "list")
      ]
    }));

    // 科目标签：通用基础 / IT 服务
    frag.appendChild(h("nav", { class: "card calib-tabs", "aria-label": "切换校准卷科目" }, ids.map(function (id) {
      const cs = C.subjects[id];
      const on = id === sid;
      return h("a", {
        class: "pick-chip calib-tab" + (on ? " is-on" : ""), href: "#/calibration?subject=" + id,
        "aria-current": on ? "page" : undefined, dataset: { subject: id }
      },
        h("span", { class: "dot", style: { background: CCAA.SUBJECT_MAP[id].accent || "#4755df" } }),
        h("span", { class: "calib-tab-name", text: CCAA.SUBJECT_MAP[id].short + " · " + cs.paper.title }),
        h("span", { class: "calib-tab-badge", text: "样本 " + cs.sample.total + " 条 · 新卷 " + cs.paper.totalQuestions + " 题" })
      );
    })));

    /* ───────────── ① 开始考试主卡 ───────────── */

    if (expired) {
      frag.appendChild(h("div", { class: "notice notice-warn" },
        h("span", { class: "notice-icon" }, icon("alert", 20)),
        h("div", { class: "notice-main" },
          h("strong", { text: "上一场考试因超时已自动交卷" }),
          h("span", { text: (CCAA.SUBJECT_MAP[expired.subject] ? CCAA.SUBJECT_MAP[expired.subject].name : "模拟考试") + " · " + svc.paperLabel(expired) + "；主观题请到结果页对照参考要点自评。" })
        ),
        h("a", { class: "btn btn-soft btn-sm", href: "#/exam/result?id=" + encodeURIComponent(expired.id) }, h("span", { text: "查看成绩与自评" }))
      ));
    }
    if (active && !activeSame) {
      frag.appendChild(h("div", { class: "notice notice-live" },
        h("span", { class: "notice-icon" }, icon("timer", 20)),
        h("div", { class: "notice-main" },
          h("strong", { text: "你有一场进行中的考试：" + (CCAA.SUBJECT_MAP[active.subject] ? CCAA.SUBJECT_MAP[active.subject].name : "模拟考试") + " · " + svc.paperLabel(active) }),
          h("span", { text: "同一时间只保留一场进行中的考试，剩余时间不会暂停。请先完成它或等它超时自动交卷，再开始本校准卷。" })
        )
      ));
    }

    const objectiveTypes = P.objectiveTypes || {};
    const essayList = (P.subjective || []).filter(function (t) { return t.type === "essay"; });
    const caseList = (P.subjective || []).filter(function (t) { return t.type === "case"; });
    const otherSubj = (P.subjective || []).filter(function (t) { return t.type !== "essay" && t.type !== "case"; });
    const typeSummary = [
      (objectiveTypes.single || 0) + " 单选",
      (objectiveTypes.multi || 0) + " 多选",
      (objectiveTypes.judge || 0) + " 判断"
    ].concat(
      essayList.length ? [essayList.length + " 问答"] : [],
      caseList.length ? [caseList.length + " 案例"] : [],
      otherSubj.length ? [otherSubj.length + " 综合"] : []
    ).join(" · ");
    const heroFacts = [
      ["新校准卷", P.totalQuestions + " 题 · 满分 " + P.score + " 分"],
      ["题型", typeSummary],
      ["计时与合格", "120 分钟 · 70 分合格"],
      ["历史样本", sample.total + " 条（可用客观 " + sample.usableObjective + " 条）"]
    ];

    let primary;
    let startNote;
    if (activeSame) {
      primary = h("a", { class: "btn btn-primary btn-lg calib-start", id: "cal-continue", href: "#/exam/run" }, icon("play", 20), h("span", { text: "继续历史校准卷 · 进行中" }));
      startNote = "考试已经开始计时，剩余时间不会暂停；点按钮回到答题界面。";
    } else if (active) {
      primary = h("a", { class: "btn btn-primary btn-lg calib-start", id: "cal-continue-other", href: "#/exam/run" }, icon("play", 20), h("span", { text: "继续进行中的考试（" + svc.paperLabel(active) + "）" }));
      startNote = "同一时间只保留一场进行中的考试；完成当前考试后即可开始本校准卷。";
    } else {
      primary = h("button", {
        type: "button", class: "btn btn-primary btn-lg calib-start", id: "cal-start",
        onclick: function () {
          const r = svc.startExam(sid, undefined, "cal");
          if (r && r.ok) CCAA.app.go("/exam/run");
          else ui.toast((r && r.error) || "暂时无法开始历史校准卷", "error");
        }
      }, icon("play", 20), h("span", { text: "开始历史校准卷 · 开始计时" }));
      startNote = "开始后锁定 " + P.totalQuestions + " 题并计时 120 分钟；续考、交卷、自评与固定卷规则一致。";
    }

    const heroStats = h("div", { class: "calib-hero-stats" },
      h("div", { class: "calib-hstat" }, h("span", { text: "已考" }), h("strong", { text: records.length + " 次" })),
      h("div", { class: "calib-hstat" }, h("span", { text: "历史最好" }), h("strong", { text: best !== null ? best + " 分" : "—" })),
      h("div", { class: "calib-hstat" }, h("span", { text: "最近" }), h("strong", { text: lastGrade ? (lastGrade.subjective.allAssessed ? lastGrade.total + " 分" : "客观 " + lastGrade.objective.total + " 分") : "—" }))
    );
    const recentBox = h("div", { class: "calib-recent" });
    records.slice(0, 3).forEach(function (r) {
      const g = svc.gradeExam(r);
      recentBox.appendChild(h("a", { class: "calib-recent-row", href: "#/exam/result?id=" + encodeURIComponent(r.id) },
        h("span", { class: "calib-recent-date", text: E.formatDateTime(r.submittedAt) }),
        h("strong", { class: "calib-recent-score", text: g.subjective.allAssessed ? g.total + " 分" : "客观 " + g.objective.total + " 分 · 待自评" }),
        ui.passPill(g.pass)
      ));
    });

    frag.appendChild(h("section", { class: "card calib-hero", id: "calib-hero", dataset: { subject: sid, paper: P.id }, "aria-label": "开始历史校准卷" },
      h("div", { class: "calib-hero-main" },
        h("p", { class: "eyebrow calib-hero-eyebrow" }, icon("layers", 14), h("span", { text: "模拟考试 · 不计入 25 套固定卷" })),
        h("h2", { class: "calib-hero-title", text: P.title }),
        h("p", { class: "calib-hero-desc", text: "题目全部复用本站原题库的题号，不改题干、答案或解析，可能与固定卷重合；历史样本单独统计，不与历年考情分析叠加。" }),
        h("div", { class: "calib-facts" }, heroFacts.map(function (f) {
          return h("div", { class: "calib-fact" }, h("span", { text: f[0] }), h("strong", { text: f[1] }));
        })),
        h("div", { class: "calib-hero-cta" },
          primary,
          h("a", { class: "btn btn-ghost", href: "#/practice?subject=" + sid }, icon("target", 17), h("span", { text: "先去章节练习" })),
          h("button", { type: "button", class: "btn btn-ghost calib-jump", dataset: { target: "calib-items" }, onclick: function () {
            const box = document.getElementById("calib-items");
            if (box && box.scrollIntoView) box.scrollIntoView({ behavior: "smooth", block: "start" });
          } }, icon("search", 17), h("span", { text: "先看逐题考点" }))
        ),
        h("p", { class: "calib-start-note", text: startNote })
      ),
      h("aside", { class: "calib-hero-side" },
        h("h3", { class: "calib-side-title", text: "我的校准卷记录（仅本机）" }),
        heroStats,
        records.length ? recentBox : h("p", { class: "calib-side-empty", text: "还没有考过这套校准卷。开始考试后，成绩、主观题自评与逐题复盘都会保存在这台设备上。" }),
        records.length ? h("a", { class: "calib-side-link", href: "#/history?subject=" + sid }, icon("list", 14), h("span", { text: "查看本科全部考试记录" })) : null
      )
    ));

    /* ───────────── ② 历史样本：来源与旧版差异 ───────────── */

    const counts = sample.counts || {};
    const sampleCells = [
      { k: sample.total + " 条", l: "历史样本条目", d: "逐题人工归类，不复制原题", cls: "is-primary" },
      { k: sample.usableObjective + " 条", l: "可用客观题", d: "只以这部分计算样本章节比例", cls: "is-mint" }
    ];
    ["no-options", "missing", "essay"].forEach(function (st) {
      if (!counts[st]) return;
      sampleCells.push({
        k: counts[st] + " 条", l: statusLabels[st] || st,
        d: st === "no-options" ? "仅展示，不进样本比例" : (st === "missing" ? "不计入样本，不参与权重" : "独立展示，不进客观权重"),
        cls: "is-" + st
      });
    });

    const sourceList = h("ul", { class: "calib-sources" }, (sample.sources || []).map(function (src) {
      return h("li", { class: "calib-source", dataset: { role: src.role || "" } },
        h("span", { class: "calib-source-role", text: src.role || "来源" }),
        h("a", { class: "calib-source-link", href: src.url, target: "_blank", rel: "noopener noreferrer", title: "打开第三方公开页面（新窗口，未核实为官方原卷）" },
          h("span", { text: src.label }), icon("arrow-right", 13)),
        src.note ? h("p", { class: "calib-source-note", text: src.note }) : null
      );
    }));

    const diffList = h("ul", { class: "calib-diff-list" }, (sample.differences || []).map(function (d) {
      return h("li", { text: d });
    }));

    frag.appendChild(h("section", { class: "card card-pad calib-section", id: "calib-sample", "aria-label": "历史样本：来源与旧版差异" },
      h("div", { class: "section-head" },
        h("div", {},
          h("p", { class: "eyebrow", text: "历史样本 · " + (S.dateLabel || "") }),
          h("h2", { class: "section-title", text: "实际样本、来源链接与旧版差异" })
        ),
        h("span", { class: "pill pill-soft", text: sample.label || "" })
      ),
      h("div", { class: "calib-stats" }, sampleCells.map(function (c) {
        return h("div", { class: "calib-stat " + c.cls }, h("strong", { class: "calib-stat-val", text: c.k }), h("span", { class: "calib-stat-lab", text: c.l }), h("em", { class: "calib-stat-note", text: c.d }));
      })),
      h("div", { class: "calib-two-col" },
        h("div", { class: "calib-col calib-col-src" },
          h("h3", { class: "calib-subtitle" }, icon("doc", 15), h("span", { text: "来源链接（第三方公开页面）" })),
          sourceList,
          h("p", { class: "calib-inline-note" }, icon("alert", 14),
            h("span", { text: "来源为第三方公开转载或专栏页，未核实是否为正式考试原卷；本站只引用其题序做人工归类，不保存、不复制题面、选项或答案。现行大纲以协会发布为准：" }),
            h("a", { class: "calib-outline-link", href: C.outlineUrl || "https://www.ccaa.org.cn/#/ksdg", target: "_blank", rel: "noopener noreferrer", title: "打开中国认证认可协会考试大纲页面（新窗口）" }, icon("arrow-right", 12), h("span", { text: "中国认证认可协会 · 考试大纲" }))
          )
        ),
        h("div", { class: "calib-col calib-col-diff" },
          h("h3", { class: "calib-subtitle" }, icon("alert", 15), h("span", { text: "旧版差异与使用提醒" })),
          diffList
        )
      )
    ));

    /* ───────────── ③ 逐题考点（可筛选 / 可折叠） ───────────── */

    const itemEls = [];
    const itemState = { chapter: "all", status: "all" };
    const chapterCounts = {};
    const statusCounts = {};
    items.forEach(function (it) {
      if (it.chapterId) chapterCounts[it.chapterId] = (chapterCounts[it.chapterId] || 0) + 1;
      statusCounts[it.status] = (statusCounts[it.status] || 0) + 1;
    });

    const countEl = h("span", { class: "pill pill-soft", id: "calib-items-count", text: "显示 " + items.length + " / " + items.length + " 条" });
    const filterNote = h("span", { class: "calib-filter-note", id: "calib-filter-note", text: "" });
    const chapterButtons = [];
    const statusButtons = [];
    const itemList = h("div", { class: "calib-items", id: "calib-item-list" });

    function itemNote(it) {
      if (it.status === "usable") return "计为可用客观题，按" + typeSectionText(it.type) + "的" + typeLabel(it.type) + "题型计入历史样本章节比例；不复制原题面或答案。";
      if (it.status === "no-options") return "原页该题缺选项（" + typeSectionText(it.type) + "为" + typeLabel(it.type) + "）：只保留题序、题型、章节、主题与依据，仅展示；不参与样本章节比例、组卷或任何权重。";
      if (it.status === "missing") return "原页该题整题缺失（按" + typeSectionText(it.type) + "标注为" + typeLabel(it.type) + "）：无法归类，不计入样本，也不参与任何权重。";
      if (it.status === "essay") return "原页此题为问答（" + typeSectionText(it.type) + "）：独立展示其主题与依据，不计入客观题样本比例与组卷权重。";
      return "";
    }

    function buildItem(it) {
      const ch = it.chapterId ? chapterById[it.chapterId] : null;
      const stText = statusLabels[it.status] || it.status;
      const tpText = typeLabel(it.type);
      const kindText = it.basis ? (basisKinds[it.basis.kind] || it.basis.kind) : "";
      const kv = h("dl", { class: "calib-kv" });
      function row(dt, dd) { kv.appendChild(h("div", { class: "calib-kv-row" }, h("dt", { text: dt }), h("dd", {}, dd))); }
      row("题序", "第 " + it.seq + " 题（原页题号）");
      row("题型", tpText + "（" + typeSectionText(it.type) + "）");
      row("章节", ch ? chapterLabel(ch) + "（" + ch.id + "）" : "—");
      row("主题", it.theme || "—");
      row("依据", it.basis ? h("span", { class: "calib-basis" },
        h("span", { class: "calib-basis-kind is-" + it.basis.kind, text: kindText }),
        h("span", { class: "calib-basis-text", text: it.basis.text })
      ) : "—");
      row("相关讲义", ch ? h("a", { class: "calib-learn", href: L.learnHref(sid, ch.id) }, icon("book", 14), h("span", { text: chapterLabel(ch) + " · 回读讲义" })) : "—");
      row("本站练习", ch ? h("a", { class: "calib-practice", href: L.practiceHref({ subject: sid, chapters: [ch.id], count: 5, order: "smart" }) }, icon("target", 14), h("span", { text: "相关章节原创练习 · 5 题" })) : "—");
      return h("details", { class: "calib-item is-" + it.status, dataset: { seq: String(it.seq), status: it.status, chapter: it.chapterId || "none", type: it.type } },
        h("summary", { class: "calib-item-summary" },
          h("span", { class: "calib-seq", text: pad2(it.seq) }),
          h("span", { class: "calib-type type-" + it.type, text: tpText }),
          h("span", { class: "calib-item-main" },
            h("strong", { class: "calib-theme", text: it.theme || "整题缺失" }),
            h("span", { class: "calib-item-sub", text: ch ? chapterLabel(ch) : "未归类 · 原页无此题（题型按所在分段）" })
          ),
          h("span", { class: "calib-status is-" + it.status, text: stText }),
          icon("chevron-down", 15, "calib-item-chev")
        ),
        h("div", { class: "calib-item-body" },
          kv,
          h("p", { class: "calib-item-note" }, icon("bulb", 14), h("span", { text: itemNote(it) }))
        )
      );
    }

    items.forEach(function (it) {
      const el = buildItem(it);
      itemEls.push({ el: el, item: it });
      itemList.appendChild(el);
    });

    function applyItemFilter() {
      let shown = 0;
      itemEls.forEach(function (en) {
        const it = en.item;
        const okCh = itemState.chapter === "all" || it.chapterId === itemState.chapter;
        const okSt = itemState.status === "all" || it.status === itemState.status;
        const on = okCh && okSt;
        en.el.hidden = !on;
        if (on) shown += 1;
      });
      chapterButtons.forEach(function (b) {
        const on = b.value === itemState.chapter;
        b.el.classList.toggle("is-on", on);
        b.el.setAttribute("aria-pressed", on ? "true" : "false");
      });
      statusButtons.forEach(function (b) {
        const on = b.value === itemState.status;
        b.el.classList.toggle("is-on", on);
        b.el.setAttribute("aria-pressed", on ? "true" : "false");
      });
      countEl.textContent = "显示 " + shown + " / " + items.length + " 条";
      filterNote.textContent = itemState.chapter === "all" && itemState.status === "all"
        ? "当前显示全部条目：可用客观题参与样本比例，缺选项 / 缺失 / 问答仅展示。"
        : "筛选中：章节「" + (itemState.chapter === "all" ? "全部" : "第 " + chapterById[itemState.chapter].no + " 章") + "」· 状态「" + (itemState.status === "all" ? "全部" : (statusLabels[itemState.status] || itemState.status)) + "」";
    }

    const chRow = h("div", { class: "calib-filter-row" },
      h("span", { class: "calib-filter-label", text: "章节" }),
      h("div", { class: "chip-row calib-filter-chips", role: "group", "aria-label": "按章节筛选逐题考点" })
    );
    const allChBtn = h("button", { type: "button", class: "pick-chip calib-filter is-on", "aria-pressed": "true", dataset: { chapter: "all" }, onclick: function () { itemState.chapter = "all"; applyItemFilter(); } }, "全部 " + items.length);
    chapterButtons.push({ el: allChBtn, value: "all" });
    chRow.lastChild.appendChild(allChBtn);
    chapters.forEach(function (ch) {
      const btn = h("button", {
        type: "button", class: "pick-chip calib-filter", "aria-pressed": "false", dataset: { chapter: ch.id }, title: chapterLabel(ch),
        onclick: function () { itemState.chapter = ch.id; applyItemFilter(); }
      }, "第 " + ch.no + " 章 · " + (chapterCounts[ch.id] || 0));
      chapterButtons.push({ el: btn, value: ch.id });
      chRow.lastChild.appendChild(btn);
    });

    const statusKeys = ["usable", "no-options", "essay", "missing"].filter(function (k) { return statusCounts[k]; });
    let stRow = null;
    if (statusKeys.length > 1) {
      stRow = h("div", { class: "calib-filter-row" },
        h("span", { class: "calib-filter-label", text: "状态" }),
        h("div", { class: "chip-row calib-filter-chips", role: "group", "aria-label": "按状态筛选逐题考点" })
      );
      const allStBtn = h("button", { type: "button", class: "pick-chip calib-sfilter is-on", "aria-pressed": "true", dataset: { status: "all" }, onclick: function () { itemState.status = "all"; applyItemFilter(); } }, "全部状态 " + items.length);
      statusButtons.push({ el: allStBtn, value: "all" });
      stRow.lastChild.appendChild(allStBtn);
      statusKeys.forEach(function (k) {
        const btn = h("button", {
          type: "button", class: "pick-chip calib-sfilter", "aria-pressed": "false", dataset: { status: k },
          onclick: function () { itemState.status = k; applyItemFilter(); }
        }, (statusLabels[k] || k) + " " + statusCounts[k]);
        statusButtons.push({ el: btn, value: k });
        stRow.lastChild.appendChild(btn);
      });
    }

    const toggleAllBtn = h("button", {
      type: "button", class: "btn btn-ghost btn-sm calib-toggle-all", id: "calib-toggle-all", "aria-pressed": "false",
      onclick: function () {
        const open = toggleAllBtn.getAttribute("aria-pressed") !== "true";
        toggleAllBtn.setAttribute("aria-pressed", open ? "true" : "false");
        itemEls.forEach(function (en) { en.el.open = open; });
        toggleAllBtn.textContent = open ? "收起全部归类" : "展开全部归类";
      }
    }, "展开全部归类");

    frag.appendChild(h("section", { class: "card card-pad calib-section", id: "calib-items", "aria-label": "逐题考点" },
      h("div", { class: "section-head" },
        h("div", {},
          h("p", { class: "eyebrow", text: "逐题考点 · 人工归类" }),
          h("h2", { class: "section-title", text: "题序 → 章节 / 主题 / 依据（可筛选、可折叠）" })
        ),
        countEl
      ),
      h("p", { class: "calib-sec-desc", text: "每条只记录「题序、题型、章节、主题、依据」，不含任何历史题面、选项或答案。点开任一条目可看依据（区分标准条款 / 标准名 / 大纲 / 法规），并直达对应讲义与本站相关章节原创练习。" }),
      h("div", { class: "calib-filters" }, chRow, stRow),
      h("div", { class: "calib-items-bar" },
        filterNote,
        h("div", { class: "calib-items-tools" },
          h("span", { class: "calib-legend" },
            h("span", { class: "calib-basis-kind is-clause", text: basisKinds.clause || "标准条款" }),
            h("span", { class: "calib-basis-kind is-standard", text: basisKinds.standard || "标准" }),
            h("span", { class: "calib-basis-kind is-outline", text: basisKinds.outline || "大纲" }),
            h("span", { class: "calib-basis-kind is-law", text: basisKinds.law || "法规" })
          ),
          toggleAllBtn
        )
      ),
      itemList
    ));

    /* ───────────── ④ 各章客观题数量对照 ───────────── */

    const cmp = S.compare || { rows: [], totals: {} };
    const cmpRows = cmp.rows || [];
    const cmpTotals = cmp.totals || {};
    const maxNew = Math.max.apply(null, cmpRows.map(function (r) { return Number(r.newPaper) || 0; }).concat([1]));

    const cmpTable = h("table", { class: "calib-compare-table" },
      h("thead", {}, h("tr", {},
        h("th", { scope: "col", text: "章节" }),
        h("th", { scope: "col", class: "num", text: "原卷 1" }),
        h("th", { scope: "col", class: "num", text: "五套固定卷平均" }),
        h("th", { scope: "col", class: "num", text: "历史样本可用客观题" }),
        h("th", { scope: "col", class: "num", text: "新校准卷" })
      )),
      h("tbody", {}, cmpRows.map(function (r) {
        return h("tr", { dataset: { chapter: r.id } },
          h("th", { scope: "row" }, h("span", { class: "calib-cmp-no", text: String(r.no) }), h("span", { class: "calib-cmp-title", text: r.title })),
          h("td", { class: "num", text: String(r.paper1) }),
          h("td", { class: "num", text: fmtAvg(r.fixedAvg) }),
          h("td", { class: "num", text: String(r.sample) }),
          h("td", { class: "num calib-cmp-new" },
            h("strong", { text: String(r.newPaper) }),
            h("span", { class: "calib-cmp-bar", "aria-hidden": "true" }, h("i", { style: { width: Math.max(6, Math.round((Number(r.newPaper) / maxNew) * 100)) + "%" } }))
          )
        );
      })),
      h("tfoot", {}, h("tr", {},
        h("th", { scope: "row", text: "合计（客观题）" }),
        h("td", { class: "num", text: String(cmpTotals.paper1) }),
        h("td", { class: "num", text: fmtAvg(cmpTotals.fixedAvg) }),
        h("td", { class: "num", text: String(cmpTotals.sample) }),
        h("td", { class: "num calib-cmp-new" }, h("strong", { text: String(cmpTotals.newPaper) }))
      ))
    );

    frag.appendChild(h("section", { class: "card card-pad calib-section", id: "calib-compare", "aria-label": "各章客观题数量对照" },
      h("div", { class: "section-head" },
        h("div", {},
          h("p", { class: "eyebrow", text: "数量对照 · 只描述分布" }),
          h("h2", { class: "section-title", text: "各章客观题数量：原卷 1 / 五套固定卷平均 / 历史样本 / 新校准卷" })
        ),
        h("span", { class: "pill pill-soft", text: "单位：题" })
      ),
      h("div", { class: "table-wrap" }, cmpTable),
      h("p", { class: "calib-inline-note" }, icon("alert", 14),
        h("span", { text: "口径：" + (algo.table || "") + " 历史样本按可用客观题计（缺选项、整题缺失与问答不计入）；本表只描述题目数量分布，不代表难度、考点权重或官方命题比例，也不与历年考情分析的 160 条统计合并。" })
      )
    ));

    /* ───────────── ⑤ 新卷结构 + 校准算法说明 ───────────── */

    const typeRows = Array.isArray(P.typeBreakdown) ? P.typeBreakdown : [];
    const paperCount = Number(P.totalQuestions) || ((P.questions && P.questions.length) || 0);
    let totalScore = 0;
    const bpTable = h("table", { class: "bp-table calib-bp-table" },
      h("thead", {}, h("tr", {}, h("th", { text: "题型" }), h("th", { text: "题数" }), h("th", { text: "单题分值" }), h("th", { text: "小计" }))),
      h("tbody", {}, typeRows.map(function (b) {
        const unit = b.count ? b.score / b.count : 0;
        totalScore += b.score;
        return h("tr", {},
          h("td", { text: (CCAA.TYPES[b.type] && CCAA.TYPES[b.type].label) || b.type }),
          h("td", { text: b.count + " 题" }),
          h("td", { text: (Number.isInteger(unit) ? unit : fmtAvg(unit)) + " 分" }),
          h("td", { text: b.score + " 分" })
        );
      })),
      h("tfoot", {}, h("tr", {}, h("td", { text: "合计" }), h("td", { text: paperCount + " 题" }), h("td", { text: "—" }), h("td", { text: totalScore + " 分" })))
    );

    const subjList = h("ul", { class: "calib-subj-list" }, (P.subjective || []).map(function (t) {
      return h("li", { class: "calib-subj-item", dataset: { qid: t.qid, type: t.type } },
        h("div", { class: "calib-subj-head" },
          h("strong", { class: "calib-subj-id", text: t.qid }),
          h("span", { class: "calib-type type-" + t.type, text: typeLabel(t.type) }),
          h("span", { class: "calib-subj-meta", text: "第 " + t.chapterNo + " 章 · " + t.score + " 分" })
        ),
        h("p", { class: "calib-subj-reason", text: t.reason })
      );
    }));

    const cov = P.coverage || { withFixedPapers: {} };
    const overlapKeys = Object.keys(cov.withFixedPapers || {});
    const overlapText = overlapKeys.map(function (k) { return "固定卷 " + k.replace(/^p/, "") + " " + cov.withFixedPapers[k] + " 题"; }).join(" · ");

    const algoRows = [
      ["50 / 50 混合口径", algo.summary],
      ["性质：本站教学选择", algo.nature],
      ["题型数量（现行大纲）", algo.typeRule],
      ["按章选题与答案分布", algo.selectionRule],
      ["主观题选取", algo.subjectiveRule],
      ["复用原题库", algo.reuseRule],
      ["可复现与校验", algo.reproducibility],
      ["对照表口径", algo.table]
    ].filter(function (x) { return x[1]; });

    const mixRows = P.mix || [];
    const mixTable = h("table", { class: "calib-mix-table" },
      h("thead", {}, h("tr", {},
        ["章节", "样本可用", "样本比例", "固定卷平均", "固定卷比例", "混合原值", "向下取整 + 余数", "新卷取整"].map(function (t, i) {
          return h("th", { scope: "col", class: i === 0 ? "" : "num", text: t });
        })
      )),
      h("tbody", {}, mixRows.map(function (m) {
        const raw = Number(m.mixRaw);
        const fl = Math.floor(raw);
        const rem = isFinite(raw) ? (raw - fl) : 0;
        return h("tr", { dataset: { chapter: m.id } },
          h("td", { text: "第 " + m.no + " 章" }),
          h("td", { class: "num", text: String(m.sample) }),
          h("td", { class: "num", text: pct(m.sample, cmpTotals.sample) }),
          h("td", { class: "num", text: fmtAvg(m.fixedAvg) }),
          h("td", { class: "num", text: pct(m.fixedAvg, cmpTotals.fixedAvg) }),
          h("td", { class: "num", text: fmtRaw(raw) }),
          h("td", { class: "num", text: fl + " + " + (isFinite(rem) ? rem.toFixed(4) : "0") }),
          h("td", { class: "num calib-mix-final" }, h("strong", { text: String(m.newPaper) }))
        );
      })),
      h("tfoot", {}, h("tr", {},
        h("td", { text: "合计" }),
        h("td", { class: "num", text: String(cmpTotals.sample) }),
        h("td", { class: "num", text: "100.0%" }),
        h("td", { class: "num", text: fmtAvg(cmpTotals.fixedAvg) }),
        h("td", { class: "num", text: "100.0%" }),
        h("td", { class: "num", text: fmtRaw(mixRows.reduce(function (a, m) { return a + Number(m.mixRaw || 0); }, 0)) }),
        h("td", { class: "num", text: "—" }),
        h("td", { class: "num calib-mix-final" }, h("strong", { text: String(cmpTotals.newPaper) }))
      ))
    );

    frag.appendChild(h("section", { class: "calib-section calib-two-col calib-paper-grid", id: "calib-paper", "aria-label": "新校准卷结构与校准算法" },
      h("div", { class: "card card-pad calib-struct" },
        h("p", { class: "eyebrow", text: "新卷结构 · 复用原题库" }),
        h("h2", { class: "section-title", text: "新校准卷题型与分值" }),
        h("div", { class: "table-wrap" }, bpTable),
        h("div", { class: "calib-paper-meta" },
          h("span", { class: "chip", text: "新校准卷 · " + paperCount + " 题" }),
          h("span", { class: "chip", text: "卷内不重复" }),
          h("span", { class: "chip", text: "固定种子可复现" })
        ),
        h("h3", { class: "calib-subtitle" }, icon("check-circle", 15), h("span", { text: "主观题选取（按现行大纲单独选取）" })),
        subjList,
        h("p", { class: "calib-inline-note" }, icon("layers", 14),
          h("span", { text: "新卷 " + paperCount + " 题全部复用本站原题库原题号，不改题干、选项、答案、解析或分值" + (cov.bankTotal ? "（题库共 " + cov.bankTotal + " 题）" : "") + "。与固定卷 1–5 的重合题数：" + (overlapText || "—") + "；属于预期复用，可能与固定卷或练习中的题目重合。" })
        )
      ),
      h("div", { class: "card card-pad calib-algo", id: "calib-algo" },
        h("p", { class: "eyebrow", text: "校准算法 · 生成说明" }),
        h("h2", { class: "section-title", text: "怎么得到这张新卷" }),
        h("dl", { class: "calib-algo-list" }, algoRows.map(function (row, i) {
          return h("div", { class: "calib-algo-row" },
            h("dt", {}, h("span", { class: "calib-algo-no", text: pad2(i + 1) }), h("span", { text: row[0] })),
            h("dd", { text: row[1] })
          );
        })),
        h("p", { class: "calib-cmd-row" }, icon("doc", 14), h("code", { class: "calib-cmd", text: "node tools/build-calibration.mjs --check" }), h("span", { text: "离线复核 data/calibration.js 与生成器是否一致" })),
        h("details", { class: "calib-mix-detail", id: "calib-mix-detail" },
          h("summary", { class: "calib-mix-summary", text: "各章混合计算明细（样本比例 × 50% + 固定卷平均比例 × 50%，最大余数取整）" }),
          h("div", { class: "table-wrap" }, mixTable),
          h("p", { class: "calib-mix-note", text: "计算：混合原值 = 新卷客观题数（" + P.objectiveCount + " 题）×（该章样本可用数 ÷ 样本可用总数 × 50% + 该章五套固定卷客观题平均数 ÷ 五套合计 × 50%）。先向下取整，再按余数从大到小补足至新卷客观题总数；余数相同按章节顺序。" })
        )
      )
    ));

    /* ───────────── ⑥ 口径与声明 ───────────── */

    frag.appendChild(h("section", { class: "card card-pad calib-notices", id: "calib-notices", "aria-label": "口径与声明" },
      h("h2", { class: "section-title" }, icon("bulb", 17), h("span", { text: "口径与声明" })),
      h("ul", { class: "calib-notice-list" }, (C.notices || []).map(function (n) { return h("li", { text: n }); }))
    ));
    frag.appendChild(h("p", { class: "weak-footnote calib-footnote" }, icon("bulb", 15),
      h("span", { text: "数据更新 " + (C.updated || "") + " · 本页历史样本单独统计：通用 " + (C.subjects.general ? C.subjects.general.sample.total : 0) + " 条与 IT 服务 " + (C.subjects.itsms ? C.subjects.itsms.sample.total : 0) + " 条分别单独使用，不并入历年考情分析的 160 条统计，也不与之相加。" })
    ));

    applyItemFilter();
    return { el: frag, title: subj.short + " · 历史考点校准卷" };
  };
})();
