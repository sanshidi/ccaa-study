/*
 * 研习室 · 章节薄弱分析
 * 数据来源：本机真实作答的客观题记录（单选 / 多选 / 判断），按章节汇总样本量、正确率、覆盖与错题；
 * 每章同时给出前端 / 研发场景的模拟审核案例（事实 / 证据 / 判断 / 追查），以及针对练习与回读讲义入口。
 * 所有日志文本仅通过 textContent 写入，无 HTML 注入。
 */
(function () {
  "use strict";
  const CCAA = (globalThis.CCAA = globalThis.CCAA || {});
  const ui = CCAA.ui;
  const h = ui.h;
  const icon = ui.icon;
  const L = CCAA.links;
  CCAA.views = CCAA.views || {};

  let state = { subject: "" };

  const STATUS = {
    empty: { label: "尚无记录", cls: "ws-empty", icon: "clock" },
    low: { label: "样本不足", cls: "ws-low", icon: "layers" },
    weak: { label: "薄弱", cls: "ws-weak", icon: "alert" },
    watch: { label: "需巩固", cls: "ws-watch", icon: "target" },
    good: { label: "掌握良好", cls: "ws-good", icon: "check-circle" }
  };

  function statusMeta(status) {
    return STATUS[status] || STATUS.empty;
  }

  function statusChip(status) {
    const m = statusMeta(status);
    return h("span", { class: "weak-status " + m.cls }, icon(m.icon, 14), h("span", { text: m.label }));
  }

  function statusNote(row, th) {
    if (row.status === "empty") return "本章还没有客观题作答记录。先回读讲义，再做一组本章针对练习建立样本。";
    if (row.status === "low") return "已作答 " + row.attempts + " 次，样本未满 " + th.minSample + " 次，暂不判定薄弱；再练几题结论会更可靠。";
    if (row.status === "weak") return "正确率 " + row.accuracy + "%，低于 " + th.weak + "% 的薄弱线。建议先回读讲义，再重练本章错题并做针对练习。";
    if (row.status === "watch") return "正确率 " + row.accuracy + "%，位于 " + th.weak + "%–" + (th.watch - 1) + "% 的需巩固区间，距离 " + th.watch + "% 的良好线还差一点。";
    return "正确率 " + row.accuracy + "%，达到 " + th.watch + "% 的良好线；保持手感即可，可顺手带动薄弱章节。";
  }

  function metric(label, value, sub) {
    return h("div", { class: "weak-metric" },
      h("span", { class: "wm-label", text: label }),
      h("strong", { class: "wm-val", text: value }),
      sub ? h("span", { class: "wm-sub", text: sub }) : null
    );
  }

  function caseColumn(label, items, cls, iconName) {
    return h("section", { class: "case-block " + cls },
      h("h4", { class: "case-label" }, icon(iconName, 15), h("span", { text: label })),
      h("ul", { class: "case-list" }, (items || []).map(function (x) { return h("li", { text: x }); }))
    );
  }

  function casePanel(cs, chapter) {
    if (!cs) {
      return h("p", { class: "muted-text weak-case-missing", text: "本章模拟审核案例尚未加载。" });
    }
    return h("details", { class: "weak-case", open: true },
      h("summary", { class: "weak-case-summary" },
        h("span", { class: "case-tag", text: "前端 / 研发模拟审核案例" }),
        h("strong", { class: "weak-case-title", text: cs.title || chapter.title }),
        icon("chevron-down", 16, "weak-case-chev")
      ),
      h("div", { class: "case-body" },
        h("p", { class: "case-scene" }, icon("compass", 15), h("span", { text: cs.scene || "" })),
        h("div", { class: "case-grid" },
          caseColumn("事实", cs.facts, "case-facts", "list"),
          caseColumn("证据", cs.evidence, "case-evidence", "search"),
          caseColumn("判断", cs.judgment, "case-judgment", "shield"),
          caseColumn("追查", cs.followup, "case-followup", "arrow-right")
        )
      )
    );
  }

  function chapterCard(row, chapter, subject, analysis, cas) {
    const th = analysis.thresholds;
    const sid = subject.id;
    const targetHref = L.practiceHref({ subject: sid, chapters: [row.id], count: 10, order: "smart" });
    const wrongHref = row.wrong > 0 ? L.practiceHref({ mode: "ids", ids: row.wrongIds }) : null;
    const learnUrl = L.learnHref(sid, row.id);
    const acc = row.accuracy === null ? "—" : row.accuracy + "%";

    const card = h("article", {
      class: "weak-chapter card",
      dataset: { chapter: row.id, status: row.status },
      "aria-labelledby": "weak-ch-" + row.id
    });

    card.appendChild(h("header", { class: "weak-ch-head" },
      h("div", { class: "weak-ch-title" },
        h("span", { class: "weak-ch-no", text: row.id.replace(/^[a-z]/, "").padStart(2, "0") }),
        h("div", { class: "weak-ch-name" },
          h("h3", { class: "weak-ch-name-text", id: "weak-ch-" + row.id, text: row.title }),
          h("p", { class: "weak-ch-syllabus", text: "大纲 " + chapter.syllabus + " · 客观题 " + row.total + " 题 · 全章 " + row.totalAll + " 题" })
        )
      ),
      statusChip(row.status)
    ));

    card.appendChild(h("div", { class: "weak-metrics" },
      metric("样本量", row.attempts + " 次", "作答总次数"),
      metric("正确率", acc, row.attempts > 0 ? "答对 " + row.correct + " / " + row.attempts : "暂无作答"),
      metric("已覆盖", row.covered + " / " + row.total, "做过的客观题"),
      metric("错题", row.wrong + " 题", "错题本内在册")
    ));

    card.appendChild(h("div", { class: "weak-acc-row" },
      h("div", { class: "weak-acc-bar" }, ui.progressBar(row.accuracy || 0, 100, row.accuracy !== null && row.accuracy < th.weak ? "progress-red" : (row.accuracy !== null && row.accuracy < th.watch ? "progress-amber" : "progress-mint"), row.title + " 正确率")),
      h("p", { class: "weak-note", text: statusNote(row, th) })
    ));

    const actions = h("div", { class: "weak-actions" },
      h("a", { class: "btn btn-primary btn-sm weak-practice", href: targetHref }, icon("target", 15), h("span", { text: "针对练习 · 10 题" })),
      wrongHref ? h("a", { class: "btn btn-soft btn-sm weak-wrong", href: wrongHref }, icon("refresh", 15), h("span", { text: "重练本章错题 · " + row.wrong + " 题" })) : null,
      h("a", { class: "btn btn-ghost btn-sm weak-learn", href: learnUrl }, icon("book", 15), h("span", { text: "回读讲义" }))
    );
    if (row.status === "empty") {
      actions.appendChild(h("span", { class: "weak-actions-hint", text: "还没有作答记录，先练习再回来看分析" }));
    }
    card.appendChild(actions);

    card.appendChild(casePanel(cas, chapter));
    return card;
  }

  CCAA.views.weak = function (ctx) {
    const svc = CCAA.services;
    const q = ctx.query || {};
    if (q.subject && CCAA.SUBJECT_MAP[q.subject]) state.subject = q.subject;
    if (!state.subject || !CCAA.SUBJECT_MAP[state.subject]) state.subject = CCAA.SUBJECTS[0].id;
    const sid = state.subject;
    const subject = CCAA.SUBJECT_MAP[sid];
    const analysis = svc.chapterAnalysis(sid);
    const th = analysis.thresholds;
    const cases = CCAA.CASES || {};

    const focusId = q.chapter && subject.chapters.some(function (c) { return c.id === q.chapter; }) ? q.chapter : null;

    const frag = h("div", { class: "page weak-page" },
      ui.pageHead({
        eyebrow: "薄弱分析",
        title: "按章节看真实正确率",
        desc: "只统计你在本机真实作答的客观题（单选、多选、判断），不含未作答与主观题。每章样本满 " + th.minSample + " 次才判定状态：正确率低于 " + th.weak + "% 为「薄弱」，" + th.weak + "%–" + (th.watch - 1) + "% 为「需巩固」，达到 " + th.watch + "% 为「掌握良好」；样本不足时只给参考正确率，不贴标签。",
        actions: [ui.linkBtn("#/practice", "去专项练习", "btn-ghost", "target")]
      })
    );

    // 科目切换（带薄弱章节数角标）
    const tabs = h("div", { class: "weak-tabs chip-row", role: "tablist", "aria-label": "选择科目" });
    CCAA.SUBJECTS.forEach(function (s) {
      const a = s.id === sid ? analysis : svc.chapterAnalysis(s.id);
      const badge = a.weak.length ? " · 薄弱 " + a.weak.length : (a.hasRecords ? " · 已练" : "");
      tabs.appendChild(h("a", {
        class: "pick-chip weak-tab" + (s.id === sid ? " is-on" : ""),
        role: "tab",
        "aria-selected": s.id === sid ? "true" : "false",
        href: "#/weak?subject=" + s.id,
        dataset: { subject: s.id }
      }, h("span", { class: "dot", style: { background: s.accent } }), h("span", { text: s.short }), badge ? h("span", { class: "weak-tab-badge", text: badge }) : null));
    });
    frag.appendChild(tabs);

    // 总览
    const counts = { weak: 0, watch: 0, good: 0, low: 0, empty: 0 };
    analysis.chapters.forEach(function (r) { if (counts[r.status] !== undefined) counts[r.status] += 1; });

    if (!analysis.hasRecords) {
      frag.appendChild(h("section", { class: "card card-pad weak-empty" }, ui.emptyState({
        icon: "search",
        title: subject.short + "还没有可分析的作答记录",
        text: "先做一组本科专项练习或一套固定卷；做完后这里会按章节汇总真实样本量、正确率、覆盖题数与错题，并给出针对练习和回读讲义入口。",
        action: h("div", { class: "weak-empty-actions" },
          ui.linkBtn("#/practice?subject=" + sid, "去做本科练习", "btn-primary", "target"),
          ui.linkBtn("#/exam/intro?subject=" + sid + "&paper=1", "开始固定卷 1", "btn-ghost", "timer")
        )
      })));
    } else {
      const summary = h("section", { class: "card card-pad weak-summary", "aria-label": subject.name + " 薄弱分析总览" });

      summary.appendChild(h("div", { class: "weak-summary-head" },
        h("div", { class: "weak-summary-title" },
          ui.subjectChip(sid),
          h("h2", { class: "section-title", text: subject.name + " · 总体情况" }),
          analysis.sampleEnough ? null : h("span", { class: "weak-flag", text: "本科样本不足 " + th.minSample + " 次，章节状态暂不判定" })
        ),
        h("div", { class: "weak-summary-actions" },
          analysis.weak.length
            ? h("a", { class: "btn btn-primary btn-sm weak-practice-all", href: L.practiceHref({ subject: sid, chapters: analysis.weak, count: 15, order: "smart" }) }, icon("target", 15), h("span", { text: "薄弱章节连练 · " + analysis.weak.length + " 章 15 题" }))
            : null,
          analysis.wrongOpen
            ? h("a", { class: "btn btn-soft btn-sm", href: L.practiceHref({ mode: "drill", subject: sid, count: 0 }) }, icon("refresh", 15), h("span", { text: "错题复刷 · " + analysis.wrongOpen + " 题" }))
            : null,
          h("a", { class: "btn btn-ghost btn-sm", href: "#/wrong?subject=" + sid }, icon("notebook", 15), h("span", { text: "本科错题本" }))
        )
      ));

      summary.appendChild(h("div", { class: "weak-stats" },
        metric("样本量", analysis.attempts + " 次", "本科客观题作答总次数"),
        metric("整体正确率", analysis.accuracy + "%", "答对 " + analysis.correct + " / " + analysis.attempts),
        metric("已覆盖", analysis.covered + " / " + analysis.total, "做过的客观题"),
        metric("错题在册", analysis.wrongOpen + " 题", "客观题待巩固")
      ));

      summary.appendChild(h("div", { class: "weak-dist", "aria-label": "章节状态分布" },
        h("span", { class: "weak-dist-item ws-weak" }, icon("alert", 14), h("span", { text: "薄弱 " + counts.weak + " 章" })),
        h("span", { class: "weak-dist-item ws-watch" }, icon("target", 14), h("span", { text: "需巩固 " + counts.watch + " 章" })),
        h("span", { class: "weak-dist-item ws-good" }, icon("check-circle", 14), h("span", { text: "掌握良好 " + counts.good + " 章" })),
        h("span", { class: "weak-dist-item ws-low" }, icon("layers", 14), h("span", { text: "样本不足 " + counts.low + " 章" })),
        h("span", { class: "weak-dist-item ws-empty" }, icon("clock", 14), h("span", { text: "尚无记录 " + counts.empty + " 章" }))
      ));
      frag.appendChild(summary);
    }

    // 章节列表 + 模拟审核案例
    const listHead = h("div", { class: "weak-list-head" },
      h("h2", { class: "section-title", text: focusId ? "本章分析与模拟审核案例" : "各章分析与模拟审核案例" }),
      focusId
        ? h("a", { class: "weak-focus-back", href: "#/weak?subject=" + sid }, icon("arrow-left", 14), h("span", { text: "查看 " + subject.short + " 全部章节" }))
        : h("span", { class: "muted-text", text: subject.chapters.length + " 章 · 每章附 1 个前端 / 研发模拟审核案例" })
    );
    frag.appendChild(listHead);

    const list = h("div", { class: "weak-list" });
    const rows = analysis.chapters.filter(function (r) { return !focusId || r.id === focusId; });
    rows.forEach(function (r) {
      const ch = subject.chapters.filter(function (c) { return c.id === r.id; })[0];
      const card = chapterCard(r, ch, subject, analysis, cases[r.id]);
      if (focusId === r.id) card.classList.add("is-focus");
      list.appendChild(card);
    });
    frag.appendChild(list);

    frag.appendChild(h("p", { class: "weak-footnote" }, icon("bulb", 15),
      h("span", { text: "口径说明：样本量 = 每道客观题历次作答次数之和（含练习、整卷与复刷）；覆盖 = 至少作答过 1 次的客观题数；错题 = 当前错题本内在册的本章客观题。薄弱分析只基于本站真实记录，不代表考试结果，也不构成押题或保过承诺。" })
    ));

    return { el: frag, title: subject.short + " · 薄弱分析" };
  };
})();
