/* 研习室 · 学习路线（16 周）与学习页（章节讲义 + 随堂练习入口） */
(function () {
  "use strict";
  const CCAA = (globalThis.CCAA = globalThis.CCAA || {});
  const ui = CCAA.ui;
  const h = ui.h;
  const icon = ui.icon;
  const L = CCAA.links;
  const E = CCAA.engine;
  CCAA.views = CCAA.views || {};

  const WEEK_ITEMS = ["d1", "d2", "d3", "d4", "d5", "weekend"];
  let openWeeks = new Set();
  let lastWeekParam = null;

  function ensureOpen(query) {
    const p = query && query.week ? String(query.week) : "";
    if (p !== lastWeekParam) {
      lastWeekParam = p;
      openWeeks = new Set();
      if (p) openWeeks.add(Number(p));
      else {
        const t = CCAA.services.todayTask();
        openWeeks.add(t.allDone ? 1 : t.week);
      }
    }
  }

  function subjectLabel(subject) {
    if (subject === "review") return "复盘冲刺";
    const s = CCAA.SUBJECT_MAP[subject];
    return s ? s.name : "";
  }

  function practiceBrief(p) {
    const svc = CCAA.services;
    const av = svc.practiceAvailability(p);
    if (p.mode === "wrong") {
      const label = p.subject ? svc.subjectName(p.subject) : "全部";
      if (av.fallback) return label + "错题重练 · 暂无错题，改练 " + av.take + " 题";
      return label + "错题重练 · " + av.take + " 题" + (av.available > av.take ? "（错题本共 " + av.available + " 题）" : "");
    }
    if (p.mode === "fav") {
      if (!av.available) return "收藏重练 · 暂无收藏";
      return "收藏重练 · " + av.take + " 题" + (av.available > av.take ? "（收藏共 " + av.available + " 题）" : "");
    }
    const types = (p.types || []).map(function (t) { return (CCAA.TYPES[t] || {}).short || t; }).join(" / ");
    const shortNote = av.requested > 0 && av.available < av.requested ? "（可练 " + av.available + " 题）" : "";
    return types + " · 抽 " + av.take + " 题" + shortNote;
  }

  /* ───────────── 学习路线 ───────────── */

  CCAA.views.plan = function (ctx) {
    const svc = CCAA.services;
    const course = CCAA.COURSE;
    ensureOpen(ctx.query);

    const weeksDone = svc.completedWeeks().length;
    const task = svc.todayTask();
    const currentWeek = task.allDone ? null : task.week;

    const head = ui.pageHead({
      eyebrow: "学习路线 · 默认 16 周",
      title: "16 周，把五科读成一条线",
      desc: "每周 5 个学习日，每天约 60 分钟：20 分钟理解、25 分钟做题、15 分钟回顾；周末留 120 分钟做整卷。进度完全自主，勾选只保存在本机。",
      actions: [
        task.allDone
          ? ui.linkBtn("#/exam", "去整卷模拟", "btn-primary", "timer")
          : ui.linkBtn(L.weekItemHref(course.weeks[currentWeek - 1], task.item), "继续今日任务", "btn-primary", "play")
      ]
    });

    const frag = h("div", { class: "page plan-page" }, head);

    // 概览
    frag.appendChild(h("section", { class: "card card-pad plan-overview" },
      h("div", { class: "plan-overview-top" },
        h("div", {},
          h("p", { class: "eyebrow", text: "总进度" }),
          h("h2", { class: "section-title", text: "已完成 " + weeksDone + " / 16 周" }),
          h("p", { class: "muted-text", text: currentWeek ? "下一项：第 " + currentWeek + " 周 · " + (task.item === "weekend" ? "周末整卷" : "学习日 " + (task.itemIndex + 1)) : "全部 16 周均已打卡，进入整卷与错题复盘阶段。" })
        ),
        h("div", { class: "plan-overview-bar" }, ui.progressBar(weeksDone, 16, "progress-navy", "16 周总进度")),
        h("div", { class: "plan-rhythm" },
          h("span", {}, icon("bulb", 15), h("span", { text: "理解 20′" })),
          h("span", {}, icon("target", 15), h("span", { text: "做题 25′" })),
          h("span", {}, icon("refresh", 15), h("span", { text: "回顾 15′" })),
          h("span", {}, icon("timer", 15), h("span", { text: "周末整卷 120′" }))
        )
      )
    ));

    // 三条说明：场次 / 合格线 / 注册
    const notes = course.notes || {};
    frag.appendChild(h("div", { class: "note-grid" },
      h("div", { class: "note-card" }, icon("clock", 18), h("div", {}, h("strong", { text: "关于考试场次" }), h("p", { text: notes.batch || "" }))),
      h("div", { class: "note-card" }, icon("award", 18), h("div", {}, h("strong", { text: "合格线与建议目标" }), h("p", { text: notes.passLine || "" }))),
      h("div", { class: "note-card" }, icon("shield", 18), h("div", {}, h("strong", { text: "成绩与注册分开" }), h("p", { text: notes.register || "" })))
    ));

    // 阶段与周
    (course.phases || []).forEach(function (phase) {
      const weeks = phase.weeks.map(function (n) { return course.weeks.filter(function (w) { return w.week === n; })[0]; }).filter(Boolean);
      const doneInPhase = weeks.filter(function (w) { return svc.isWeekDone(w.week); }).length;
      const phaseAccent = phase.subject === "review" ? "#0ea88a" : ((CCAA.SUBJECT_MAP[phase.subject] || {}).accent || "#2f5fe0");
      const phaseEl = h("section", { class: "phase", "aria-label": phase.title },
        h("div", { class: "phase-head" },
          h("span", { class: "phase-bar", style: { background: phaseAccent } }),
          h("div", { class: "phase-main" },
            h("h2", { class: "phase-title", text: phase.title }),
            h("p", { class: "phase-desc", text: phase.desc })
          ),
          h("span", { class: "phase-count", text: "已完成 " + doneInPhase + " / " + weeks.length + " 周" })
        )
      );
      weeks.forEach(function (cw) { phaseEl.appendChild(renderWeek(cw, ctx, svc, currentWeek)); });
      frag.appendChild(phaseEl);
    });

    frag.appendChild(h("p", { class: "plan-foot-note" },
      icon("shield", 15),
      h("span", { text: notes.adjust || "进度自主：可提前学第 15–16 周的信息安全，也可任意调整顺序；勾选只保存在本机浏览器。" })
    ));

    return { el: frag };
  };

  function renderWeek(cw, ctx, svc, currentWeek) {
    const doneCount = svc.weekDoneCount(cw.week);
    const weekDone = doneCount === WEEK_ITEMS.length;
    const isOpen = openWeeks.has(cw.week);
    const isCurrent = currentWeek === cw.week;

    const details = h("details", { class: "week-card" + (weekDone ? " is-done" : "") + (isCurrent ? " is-current" : ""), open: isOpen, dataset: { week: String(cw.week) } });
    const summary = h("summary", { class: "week-summary" },
      h("div", { class: "week-summary-main" },
        h("div", { class: "week-badges" },
          h("span", { class: "week-no", text: "第 " + cw.week + " 周" }),
          ui.subjectChip(cw.subject === "review" ? null : cw.subject, cw.subject === "review" ? "复盘冲刺" : undefined),
          isCurrent ? h("span", { class: "pill pill-soft" }, icon("play", 13), "进行中") : null,
          weekDone ? h("span", { class: "pill pill-pass" }, icon("check-circle", 13), "已完成") : null
        ),
        h("h3", { class: "week-title", text: cw.title })
      ),
      h("div", { class: "week-summary-side" },
        h("span", { class: "week-count", text: doneCount + "/6" }),
        ui.progressBar(doneCount, 6, weekDone ? "progress-mint" : "progress-cobalt", "第 " + cw.week + " 周打卡进度"),
        icon("chevron-down", 18, "chev")
      )
    );
    details.appendChild(summary);
    details.addEventListener("toggle", function () {
      if (details.open) openWeeks.add(cw.week); else openWeeks.delete(cw.week);
    });

    const body = h("div", { class: "week-body" });

    // 目标与知识
    const goals = h("ul", { class: "week-goals" }, (cw.goals || []).map(function (g) { return h("li", {}, icon("check", 15), h("span", { text: g })); }));
    const know = h("div", { class: "week-knowledge" },
      (cw.knowledge || []).map(function (cid) {
        const ch = CCAA.CHAPTER_MAP[cid];
        if (!ch) return null;
        return h("a", { class: "kn-chip", href: L.learnHref(ch.subject, cid) }, icon("book", 14), h("span", { text: ch.title }), icon("chevron-right", 13));
      })
    );
    body.appendChild(h("div", { class: "week-plan" },
      h("div", { class: "week-plan-block" }, h("h4", { class: "mini-title", text: "本周目标" }), goals),
      (cw.knowledge || []).length ? h("div", { class: "week-plan-block" }, h("h4", { class: "mini-title", text: "对应讲义" }), know) : null
    ));

    // 本周完成勾选
    const allCheck = h("input", {
      type: "checkbox", checked: weekDone,
      on: { change: function () { svc.setWeekDone(cw.week, allCheck.checked); ctx.rerender(); } }
    });
    body.appendChild(h("label", { class: "checkline week-all-check" }, allCheck, h("span", { text: "本周全部完成（勾选后 5 个学习日与周末整卷一起标记）" })));

    // 5 个学习日
    const daysEl = h("ol", { class: "day-list" });
    cw.days.forEach(function (d, i) {
      const item = "d" + (i + 1);
      const done = svc.isWeekItemDone(cw.week, item);
      const cb = h("input", {
        type: "checkbox", checked: done, "aria-label": "标记第 " + cw.week + " 周学习日 " + (i + 1) + " 完成",
        on: { change: function () { svc.setWeekItem(cw.week, item, cb.checked); ctx.rerender(); } }
      });
      const steps = [];
      if (d.learn && d.learn.length) {
        steps.push(h("div", { class: "day-step" },
          h("span", { class: "day-step-tag tag-cobalt", text: "理解 20′" }),
          h("div", { class: "day-step-links" }, d.learn.map(function (cid) {
            const ch = CCAA.CHAPTER_MAP[cid];
            if (!ch) return null;
            return h("a", { class: "mini-link", href: L.learnHref(ch.subject, cid) }, icon("book", 14), h("span", { text: ch.title }));
          }))
        ));
      }
      steps.push(h("div", { class: "day-step" },
        h("span", { class: "day-step-tag tag-mint", text: "做题 25′" }),
        h("div", { class: "day-step-links" },
          h("a", { class: "mini-link", href: L.dayPracticeHref(d) }, icon("target", 14), h("span", { text: practiceBrief(d.practice) }), icon("arrow-right", 14))
        )
      ));
      steps.push(h("div", { class: "day-step day-step-review" },
        h("span", { class: "day-step-tag tag-amber", text: "回顾 15′" }),
        h("div", { class: "day-step-links" },
          h("span", { class: "day-review-text", text: d.review }),
          h("a", { class: "mini-link mini-link-quiet", href: "#/wrong" }, icon("notebook", 14), h("span", { text: "错题本" }))
        )
      ));
      daysEl.appendChild(h("li", { class: "day-item" + (done ? " is-done" : "") },
        h("div", { class: "day-head" },
          h("label", { class: "day-check" }, cb, h("span", { class: "day-no", text: "学习日 " + (i + 1) })),
          h("h4", { class: "day-title" }, d.title)
        ),
        h("div", { class: "day-steps" }, steps)
      ));
    });
    body.appendChild(daysEl);

    // 周末整卷
    const we = cw.weekend || {};
    const weDone = svc.isWeekItemDone(cw.week, "weekend");
    const weCb = h("input", {
      type: "checkbox", checked: weDone, "aria-label": "标记第 " + cw.week + " 周周末整卷完成",
      on: { change: function () { svc.setWeekItem(cw.week, "weekend", weCb.checked); ctx.rerender(); } }
    });
    const weHref = we.subject ? "#/exam/intro?subject=" + we.subject : "#/exam";
    body.appendChild(h("div", { class: "weekend-row" + (weDone ? " is-done" : "") },
      h("label", { class: "day-check" }, weCb, h("span", { class: "day-step-tag tag-navy", text: "周末 120′" })),
      h("div", { class: "weekend-row-main" },
        h("h4", { class: "day-title", text: "整卷模拟 · " + (we.subject ? subjectLabel(we.subject) : "自选薄弱科目") }),
        h("p", { class: "weekend-row-note", text: we.note || "" })
      ),
      h("a", { class: "btn btn-soft btn-sm", href: weHref }, icon(we.subject ? "timer" : "compass", 15), h("span", { text: we.subject ? "进入整卷" : "选择科目" }))
    ));

    details.appendChild(body);
    return details;
  }

  /* ───────────── 学习页：章节目录 ───────────── */

  CCAA.views.learnIndex = function () {
    const svc = CCAA.services;
    const frag = h("div", { class: "page learn-index" },
      ui.pageHead({
        eyebrow: "学习页",
        title: "章节讲义：先读懂，再做题",
        desc: "按科目浏览全部章节。每章包含概念定义、易混对比、软件研发例子、易错点与一句话小结；读完直接进入本章练习。",
        actions: [ui.linkBtn("#/plan", "回到学习路线", "btn-ghost", "map")]
      })
    );
    CCAA.SUBJECTS.forEach(function (s) {
      const st = svc.subjectStats(s.id);
      const bank = (CCAA.BANK || {})[s.id];
      const qs = bank && bank.questions ? bank.questions : [];
      const learn = (CCAA.LEARN || {})[s.id];
      const sec = h("section", { class: "learn-subject card card-pad", style: { "--accent": s.accent } },
        h("div", { class: "learn-subject-head" },
          h("div", { class: "learn-subject-title" },
            h("span", { class: "subject-dot", style: { background: s.accent } }),
            h("div", {},
              h("h2", { class: "section-title", text: s.name }),
              h("p", { class: "muted-text", text: s.tagline + " · " + s.outlineNo + " · 题库 " + qs.length + " 题" })
            )
          ),
          h("div", { class: "learn-subject-actions" },
            h("span", { class: "muted-text", text: "已练 " + st.seen + " / " + st.total + " 题" }),
            h("a", { class: "btn btn-soft btn-sm", href: "#/practice?subject=" + s.id }, icon("target", 15), h("span", { text: "练本科题目" }))
          )
        )
      );
      const grid = h("div", { class: "chapter-grid" });
      s.chapters.forEach(function (c, i) {
        const chLearn = learn && learn.chapters ? learn.chapters.filter(function (x) { return x.id === c.id; })[0] : null;
        const count = qs.filter(function (q) { return q.chapter === c.id; }).length;
        grid.appendChild(h("a", { class: "chapter-card", href: L.learnHref(s.id, c.id) },
          h("span", { class: "chapter-no", text: String(i + 1).padStart(2, "0") }),
          h("div", { class: "chapter-main" },
            h("h3", { class: "chapter-title", text: c.title }),
            h("p", { class: "chapter-sub", text: "大纲 " + c.syllabus + (chLearn ? " · 约 20 分钟" : "") + " · 题库 " + count + " 题" })
          ),
          h("span", { class: "chapter-arrow" }, icon("arrow-right", 17))
        ));
      });
      sec.appendChild(grid);
      frag.appendChild(sec);
    });
    return { el: frag };
  };

  /* ───────────── 学习页：章节讲义（左侧章目录 + 右侧阅读正文） ───────────── */

  CCAA.views.learnChapter = function (ctx) {
    const subjectId = ctx.segs[1];
    const chapterId = ctx.segs[2];
    const subject = CCAA.SUBJECT_MAP[subjectId];
    const chapterMeta = CCAA.CHAPTER_MAP[chapterId];
    const learn = (CCAA.LEARN || {})[subjectId];
    if (!subject || !chapterMeta || chapterMeta.subject !== subjectId) {
      return { el: h("div", { class: "page" }, ui.emptyState({ icon: "compass", title: "没有找到这个章节", text: "链接可能已失效，回到学习页重新选择章节。", action: ui.linkBtn("#/learn", "浏览全部章节", "btn-primary", "book") })) };
    }
    const ch = learn && learn.chapters ? learn.chapters.filter(function (x) { return x.id === chapterId; })[0] : null;
    const svc = CCAA.services;
    const chIndex = subject.chapters.indexOf(subject.chapters.filter(function (c) { return c.id === chapterId; })[0]);
    const bank = (CCAA.BANK || {})[subjectId];
    const qs = (bank && bank.questions ? bank.questions : []).filter(function (q) { return q.chapter === chapterId; });
    const typeCounts = {};
    qs.forEach(function (q) { typeCounts[q.type] = (typeCounts[q.type] || 0) + 1; });
    const wrongHere = svc.wrongIds(subjectId).filter(function (id) { const q = qs.filter(function (x) { return x.id === id; })[0]; return !!q; }).length;

    ctx.setTitle(ch ? ch.title : chapterMeta.title);

    // 上一章 / 下一章（可跨科）
    const flat = [];
    CCAA.SUBJECTS.forEach(function (s) { s.chapters.forEach(function (c) { flat.push({ subject: s.id, id: c.id }); }); });
    const pos = flat.indexOf(flat.filter(function (x) { return x.subject === subjectId && x.id === chapterId; })[0]);
    const prev = pos > 0 ? flat[pos - 1] : null;
    const next = pos < flat.length - 1 ? flat[pos + 1] : null;

    const crumbs = h("nav", { class: "breadcrumb", "aria-label": "面包屑" },
      h("a", { href: "#/learn", text: "学习页" }),
      icon("chevron-right", 13),
      h("a", { href: "#/learn", text: subject.short }),
      icon("chevron-right", 13),
      h("span", { text: chapterMeta.title })
    );

    if (!ch) {
      return { el: h("div", { class: "page" }, crumbs, ui.emptyState({ icon: "doc", title: "本章讲义尚未加载", text: "题库与讲义数据可能未完整加载，请检查 data 目录下的讲解文件。", action: ui.linkBtn("#/learn", "返回学习页", "btn-primary", "book") })) };
    }

    const frag = h("div", { class: "page learn-page" }, crumbs);

    const hasSummary = !!ch.summary;
    const tocEntries = [
      { id: "sec-01", no: "01", title: "概念与框架" },
      { id: "sec-02", no: "02", title: "易混对比：把相近的词分开" },
      { id: "sec-03", no: "03", title: "放到软件研发里看" },
      { id: "sec-04", no: "04", title: "考场上最容易错在哪" }
    ];
    if (hasSummary) tocEntries.push({ id: "sec-05", no: "05", title: "一句话记住" });

    // 头图卡片（精简）
    const headerCard = h("header", { class: "learn-hero" },
      h("div", { class: "learn-hero-main" },
        h("div", { class: "today-meta" },
          ui.subjectChip(subjectId),
          h("span", { class: "chip", text: "大纲 " + chapterMeta.syllabus }),
          h("span", { class: "chip", text: "章节 " + (chIndex + 1) + " / " + subject.chapters.length }),
          h("span", { class: "chip", text: "约 20 分钟" })
        ),
        h("h1", { class: "learn-title", text: ch.title }),
        ch.objectives && ch.objectives.length ? h("div", { class: "objectives" },
          h("h2", { class: "objectives-title" }, icon("check-circle", 17), h("span", { text: "学完这一章，你能够" })),
          h("ul", {}, ch.objectives.map(function (o) { return h("li", {}, ui.emphasize(o)); }))
        ) : null
      )
    );
    frag.appendChild(headerCard);

    /* ───── 章节目录（桌面侧栏 + 手机折叠） ───── */
    const jumpTo = function (id, detailsEl) {
      const target = document.getElementById(id);
      if (detailsEl) detailsEl.open = false;
      if (!target) return;
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    function buildTocList(detailsEl) {
      const list = h("ul", { class: "toc-list" });
      tocEntries.forEach(function (t, i) {
        const btn = h("button", {
          type: "button", class: "toc-link",
          onclick: function () { jumpTo(t.id, detailsEl); }
        }, h("span", { class: "toc-no", text: t.no }), h("span", { text: t.title }));
        if (i === 0) btn.setAttribute("aria-current", "true");
        list.appendChild(h("li", {}, btn));
      });
      return list;
    }
    function buildTocPractice(detailsEl) {
      const label = qs.length ? "随堂练习 · " + qs.length + " 题" : "随堂练习";
      return h("button", { type: "button", class: "toc-link is-practice", onclick: function () { jumpTo("sec-practice", detailsEl); } },
        h("span", { class: "toc-no", text: "练" }), h("span", { text: label }));
    }

    const tocAside = h("aside", { class: "learn-toc", "aria-label": "本章目录" },
      h("p", { class: "toc-kicker", text: "本章目录" }),
      buildTocList(null),
      h("div", { class: "toc-sep" }),
      buildTocPractice(null),
      h("a", { class: "toc-back-link", href: "#/learn" }, icon("arrow-left", 14), h("span", { text: "全部章节" }))
    );

    const mobileDetails = h("details", { class: "learn-toc-mobile" },
      h("summary", {}, icon("list", 17), h("span", { text: "本章目录 · 共 " + (tocEntries.length + 1) + " 节" }))
    );
    mobileDetails.appendChild(h("div", { class: "toc-mobile-body" }, buildTocList(mobileDetails), buildTocPractice(mobileDetails)));

    /* ───── 阅读正文 ───── */
    const article = h("article", { class: "learn-article card" });

    function section(title, no, children, cls) {
      return h("section", { class: "article-section " + (cls || ""), id: "sec-" + no },
        h("h2", { class: "article-title" }, h("span", { class: "article-no", text: no }), h("span", { text: title })),
        children
      );
    }

    // 一、概念与框架
    article.appendChild(section("概念与框架", "01",
      h("div", { class: "prose" }, (ch.definition || []).map(function (p) { return h("p", {}, ui.emphasize(p)); }))
    ));

    // 二、易混对比
    article.appendChild(section("易混对比：把相近的词分开", "02",
      h("div", { class: "diff-grid" }, (ch.differences || []).map(function (d) {
        return h("div", { class: "diff-card" },
          h("h3", { class: "diff-title", text: d.title }),
          h("p", { class: "diff-text" }, ui.emphasize(d.text))
        );
      }))
    ));

    // 三、软件研发中的例子
    article.appendChild(section("放到软件研发里看", "03",
      h("div", { class: "example-box" },
        h("span", { class: "example-icon" }, icon("bulb", 22)),
        h("div", { class: "example-body" },
          h("span", { class: "example-label", text: "研发场景" }),
          h("p", { class: "example-text" }, ui.emphasize(ch.example))
        )
      )
    ));

    // 四、易错点
    article.appendChild(section("考场上最容易错在哪", "04",
      h("ul", { class: "pitfall-list" }, (ch.pitfalls || []).map(function (p) {
        return h("li", {}, h("span", { class: "pitfall-icon" }, icon("alert", 17)), h("span", {}, ui.emphasize(p)));
      }))
    ));

    // 五、一句话记住
    if (hasSummary) {
      article.appendChild(section("一句话记住", "05",
        h("blockquote", { class: "summary-quote" }, icon("bulb", 19), h("p", {}, ui.emphasize(ch.summary)))
      ));
    }

    /* ───── 随堂练习 ───── */
    const practiceCard = h("section", { class: "card card-pad practice-panel", id: "sec-practice", "aria-labelledby": "practice-title" },
      h("div", { class: "section-head" },
        h("div", {},
          h("p", { class: "eyebrow", text: "随堂练习" }),
          h("h2", { class: "section-title", id: "practice-title", text: "趁热练一组，反馈马上看" })
        ),
        h("span", { class: "muted-text", text: "本章题库 " + qs.length + " 题" })
      )
    );
    if (!qs.length) {
      practiceCard.appendChild(h("p", { class: "muted-text", text: "本章题目还在准备中，可先做本科混合练习。" }));
    } else {
      const btns = h("div", { class: "practice-buttons" });
      btns.appendChild(h("a", { class: "btn btn-primary", href: L.practiceHref({ mode: "smart", subject: subjectId, chapters: [chapterId], count: Math.min(10, qs.length), order: "smart" }) }, icon("play", 17), h("span", { text: "混合练习 · 抽 " + Math.min(10, qs.length) + " 题" })));
      ["single", "multi", "judge", "essay", "case", "integrated"].forEach(function (t) {
        if (!typeCounts[t]) return;
        btns.appendChild(h("a", { class: "btn btn-ghost", href: L.practiceHref({ mode: "smart", subject: subjectId, chapters: [chapterId], types: [t], count: Math.min(10, typeCounts[t]), order: "smart" }) },
          h("span", { text: (CCAA.TYPES[t] || {}).label + " · " + typeCounts[t] + " 题" })));
      });
      if (wrongHere > 0) {
        btns.appendChild(h("a", { class: "btn btn-soft", href: L.practiceHref({ mode: "wrong", subject: subjectId, chapters: [chapterId] }) }, icon("refresh", 16), h("span", { text: "重练本章错题 · " + wrongHere + " 题" })));
      }
      practiceCard.appendChild(btns);
      practiceCard.appendChild(h("p", { class: "practice-note", text: "单选、判断点选即判；多选需全对才得分；问答题与案例题对照参考要点自评，自评未掌握会进入错题本。" }));
    }

    /* ───── 上一章 / 下一章 ───── */
    const pager = h("nav", { class: "chapter-pager", "aria-label": "章节切换" });
    if (prev) {
      const pch = CCAA.CHAPTER_MAP[prev.id];
      pager.appendChild(h("a", { class: "pager-card pager-prev", href: L.learnHref(prev.subject, prev.id) },
        icon("arrow-left", 18),
        h("div", {}, h("span", { class: "pager-label", text: "上一章 · " + (CCAA.SUBJECT_MAP[prev.subject] || {}).short }), h("strong", { text: pch.title }))
      ));
    } else pager.appendChild(h("span", { class: "pager-placeholder" }));
    if (next) {
      const nch = CCAA.CHAPTER_MAP[next.id];
      pager.appendChild(h("a", { class: "pager-card pager-next", href: L.learnHref(next.subject, next.id) },
        h("div", {}, h("span", { class: "pager-label", text: "下一章 · " + (CCAA.SUBJECT_MAP[next.subject] || {}).short }), h("strong", { text: nch.title })),
        icon("arrow-right", 18)
      ));
    } else pager.appendChild(h("span", { class: "pager-placeholder" }));

    const learnBody = h("div", { class: "learn-body" }, mobileDetails, article, practiceCard, pager);
    frag.appendChild(h("div", { class: "learn-layout" }, tocAside, learnBody));

    return { el: frag, title: ch.title };
  };
})();
