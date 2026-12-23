/*
 * 研习室 · 历年考情分析（#/trends）
 * 数据全部来自 data/trends.js：只保存人工归类的考点主题与预览序号，不包含第三方题干、选项、答案或 HTML。
 * 本页只做三件事：
 *   1) 按科目 / 年份筛选，统计公开预览样本里重复出现的考点、覆盖资料页数与样本条目数，并附来源页链接与题序；
 *   2) 按协会现行大纲 2.4 条展示本科题型、题量与分值，并把重复考点接回本站讲义与相关章节原创练习（mode=ids），并给出大纲编号、实施日与旧题注意事项；
 *   3) 提供每科 2 道本站原创变式随堂卡（可交互作答、含解析），不改题库、固定卷与存储。
 * 口径：第三方预览页自称的「真题」未经核实，样本是每个资料页前 10 题的片段；统计不等于官方考频，不用于预测，不做押题。
 * 所有动态文本仅通过 textContent 写入，无 HTML 注入；随堂卡作答状态只在本页内存中，不写 store。
 */
(function () {
  "use strict";
  const CCAA = (globalThis.CCAA = globalThis.CCAA || {});
  const ui = CCAA.ui;
  const h = ui.h;
  const icon = ui.icon;
  const L = CCAA.links;
  CCAA.views = CCAA.views || {};

  const SUBJECT_IDS = ["general", "itsms", "qms", "mgmt", "isms"];
  const LETTERS = ["A", "B", "C", "D", "E", "F"];
  let state = { subject: "general", year: "all" };
  const picked = {}; // 随堂卡作答状态（仅本页内存）：variantId -> { sel: {idx:true}, submitted, correct }

  function trendsData() {
    return CCAA.TRENDS || null;
  }

  function examUrl(pid) {
    const T = trendsData();
    return ((T && T.examUrlBase) || "https://www.ccaaiso.cn/exam/") + pid + ".html";
  }

  function yearOf(date) { return String(date || "").slice(0, 4); }

  function dateText(date) {
    const p = String(date || "").split("-");
    return p.length === 2 ? p[0] + " 年 " + p[1] + " 月" : String(date || "");
  }

  function subjectMeta(sid) {
    return (CCAA.SUBJECT_MAP || {})[sid] || { id: sid, short: sid, name: sid, chapters: [] };
  }

  function chapterTitle(sid, cid) {
    const chs = subjectMeta(sid).chapters || [];
    const c = chs.filter(function (x) { return x.id === cid; })[0];
    return c ? c.title : cid;
  }

  function yearsOf(subject) {
    const seen = {};
    subject.pages.forEach(function (p) { seen[yearOf(p.date)] = true; });
    return Object.keys(seen).sort(function (a, b) { return a < b ? 1 : a > b ? -1 : 0; });
  }

  /** 当前筛选下的聚合：样本条目、覆盖页、全部主题行、重复主题行 */
  function compute(subject, year) {
    const pages = subject.pages.filter(function (p) { return year === "all" || yearOf(p.date) === year; });
    const byTheme = {};
    let samples = 0;
    pages.forEach(function (p) {
      p.seq.forEach(function (ti, si) {
        samples += 1;
        const t = subject.themes[ti];
        if (!t) return;
        const row = byTheme[ti] || (byTheme[ti] = { idx: ti, theme: t, count: 0, pages: [] });
        let pg = row.pages.filter(function (x) { return x.id === p.id; })[0];
        if (!pg) { pg = { id: p.id, date: p.date, seqs: [] }; row.pages.push(pg); }
        pg.seqs.push(si + 1);
        row.count += 1;
      });
    });
    const rows = Object.keys(byTheme).map(function (k) { return byTheme[k]; }).sort(function (a, b) {
      if (b.count !== a.count) return b.count - a.count;
      if (b.pages.length !== a.pages.length) return b.pages.length - a.pages.length;
      return a.idx - b.idx;
    });
    const repeated = rows.filter(function (r) { return r.count >= 2; });
    const multiPage = rows.filter(function (r) { return r.pages.length >= 2; });
    return {
      pages: pages, rows: rows, repeated: repeated, multiPage: multiPage,
      samples: samples, pageCount: pages.length, themeCount: rows.length
    };
  }

  function trendHref(sid, year) {
    return "#/trends?subject=" + encodeURIComponent(sid) + (year && year !== "all" ? "&year=" + encodeURIComponent(year) : "");
  }

  function metric(label, value, sub) {
    return h("div", { class: "trend-metric" },
      h("span", { class: "wm-label", text: label }),
      h("strong", { class: "wm-val", text: value }),
      sub ? h("span", { class: "wm-sub", text: sub }) : null
    );
  }

  function variantFor(subject, themeId) {
    return (subject.variants || []).filter(function (v) { return v.theme === themeId; })[0] || null;
  }

  /* ───────────── 重复考点卡 ───────────── */

  function themeCard(sid, row, subject, repeatedIdx) {
    const t = row.theme;
    const learnHref = L.learnHref(sid, t.chapter);
    const practiceHref = L.practiceHref({ mode: "ids", subject: sid, ids: t.qs });
    const hasVariant = !!variantFor(subject, t.id);
    const sources = [];
    row.pages.forEach(function (pg) {
      pg.seqs.forEach(function (seq) {
        sources.push(h("a", {
          class: "trend-src",
          href: examUrl(pg.id),
          target: "_blank",
          rel: "noopener noreferrer",
          title: dateText(pg.date) + "（资料编号 " + pg.id + "）第 " + seq + " 题 · 第三方公开预览页，自行核对",
          dataset: { page: pg.id, seq: String(seq) }
        }, icon("arrow-right", 12), h("span", { text: dateText(pg.date) + " · 第 " + seq + " 题" })));
      });
    });
    return h("article", {
      class: "card trend-theme" + (hasVariant ? " has-variant" : ""),
      dataset: { theme: t.id, chapter: t.chapter, count: String(row.count), pages: String(row.pages.length) },
      "aria-labelledby": "trend-theme-" + t.id
    },
      h("header", { class: "trend-theme-head" },
        h("h3", { class: "trend-theme-name", id: "trend-theme-" + t.id, text: t.name }),
        h("span", { class: "trend-count", text: "出现 " + row.count + " 次 · 覆盖 " + row.pages.length + " 页" })
      ),
      h("p", { class: "trend-theme-meta" },
        h("span", { class: "trend-meta-item" }, icon("map", 13), h("span", { text: "讲义 " + t.chapter + " · " + chapterTitle(sid, t.chapter) })),
        hasVariant ? h("span", { class: "trend-var-flag", text: "含原创变式" }) : null
      ),
      h("div", { class: "trend-sources", "aria-label": "来源年月与预览题序" }, sources),
      h("div", { class: "trend-actions" },
        h("a", { class: "btn btn-primary btn-sm trend-practice", href: practiceHref, title: "从本站题库抽取该考点所在章节的相关原创题，不保证与第三方原题同一考点" }, icon("target", 15), h("span", { text: "相关章节原创练习 · " + t.qs.length + " 题" })),
        h("a", { class: "btn btn-soft btn-sm trend-learn", href: learnHref }, icon("book", 15), h("span", { text: "回读对应讲义" }))
      )
    );
  }

  /* ───────────── 原创变式随堂卡（仅本页内存状态） ───────────── */

  function variantCard(sid, v, subject) {
    let st = picked[v.id];
    if (!st) { st = picked[v.id] = { sel: {}, submitted: false, correct: false }; }
    const multi = v.type === "multi";
    const answer = v.answer.slice().sort(function (a, b) { return a - b; });
    let el = null;

    function selected() {
      return Object.keys(st.sel).filter(function (k) { return st.sel[k]; }).map(Number).sort(function (a, b) { return a - b; });
    }
    function same(a, b) {
      return a.length === b.length && a.every(function (x, i) { return x === b[i]; });
    }
    function pick(i) {
      if (st.submitted) return;
      if (multi) {
        if (st.sel[i]) delete st.sel[i]; else st.sel[i] = true;
      } else {
        const had = !!st.sel[i];
        st.sel = {};
        if (!had) st.sel[i] = true;
      }
      refresh();
    }
    function submit() {
      if (st.submitted || !selected().length) return;
      st.submitted = true;
      st.correct = same(selected(), answer);
      refresh();
    }
    function redo() {
      st.sel = {};
      st.submitted = false;
      st.correct = false;
      refresh();
    }

    function build() {
      const cur = selected();
      const card = h("article", {
        class: "card trend-variant" + (st.submitted ? (st.correct ? " is-correct" : " is-wrong") : ""),
        id: "variant-" + v.id,
        dataset: { variant: v.id, theme: v.theme, chapter: v.chapter, type: v.type, state: st.submitted ? (st.correct ? "correct" : "wrong") : "open" },
        "aria-labelledby": "variant-stem-" + v.id
      });

      card.appendChild(h("header", { class: "trend-variant-head" },
        h("span", { class: "trend-own-tag" }, icon("bulb", 13), h("span", { text: "原创变式" })),
        h("span", { class: "trend-variant-kind", text: multi ? "多项选择 · 本站原创" : "单项选择 · 本站原创" }),
        h("span", { class: "trend-variant-theme", text: "对应考点：" + subject.themes.filter(function (t) { return t.id === v.theme; }).map(function (t) { return t.name; })[0] + " · 讲义 " + v.chapter })
      ));

      card.appendChild(h("h3", { class: "trend-variant-stem", id: "variant-stem-" + v.id, text: v.stem }));

      const opts = h("div", { class: "trend-variant-opts", role: "group", "aria-label": "选项" });
      v.options.forEach(function (text, i) {
        const on = !!st.sel[i];
        let cls = "trend-opt";
        if (on) cls += " is-picked";
        if (st.submitted && answer.indexOf(i) !== -1) cls += " is-correct";
        if (st.submitted && on && answer.indexOf(i) === -1) cls += " is-wrong";
        opts.appendChild(h("button", {
          type: "button",
          class: cls,
          dataset: { idx: String(i) },
          "aria-pressed": on ? "true" : "false",
          disabled: st.submitted,
          on: { click: (function (idx) { return function () { pick(idx); }; })(i) }
        },
          h("span", { class: "trend-opt-key", text: LETTERS[i] }),
          h("span", { class: "trend-opt-text", text: text }),
          st.submitted && answer.indexOf(i) !== -1 ? h("span", { class: "trend-opt-mark" }, icon("check", 14)) : null
        ));
      });
      card.appendChild(opts);

      if (!st.submitted) {
        const hint = multi ? "多选题：选出所有正确选项后再提交，少选、多选、错选均不得分。" : "单选题：选择最符合的一项后提交。";
        card.appendChild(h("div", { class: "trend-variant-foot" },
          h("span", { class: "trend-variant-hint", text: hint }),
          h("button", {
            type: "button", class: "btn btn-primary btn-sm trend-vsubmit", disabled: !cur.length,
            on: { click: submit }
          }, icon("check", 15), h("span", { text: "提交答案" }))
        ));
      } else {
        const ansText = answer.map(function (i) { return LETTERS[i]; }).join("、");
        const fb = h("div", { class: "trend-vresult " + (st.correct ? "is-right" : "is-wrong"), role: "status" },
          h("div", { class: "trend-vresult-head" },
            icon(st.correct ? "check-circle" : "x-circle", 17),
            h("strong", { text: st.correct ? "回答正确" : "回答错误" }),
            h("span", { class: "trend-vresult-ans", text: "正确答案：" + ansText + (cur.length ? " · 你的选择：" + cur.map(function (i) { return LETTERS[i]; }).join("、") : "") })
          ),
          h("p", { class: "trend-vexp" }, h("strong", { text: "解析：" }), h("span", { text: v.explain })),
          h("p", { class: "trend-vnote", text: "本题为本站原创变式，不是第三方原题、不是真题，也不构成预测或押题。" })
        );
        card.appendChild(fb);
        card.appendChild(h("div", { class: "trend-variant-foot" },
          h("a", { class: "btn btn-ghost btn-sm trend-vlearn", href: L.learnHref(sid, v.chapter) }, icon("book", 15), h("span", { text: "回读对应讲义" })),
          h("button", { type: "button", class: "btn btn-soft btn-sm trend-vredo", on: { click: redo } }, icon("refresh", 15), h("span", { text: "重做本题" }))
        ));
      }
      return card;
    }

    function refresh() {
      const next = build();
      if (el && el.parentNode) el.parentNode.replaceChild(next, el);
      el = next;
      return el;
    }

    el = build();
    return el;
  }

  /* ───────────── 历史考点校准卷入口（只读 CCAA.CALIBRATION，独立于本页样本） ───────────── */

  const CAL_SUBJECT_IDS = ["general", "itsms"];

  function trendsCalibration(subjectId) {
    const C = CCAA.CALIBRATION;
    if (!C || !C.subjects || !C.subjects[subjectId]) return null;
    const cs = C.subjects[subjectId];
    return cs && cs.paper ? cs : null;
  }

  /* ───────────── 页面 ───────────── */

  CCAA.views.trends = function (ctx) {
    const T = trendsData();
    const q = (ctx && ctx.query) || {};
    if (!T || !T.subjects) {
      return {
        el: h("div", { class: "page trends-page" }, h("section", { class: "card card-pad" }, ui.emptyState({
          icon: "alert", title: "考情数据未加载", text: "data/trends.js 没有加载成功，请检查页面资源后重试。"
        }))),
        title: "历年考情分析"
      };
    }

    if (q.subject && T.subjects[q.subject] && CCAA.SUBJECT_MAP[q.subject]) state.subject = q.subject;
    if (!T.subjects[state.subject]) state.subject = "general";
    const sid = state.subject;
    const subject = T.subjects[sid];
    const meta = subjectMeta(sid);
    const ys = yearsOf(subject);
    if (q.year !== undefined) state.year = q.year && q.year !== "all" ? q.year : "all";
    if (q.subject && q.year === undefined) state.year = "all";
    if (state.year !== "all" && ys.indexOf(state.year) === -1) state.year = "all";
    const year = state.year;
    const agg = compute(subject, year);
    const catLen = (T.catalog && T.catalog[sid] ? T.catalog[sid].length : subject.pages.length);
    const repIdx = {};
    agg.rows.forEach(function (r) { if (r.count >= 2) repIdx[r.idx] = true; });

    const frag = h("div", { class: "page trends-page" });

    frag.appendChild(ui.pageHead({
      eyebrow: "历年考情分析",
      title: "公开预览里重复出现的考点",
      desc: "只用第三方资料网 16 个公开预览资料页的前 10 题（共 160 条预览题序），逐页人工判读后每题归一个考点主题。可按科目与年份筛选，看哪些主题在样本里重复出现、对应哪些讲义与相关章节原创练习。样本是片段而非整卷，第三方「真题」标注未经核实，统计不等于官方考频，也不用于预测。",
      actions: [
        ui.linkBtn("#/practice", "去专项练习", "btn-ghost", "target"),
        ui.linkBtn("#/weak", "看薄弱分析", "btn-ghost", "search")
      ].concat(CAL_SUBJECT_IDS.indexOf(sid) !== -1 ? [ui.linkBtn("#/calibration?subject=" + sid, "历史考点校准卷", "btn-ghost", "layers")] : [])
    }));

    // 三类信息图例：来源 / 原创 / 不预测
    frag.appendChild(h("div", { class: "trend-legend", "aria-label": "信息类型说明" },
      h("span", { class: "trend-legend-item tl-src" }, icon("arrow-right", 13), h("strong", { text: "第三方来源" }), h("em", { text: "外链原页与预览题序，未核实" })),
      h("span", { class: "trend-legend-item tl-own" }, icon("bulb", 13), h("strong", { text: "本站原创" }), h("em", { text: "讲义、题库与变式由本站编写" })),
      h("span", { class: "trend-legend-item tl-no" }, icon("alert", 13), h("strong", { text: "不做预测" }), h("em", { text: "只数预览样本里的重复，不押题" }))
    ));

    // 筛选：科目 + 年份
    const filters = h("section", { class: "card card-pad trend-filters", "aria-label": "筛选科目与年份" });
    const subjRow = h("div", { class: "trend-filter-row" },
      h("span", { class: "trend-filter-label", text: "科目" }),
      h("div", { class: "chip-row trend-chips", role: "tablist", "aria-label": "选择科目" })
    );
    SUBJECT_IDS.forEach(function (id) {
      const s = T.subjects[id];
      const on = id === sid;
      subjRow.lastChild.appendChild(h("a", {
        class: "pick-chip trend-tab" + (on ? " is-on" : ""),
        role: "tab",
        "aria-selected": on ? "true" : "false",
        href: trendHref(id, "all"),
        dataset: { subject: id }
      }, h("span", { class: "dot", style: { background: subjectMeta(id).accent || "#4755df" } }), h("span", { text: subjectMeta(id).short }), h("span", { class: "trend-tab-badge", text: s.pages.length + " / " + ((T.catalog && T.catalog[id]) ? T.catalog[id].length : s.pages.length) + " 页" })));
    });
    filters.appendChild(subjRow);

    const yearRow = h("div", { class: "trend-filter-row" },
      h("span", { class: "trend-filter-label", text: "年份" }),
      h("div", { class: "chip-row trend-years", "aria-label": "选择年份" })
    );
    const yearBox = yearRow.lastChild;
    yearBox.appendChild(h("a", { class: "pick-chip trend-year" + (year === "all" ? " is-on" : ""), href: trendHref(sid, "all"), dataset: { year: "all" }, "aria-current": year === "all" ? "true" : undefined }, h("span", { text: "全部年份" }), h("span", { class: "trend-tab-badge", text: subject.pages.length + " 页" })));
    ys.forEach(function (y) {
      const n = subject.pages.filter(function (p) { return yearOf(p.date) === y; }).length;
      yearBox.appendChild(h("a", { class: "pick-chip trend-year" + (year === y ? " is-on" : ""), href: trendHref(sid, y), dataset: { year: y }, "aria-current": year === y ? "true" : undefined }, h("span", { text: y + " 年" }), h("span", { class: "trend-tab-badge", text: n + " 页" })));
    });
    filters.appendChild(yearRow);
    frag.appendChild(filters);

    // 历史考点校准卷入口（历史样本单独统计：只列出通用基础 / IT 服务两科，不参与本页任何 160 条统计）
    if (CAL_SUBJECT_IDS.length) {
      frag.appendChild(h("section", { class: "card card-pad calib-cross", id: "trend-calibration", "aria-label": "历史考点校准卷入口" },
        h("div", { class: "calib-cross-main" },
          h("p", { class: "eyebrow", text: "另一组历史样本 · 不与本页 160 条叠加" }),
          h("h2", { class: "section-title", text: "历史考点校准卷" }),
          h("p", { class: "muted-text", text: "通用基础（2024-08 样本）与 IT 服务（2024-03 样本）各设一套历史考点校准卷：逐题公开人工归类的考点与依据，按「历史样本 50% + 原五套客观题平均 50%」校准各章题量，复用本站原题库题号组卷、可完整考试。历史样本单独统计，不与本页历年考情分析合并或相加。" })
        ),
        h("div", { class: "calib-cross-links" }, CAL_SUBJECT_IDS.map(function (cid) {
          const cs = trendsCalibration(cid);
          if (!cs) return null;
          return h("a", { class: "calib-cross-link" + (cid === sid ? " is-on" : ""), href: "#/calibration?subject=" + cid, dataset: { subject: cid } },
            h("span", { class: "calib-cross-dot", style: { background: subjectMeta(cid).accent || "#4755df" } }),
            h("span", { class: "calib-cross-text" },
              h("strong", { text: subjectMeta(cid).short + " · " + (cs.paper ? cs.paper.title : "历史校准卷") }),
              h("em", { text: "样本 " + (cs.sample ? cs.sample.total : 0) + " 条 · 可用客观 " + (cs.sample ? cs.sample.usableObjective : 0) + " 条 · 新卷 " + (cs.paper ? cs.paper.totalQuestions : 0) + " 题" })
            ),
            icon("arrow-right", 15)
          );
        }))
      ));
    }

    // 统计总览
    const yearLabel = year === "all" ? "全部年份" : year + " 年";
    frag.appendChild(h("section", { class: "card card-pad trend-summary", "aria-label": meta.name + " 历年考情统计", dataset: { subject: sid, year: year } },
      h("div", { class: "trend-summary-head" },
        h("div", { class: "trend-summary-title" },
          ui.subjectChip(sid),
          h("h2", { class: "section-title", text: subjectMeta(sid).short + " · " + yearLabel })
        ),
        h("span", { class: "muted-text trend-summary-note", text: "第三方公开预览资料页前 10 题 · 人工单一主题归类" })
      ),
      h("div", { class: "trend-stats" },
        metric("样本条目", agg.samples + " 题", "筛选后预览题序数"),
        metric("覆盖资料页", agg.pageCount + " / " + catLen + " 页", "已分析页 / 本科目录条目"),
        metric("识别主题", agg.themeCount + " 个", "样本中出现的不同考点"),
        metric("重复出现", agg.repeated.length + " 个", "出现 ≥2 次 · 跨页 " + agg.multiPage.length + " 个")
      )
    ));

    // 重复出现的考点
    const repHead = h("div", { class: "trend-section-head" },
      h("h2", { class: "section-title", text: "重复出现的考点" }),
      h("span", { class: "muted-text", text: agg.repeated.length ? "按出现次数排序 · 同一主题在筛选样本中出现 ≥2 次" : "当前筛选下没有重复出现的主题" })
    );
    frag.appendChild(repHead);
    if (agg.repeated.length) {
      const grid = h("div", { class: "trend-themes", dataset: { count: String(agg.repeated.length) } });
      agg.repeated.forEach(function (r) { grid.appendChild(themeCard(sid, r, subject, repIdx)); });
      frag.appendChild(grid);
    } else {
      frag.appendChild(h("section", { class: "card card-pad trend-none" }, ui.emptyState({
        icon: "search",
        title: "这个年份筛选下没有重复主题",
        text: "该年份只有 " + agg.samples + " 条预览样本，每个主题都只出现 1 次。换个年份或选「全部年份」再看重复情况。",
        action: ui.linkBtn(trendHref(sid, "all"), "查看全部年份", "btn-soft", "arrow-right", { small: true })
      })));
    }

    // 仅出现 1 次的主题（折叠，便于核对全部归类）
    const single = agg.rows.filter(function (r) { return r.count < 2; });
    frag.appendChild(h("details", { class: "card trend-all-themes", id: "trend-all-themes" },
      h("summary", { class: "trend-details-summary" },
        h("span", { text: "当前筛选范围内的全部主题（" + agg.themeCount + " 个；其中仅出现 1 次的 " + single.length + " 个）" }),
        icon("chevron-down", 15, "trend-details-chev")
      ),
      h("ul", { class: "trend-all-list" }, agg.rows.map(function (r) {
        const first = r.pages[0];
        return h("li", { class: "trend-all-item", dataset: { theme: r.theme.id, count: String(r.count) } },
          h("span", { class: "trend-all-name", text: r.theme.name }),
          h("span", { class: "trend-all-meta", text: "出现 " + r.count + " 次 · " + r.pages.map(function (pg) { return dateText(pg.date) + " 第 " + pg.seqs.join("、") + " 题"; }).join("；") + (first ? " · 讲义 " + r.theme.chapter : "") })
        );
      }))
    ));

    // 来源页与题序
    frag.appendChild(h("div", { class: "trend-section-head" },
      h("h2", { class: "section-title", text: "来源页与预览题序" }),
      h("span", { class: "muted-text", text: "题序为第三方资料页的预览顺序（1–10），不是原卷题号；点击年月可打开原页自行核对" })
    ));
    const pageList = h("div", { class: "trend-pages", dataset: { count: String(agg.pageCount) } });
    agg.pages.forEach(function (p) {
      const pcard = h("article", { class: "card trend-page", dataset: { page: p.id, date: p.date } });
      pcard.appendChild(h("header", { class: "trend-page-head" },
        h("h3", { class: "trend-page-title" },
          h("a", { class: "trend-page-link", href: examUrl(p.id), target: "_blank", rel: "noopener noreferrer", title: "打开第三方公开预览资料页（新窗口）" }, icon("arrow-right", 14), h("span", { text: dateText(p.date) })),
          h("span", { class: "trend-page-date", text: "资料编号 " + p.id })
        ),
        h("span", { class: "trend-page-meta", text: "预览 10 题 · 第三方外链" })
      ));
      const ol = h("ol", { class: "trend-seq-list" });
      p.seq.forEach(function (ti, si) {
        const th = subject.themes[ti];
        ol.appendChild(h("li", { class: "trend-seq-item", dataset: { seq: String(si + 1), theme: th ? th.id : "" } },
          h("span", { class: "trend-seq-no", text: String(si + 1) }),
          h("span", { class: "trend-seq-name", text: th ? th.name : "未识别" }),
          repIdx[ti] ? h("span", { class: "trend-seq-flag", text: "重复" }) : null
        ));
      });
      pcard.appendChild(ol);
      pageList.appendChild(pcard);
    });
    if (!agg.pages.length) {
      pageList.appendChild(h("p", { class: "muted-text", text: "当前筛选下没有资料页。" }));
    }
    frag.appendChild(pageList);

    // 现行考试题型与分值（官方大纲 2.4 条，按当前科目切换）
    const spec = (T.outlineSpecs || {})[sid];
    if (spec && Array.isArray(spec.rows)) {
      const oNo = (subject.outline && subject.outline.no) || "";
      const totalCount = spec.rows.reduce(function (n, r) { return n + r.count; }, 0);
      const totalScore = spec.rows.reduce(function (n, r) { return n + r.total; }, 0);
      const specTable = h("table", { class: "trend-spec-table", "aria-label": subjectMeta(sid).name + "现行考试题型与分值" },
        h("thead", null,
          h("tr", null,
            h("th", { scope: "col", text: "题型" }),
            h("th", { scope: "col", text: "数量" }),
            h("th", { scope: "col", text: "单题分值" }),
            h("th", { scope: "col", text: "小计分值" })
          )
        ),
        h("tbody", null, spec.rows.map(function (r) {
          return h("tr", { dataset: { type: r.type } },
            h("th", { scope: "row", text: r.type }),
            h("td", { text: r.count + " 题" }),
            h("td", { text: r.each + " 分" }),
            h("td", { text: r.total + " 分" })
          );
        })),
        h("tfoot", null,
          h("tr", null,
            h("th", { scope: "row", text: "合计" }),
            h("td", { text: totalCount + " 题" }),
            h("td", { text: "—" }),
            h("td", { text: totalScore + " 分" })
          )
        )
      );
      frag.appendChild(h("section", { class: "card card-pad trend-exam-spec", id: "trend-exam-spec", "aria-labelledby": "trend-exam-spec-title", dataset: { subject: sid } },
        h("div", { class: "trend-section-head trend-outline-head" },
          h("h2", { class: "section-title", id: "trend-exam-spec-title", text: "现行考试题型与分值" }),
          h("span", { class: "muted-text", text: "协会现行大纲 2.4 条 · 闭卷 2 小时 · 满分 100 分 · 70 分（含）合格" })
        ),
        h("div", { class: "trend-spec-wrap" }, specTable),
        h("p", { class: "muted-text trend-spec-tip", text: spec.tip || "" }),
        h("p", { class: "muted-text trend-outline-src" },
          h("span", { text: "本科官方大纲原文：" }),
          h("a", { class: "trend-outline-link trend-spec-link", href: spec.pdf, target: "_blank", rel: "noopener noreferrer", title: "打开中国认证认可协会发布的本科现行考试大纲 PDF（新窗口）" }, icon("doc", 12), h("span", { text: oNo + " · 大纲 PDF" })),
          h("span", { text: "（题型、分值与考试规则以协会当期发布为准）" })
        )
      ));
    }

    // 大纲与旧题提醒
    const o = subject.outline || {};
    const outlineCard = h("section", { class: "card card-pad trend-outline", id: "trend-outline", "aria-labelledby": "trend-outline-title" },
      h("div", { class: "trend-section-head trend-outline-head" },
        h("h2", { class: "section-title", id: "trend-outline-title", text: "大纲与旧题提醒" }),
        h("span", { class: "muted-text", text: "以协会发布的现行大纲为准" })
      ),
      h("div", { class: "trend-outline-chips" },
        h("span", { class: "trend-outline-chip is-primary" }, h("em", { text: "大纲编号" }), h("strong", { text: o.no || "" })),
        h("span", { class: "trend-outline-chip" }, h("em", { text: "版次" }), h("strong", { text: o.edition || "" })),
        h("span", { class: "trend-outline-chip" }, h("em", { text: "发布" }), h("strong", { text: o.published || "" })),
        h("span", { class: "trend-outline-chip" }, h("em", { text: "实施" }), h("strong", { text: o.effective || "" }))
      ),
      h("p", { class: "muted-text trend-outline-src" },
        h("span", { text: "大纲原文：" }),
        h("a", { class: "trend-outline-link", href: T.outlineUrl || "https://www.ccaa.org.cn/#/ksdg", target: "_blank", rel: "noopener noreferrer", title: "打开中国认证认可协会考试大纲页面（新窗口）" }, icon("arrow-right", 12), h("span", { text: "中国认证认可协会 · 考试大纲" })),
        h("span", { text: "（大纲编号、日期与考试规则以 CCAA 当期发布为准）" })
      ),
      h("h3", { class: "trend-subtitle" }, icon("alert", 15), h("span", { text: "本科旧题注意事项" })),
      h("ul", { class: "trend-notes" }, (o.notes || []).map(function (n) { return h("li", { text: n }); })),
      h("h3", { class: "trend-subtitle" }, icon("doc", 15), h("span", { text: "五科共通考试规则（大纲摘录）" })),
      h("ul", { class: "trend-notes is-common" }, (T.outlineCommon || []).map(function (n) { return h("li", { text: n }); }))
    );
    frag.appendChild(outlineCard);

    // 原创变式随堂卡
    const vWrap = h("section", { class: "trend-variants", id: "trend-variants", "aria-labelledby": "trend-variants-title" },
      h("div", { class: "trend-section-head" },
        h("h2", { class: "section-title", id: "trend-variants-title", text: "原创变式随堂卡" }),
        h("span", { class: "trend-own-tag is-static" }, icon("bulb", 13), h("span", { text: "本站原创" }))
      ),
      h("p", { class: "muted-text trend-variants-desc", text: "每科 2 道，围绕本科样本里重复出现的考点编写，含逐项解析；点选项后提交即可判分。作答状态只保存在当前页面，不写入学习记录，也不改题库和固定卷。这些题由本站原创，不是第三方原题、不是真题，也不构成预测或押题。" })
    );
    const vList = h("div", { class: "trend-variant-list" });
    (subject.variants || []).forEach(function (v) { vList.appendChild(variantCard(sid, v, subject)); });
    vWrap.appendChild(vList);
    frag.appendChild(vWrap);

    // 资料目录（65 条）
    let catTotal = 0, catAnalyzed = 0;
    SUBJECT_IDS.forEach(function (id) {
      ((T.catalog && T.catalog[id]) || []).forEach(function (c) { catTotal += 1; if (c.analyzed) catAnalyzed += 1; });
    });
    const catBox = h("details", { class: "card trend-catalog", id: "trend-catalog" },
      h("summary", { class: "trend-details-summary" },
        h("span", { text: "资料目录：五科 " + catTotal + " 条（已分析 " + catAnalyzed + " 条参与统计，未分析 " + (catTotal - catAnalyzed) + " 条不参与统计）" }),
        icon("chevron-down", 15, "trend-details-chev")
      ),
      h("p", { class: "muted-text trend-catalog-note", text: "目录取自项目内《五科历年资料索引》，只提供第三方外链；「未分析」条目没有逐页判读，不进入任何计数。点击条目可打开第三方原页自行核对。" })
    );
    SUBJECT_IDS.forEach(function (id) {
      const list = (T.catalog && T.catalog[id]) || [];
      const group = h("div", { class: "trend-cat-group", dataset: { subject: id } },
        h("h4", { class: "trend-cat-subject" }, ui.subjectChip(id), h("span", { class: "muted-text", text: " " + list.length + " 条 · 已分析 " + list.filter(function (c) { return c.analyzed; }).length + " 条" })),
        h("ul", { class: "trend-cat-list" }, list.map(function (c) {
          return h("li", { class: "trend-cat-item", dataset: { page: c.id, analyzed: c.analyzed ? "true" : "false" } },
            h("a", { class: "trend-cat-link", href: examUrl(c.id), target: "_blank", rel: "noopener noreferrer" }, h("span", { text: c.label }), icon("arrow-right", 12)),
            h("span", { class: "trend-cat-badge" + (c.analyzed ? " is-on" : ""), text: c.analyzed ? "已分析" : "未分析 · 不参与统计" })
          );
        }))
      );
      catBox.appendChild(group);
    });
    frag.appendChild(catBox);

    // 声明与脚注
    let pageTotal = 0, seqTotal = 0;
    SUBJECT_IDS.forEach(function (id) {
      T.subjects[id].pages.forEach(function (p) { pageTotal += 1; seqTotal += p.seq.length; });
    });
    frag.appendChild(h("section", { class: "card card-pad trend-notices", id: "trend-notices", "aria-label": "口径与声明" },
      h("h2", { class: "section-title" }, icon("bulb", 17), h("span", { text: "口径与声明" })),
      h("ul", { class: "trend-notice-list" }, (T.notices || []).map(function (n) { return h("li", { text: n }); }))
    ));
    frag.appendChild(h("p", { class: "weak-footnote trend-footnote" }, icon("bulb", 15),
      h("span", { text: "整理时间 " + (T.updated || "") + "：五科共 " + pageTotal + " 个公开预览资料页、" + seqTotal + " 条预览题序；目录 " + catTotal + " 条中已分析 " + catAnalyzed + " 条，其余 " + (catTotal - catAnalyzed) + " 条只列外链。本站不对第三方内容的真实性、准确性负责，也不做押题或保过承诺。" })
    ));

    return { el: frag, title: subjectMeta(sid).short + " · 历年考情分析" };
  };
})();
