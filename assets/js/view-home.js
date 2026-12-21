/* 研习室 · 首页：学习概览 + 今日学习主卡（风景插画）+ 本周进度 + 五科课程清单 + 今日三步 / 快捷操作 + 近期记录 */
(function () {
  "use strict";
  const CCAA = (globalThis.CCAA = globalThis.CCAA || {});
  const ui = CCAA.ui;
  const h = ui.h;
  const icon = ui.icon;
  const L = CCAA.links;
  CCAA.views = CCAA.views || {};

  function S() { return CCAA.services; }

  function weekLabel(cw) {
    if (cw.subject === "review") return "复盘冲刺";
    const s = CCAA.SUBJECT_MAP[cw.subject];
    return s ? s.short : "";
  }

  function examName(subject) {
    const s = CCAA.SUBJECT_MAP[subject];
    return s ? s.name : "模拟考试";
  }

  function formatDate(d) {
    const wd = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
    return d.getFullYear() + "年" + (d.getMonth() + 1) + "月" + d.getDate() + "日 · " + wd[d.getDay()];
  }

  /** 今日练习摘要：显示真实可抽题量，题量不足时注明现有题数 */
  function practiceSummary(p) {
    const svc = S();
    const av = svc.practiceAvailability(p);
    const limitNote = av.requested > 0 && av.available > av.take ? "（现有 " + av.available + " 题）" : "";
    if (p.mode === "wrong") {
      const label = p.subject ? svc.subjectName(p.subject) + "错题本" : "全部错题本";
      if (av.fallback) {
        return { action: "开始练习", text: label + "暂无错题 · 自动改为智能练习 " + av.take + " 题" };
      }
      return { action: "开始重练", text: label + " · 本次重练 " + av.take + " 题" + limitNote + " · 答对自动移出" };
    }
    if (p.mode === "fav") {
      if (!av.available) return { action: "查看收藏", text: "还没有收藏的题目" };
      return { action: "开始重练", text: "收藏题目 · 本次重练 " + av.take + " 题" + limitNote };
    }
    const types = (p.types || []).map(function (t) { return (CCAA.TYPES[t] || {}).short || t; }).join(" / ");
    const chs = (p.chapters || []).map(function (id) { return CCAA.CHAPTER_MAP[id] ? CCAA.CHAPTER_MAP[id].title : id; });
    const shortNote = av.requested > 0 && av.available < av.requested ? "（可练 " + av.available + " 题）" : "";
    return { action: "开始练习", text: chs.join("、") + " · " + types + " · 抽 " + av.take + " 题" + shortNote };
  }

  CCAA.views.home = function () {
    const svc = CCAA.services;
    const sync = svc.syncExam();
    const active = sync.session;
    const expired = sync.expiredRecord;

    const task = svc.todayTask();
    const allDone = !!task.allDone;
    const cw = allDone ? (svc.courseWeek(CCAA.CONFIG.totalWeeks) || CCAA.COURSE.weeks[CCAA.COURSE.weeks.length - 1]) : task.courseWeek;
    const isWeekend = !allDone && task.item === "weekend";
    const day = !allDone && !isWeekend ? cw.days[task.itemIndex] : null;
    const weekDone = allDone ? 6 : task.weekDone;

    let pendingHref = "#/plan";
    if (!allDone) {
      if (isWeekend) pendingHref = L.weekItemHref(cw, "weekend");
      else pendingHref = L.dayStartHref(cw, cw.days[task.itemIndex]);
    }

    /* ───── 顶部：学习概览 + 真实日期 ───── */
    const weeksDone = svc.completedWeeks().length;
    let totalQuestions = 0;
    CCAA.SUBJECTS.forEach(function (s) {
      const b = (CCAA.BANK || {})[s.id];
      if (b && Array.isArray(b.questions)) totalQuestions += b.questions.length;
    });

    const frag = h("div", { class: "page home-page" },
      h("header", { class: "home-head" },
        h("div", { class: "home-head-main" },
          h("h1", { class: "home-title", text: "学习概览" }),
          h("p", { class: "home-head-sub", text: "16 周学习路线 · 已完成 " + weeksDone + " 周 · 五科 " + totalQuestions + " 道原创题" })
        ),
        h("p", { class: "home-date", text: formatDate(new Date()) })
      )
    );

    /* ───── 提示：考试进行中 / 刚超时自动交卷 ───── */
    if (active) {
      const subj = CCAA.SUBJECT_MAP[active.subject];
      const remain = Math.max(0, Math.round((active.endAt - Date.now()) / 1000));
      const mm = Math.floor(remain / 60), ss = remain % 60;
      frag.appendChild(h("div", { class: "notice notice-live" },
        h("span", { class: "notice-icon" }, icon("timer", 20)),
        h("div", { class: "notice-main" },
          h("strong", { text: "模拟考试进行中" }),
          h("span", { text: (subj ? subj.name : "考试") + " · 剩余约 " + mm + " 分 " + ss + " 秒（计时按绝对时间进行，不会暂停）" })
        ),
        h("a", { class: "btn btn-primary btn-sm", href: "#/exam/run" }, icon("play", 16), h("span", { text: "继续考试" }))
      ));
    }
    if (expired) {
      const subj = CCAA.SUBJECT_MAP[expired.subject];
      frag.appendChild(h("div", { class: "notice notice-warn" },
        h("span", { class: "notice-icon" }, icon("alert", 20)),
        h("div", { class: "notice-main" },
          h("strong", { text: "上一场模拟考试已超时自动交卷" }),
          h("span", { text: (subj ? subj.name : "考试") + " · 客观题已自动评分，主观题请到结果页对照要点自评。" })
        ),
        h("a", { class: "btn btn-soft btn-sm", href: "#/exam/result?id=" + encodeURIComponent(expired.id) }, h("span", { text: "查看成绩与自评" }))
      ));
    }

    /* ───── 第一行：今日学习主卡（68%） + 本周进度卡（32%） ───── */
    let ctaLabel = "开始今日学习", ctaIcon = "play";
    if (active) { ctaLabel = "继续未完成的考试"; ctaIcon = "timer"; }
    else if (allDone) { ctaLabel = "去整卷模拟"; ctaIcon = "timer"; }
    const ctaHref = active ? "#/exam/run" : pendingHref;

    let heading;
    if (allDone) heading = "16 周路线已全部打卡";
    else if (isWeekend) heading = "周末整卷 · " + (cw.weekend.subject ? examName(cw.weekend.subject) : "自选薄弱科目");
    else heading = "学习日 " + (task.itemIndex + 1) + " · " + day.title;

    let secondHref, secondLabel, secondIcon;
    if (allDone) { secondHref = "#/wrong"; secondLabel = "打开错题本"; secondIcon = "notebook"; }
    else if (isWeekend) {
      secondHref = cw.weekend.subject ? "#/exam/intro?subject=" + encodeURIComponent(cw.weekend.subject) : "#/exam";
      secondLabel = "查看考前说明"; secondIcon = "doc";
    } else { secondHref = L.dayPracticeHref(day); secondLabel = "章节练习"; secondIcon = "target"; }

    const todayMeta = h("div", { class: "today-meta" });
    if (allDone) {
      todayMeta.appendChild(h("span", { class: "pill pill-pass" }, icon("check-circle", 14), "全部完成"));
      todayMeta.appendChild(h("span", { class: "meta-item" }, icon("map", 15), h("span", { text: "16 周 · 共 " + CCAA.CONFIG.totalWeeks + " 周" })));
    } else {
      todayMeta.appendChild(cw.subject === "review" ? ui.subjectChip(null, "复盘冲刺") : ui.subjectChip(cw.subject));
      todayMeta.appendChild(h("span", { class: "meta-item" }, icon("map", 15), h("span", { text: "第 " + cw.week + " 周 · " + weekLabel(cw) })));
      todayMeta.appendChild(isWeekend
        ? h("span", { class: "meta-item" }, icon("clock", 15), h("span", { text: "120 分钟" }))
        : h("span", { class: "meta-item" }, icon("clock", 15), h("span", { text: "约 60 分钟 · 学习日 " + (task.itemIndex + 1) + " / 5" }))
      );
    }

    const todayCard = h("section", { class: "today-card", "aria-labelledby": "today-title" },
      h("div", { class: "today-card-main" },
        h("p", { class: "today-kicker" }, icon("target", 15), h("span", { text: allDone ? "今日学习 · 全部完成" : (isWeekend ? "今日学习 · 周末整卷" : "今日学习 · 第 " + cw.week + " 周") })),
        h("h2", { class: "today-title", id: "today-title", text: heading }),
        todayMeta,
        allDone ? h("p", { class: "today-desc", text: "整条路线已经走完。用整卷模拟和错题本保持手感，把错题清零即可。" }) : null,
        h("div", { class: "today-actions" },
          h("a", { class: "btn btn-primary btn-lg", id: "hero-cta", href: ctaHref }, icon(ctaIcon, 19), h("span", { text: ctaLabel })),
          h("a", { class: "btn btn-ghost btn-lg today-secondary", href: secondHref }, icon(secondIcon, 18), h("span", { text: secondLabel }))
        )
      ),
      ui.landscapeArt()
    );

    /* 本周进度卡：精细进度环 + 6 次打卡状态 + 路线入口 */
    const dayItems = [
      { key: "d1", label: "D1", title: "学习日 1" },
      { key: "d2", label: "D2", title: "学习日 2" },
      { key: "d3", label: "D3", title: "学习日 3" },
      { key: "d4", label: "D4", title: "学习日 4" },
      { key: "d5", label: "D5", title: "学习日 5" },
      { key: "weekend", label: "卷", title: "周末整卷" }
    ];
    const checks = h("div", { class: "week-checks", role: "list", "aria-label": "本周 6 次打卡状态" },
      dayItems.map(function (it) {
        const done = allDone || svc.isWeekItemDone(cw.week, it.key);
        const current = !allDone && !done && task.item === it.key;
        const state = done ? " · 已完成" : (current ? " · 今日任务" : " · 待完成");
        return h("span", {
          class: "week-check " + (done ? "is-done" : (current ? "is-current" : "is-todo")),
          role: "listitem",
          title: it.title + state,
          "aria-label": it.title + state
        }, done ? icon("check", 15) : h("span", { text: it.label }));
      })
    );
    const deg = Math.round((weekDone / 6) * 360);
    const ring = h("div", {
      class: "wp-ring", role: "img", "aria-label": "本周打卡 " + weekDone + " / 6",
      style: { background: "conic-gradient(var(--indigo) 0deg, #7b86f4 " + deg + "deg, #e9edf5 " + deg + "deg)" }
    }, h("div", { class: "wp-ring-inner" }, h("strong", { text: String(weekDone) }), h("span", { text: "/ 6" })));

    const wpCard = h("aside", { class: "week-progress-card", "aria-labelledby": "week-progress-title" },
      h("div", { class: "wp-head" },
        h("div", {},
          h("p", { class: "eyebrow", text: "本周进度" }),
          h("h2", { class: "wp-title", id: "week-progress-title", text: "第 " + cw.week + " 周 · " + weekLabel(cw) })
        ),
        h("span", { class: "wp-tag", text: weekDone >= 6 ? "已全部打卡" : "进行中" })
      ),
      h("div", { class: "wp-body" },
        ring,
        h("div", { class: "wp-info" },
          h("strong", { text: weekDone >= 6 ? "本周 6 项已全部打卡" : "已完成 " + weekDone + " 项 · 还剩 " + (6 - weekDone) + " 项" }),
          h("span", { text: "每天约 60 分钟，周末整卷 120 分钟" })
        )
      ),
      checks,
      h("div", { class: "wp-foot" },
        h("a", { class: "wp-link", href: "#/plan?week=" + cw.week }, h("span", { text: "查看第 " + cw.week + " 周学习路线" }), icon("arrow-right", 15))
      )
    );

    frag.appendChild(h("div", { class: "home-overview" }, todayCard, wpCard));

    /* ───── 今日三步 ───── */
    const stepsEl = h("div", { class: "today-steps" });
    let stepsSub = "";
    if (allDone) {
      stepsEl.appendChild(h("p", { class: "muted-text", text: "16 周路线已经走完。建议每周做一份整卷保持手感，并把错题本清到 0。" }));
      stepsEl.appendChild(h("a", { class: "text-link", href: "#/plan" }, h("span", { text: "回看整条学习路线" }), icon("arrow-right", 15)));
    } else if (isWeekend) {
      stepsSub = "约 120 分钟";
      stepsEl.appendChild(h("p", { class: "weekend-note", text: cw.weekend.note }));
      stepsEl.appendChild(h("ul", { class: "weekend-facts" },
        h("li", {}, icon("timer", 15), h("span", { text: "闭卷 120 分钟" })),
        h("li", {}, icon("award", 15), h("span", { text: "满分 100 · 70 分合格" })),
        h("li", {}, icon("target", 15), h("span", { text: "建议目标 80 分（非合格线）" }))
      ));
      const weekChs = [];
      (cw.days || []).forEach(function (d) { (d.learn || []).forEach(function (cid) { if (weekChs.indexOf(cid) === -1) weekChs.push(cid); }); });
      const lookLinks = weekChs.slice(0, 3).map(function (cid) {
        const ch = CCAA.CHAPTER_MAP[cid];
        return ch ? h("a", { class: "step-link", href: L.learnHref(ch.subject, cid) }, h("span", { text: ch.title }), icon("chevron-right", 14)) : null;
      });
      stepsEl.appendChild(h("div", { class: "step-card step-cobalt" },
        h("div", { class: "step-head" }, h("span", { class: "step-no", text: "01" }), h("span", { class: "step-label", text: "回看" }), h("span", { class: "step-min", text: "20 分钟" })),
        h("h3", { class: "step-title", text: "快速回看本周讲义要点与易混清单" }),
        h("div", { class: "step-body" }, lookLinks.length ? lookLinks : [h("a", { class: "step-link", href: "#/learn" }, h("span", { text: "打开全部章节讲义" }), icon("chevron-right", 14))])
      ));
      const introHref = cw.weekend.subject ? "#/exam/intro?subject=" + encodeURIComponent(cw.weekend.subject) : "#/exam";
      stepsEl.appendChild(h("div", { class: "step-card step-mint" },
        h("div", { class: "step-head" }, h("span", { class: "step-no", text: "02" }), h("span", { class: "step-label", text: "整卷" }), h("span", { class: "step-min", text: "90 分钟" })),
        h("h3", { class: "step-title", text: "整卷模拟 · " + (cw.weekend.subject ? examName(cw.weekend.subject) : "自选科目") + " · 闭卷 120 分钟" }),
        h("div", { class: "step-body" },
          h("p", { class: "step-text", text: "依据整卷蓝图组卷，满分 100 分，70 分合格；交卷后可逐题自评复盘。" }),
          h("a", { class: "step-link step-link-strong", href: introHref }, h("span", { text: "查看考前说明" }), icon("arrow-right", 15))
        )
      ));
      stepsEl.appendChild(h("div", { class: "step-card step-amber" },
        h("div", { class: "step-head" }, h("span", { class: "step-no", text: "03" }), h("span", { class: "step-label", text: "回顾" }), h("span", { class: "step-min", text: "10 分钟" })),
        h("h3", { class: "step-title", text: "对照要点自评，把错题与易混点收进错题本" }),
        h("div", { class: "step-body" }, h("a", { class: "step-link", href: "#/wrong" }, h("span", { text: "打开错题本" }), icon("chevron-right", 14)))
      ));
    } else {
      stepsSub = "约 60 分钟";
      // 01 理解
      if (day.learn && day.learn.length) {
        const links = day.learn.map(function (cid) {
          const ch = CCAA.CHAPTER_MAP[cid];
          const subject = ch ? ch.subject : cw.subject;
          return h("a", { class: "step-link", href: L.learnHref(subject, cid) }, h("span", { text: ch ? ch.title : cid }), icon("chevron-right", 14));
        });
        stepsEl.appendChild(h("div", { class: "step-card step-cobalt" },
          h("div", { class: "step-head" }, h("span", { class: "step-no", text: "01" }), h("span", { class: "step-label", text: "理解" }), h("span", { class: "step-min", text: "20 分钟" })),
          h("h3", { class: "step-title", text: "读讲义：定义、区别、研发例子" }),
          h("div", { class: "step-body" }, links)
        ));
      } else {
        const reviewChs = (day.practice.chapters || []).slice(0, 3).map(function (cid) {
          const ch = CCAA.CHAPTER_MAP[cid];
          return ch ? h("a", { class: "step-link", href: L.learnHref(ch.subject, cid) }, h("span", { text: ch.title }), icon("chevron-right", 14)) : null;
        });
        stepsEl.appendChild(h("div", { class: "step-card step-cobalt" },
          h("div", { class: "step-head" }, h("span", { class: "step-no", text: "01" }), h("span", { class: "step-label", text: "回看" }), h("span", { class: "step-min", text: "20 分钟" })),
          h("h3", { class: "step-title", text: "回看讲义要点与易混清单" }),
          h("div", { class: "step-body" }, reviewChs.length ? reviewChs : [h("a", { class: "step-link", href: "#/wrong" }, h("span", { text: "打开错题本回看" }), icon("chevron-right", 14))])
        ));
      }
      // 02 做题
      const ps = practiceSummary(day.practice);
      stepsEl.appendChild(h("div", { class: "step-card step-mint" },
        h("div", { class: "step-head" }, h("span", { class: "step-no", text: "02" }), h("span", { class: "step-label", text: "做题" }), h("span", { class: "step-min", text: "25 分钟" })),
        h("h3", { class: "step-title", text: ps.text }),
        h("div", { class: "step-body" }, h("a", { class: "step-link step-link-strong", href: L.dayPracticeHref(day) }, h("span", { text: ps.action }), icon("arrow-right", 15)))
      ));
      // 03 回顾
      stepsEl.appendChild(h("div", { class: "step-card step-amber" },
        h("div", { class: "step-head" }, h("span", { class: "step-no", text: "03" }), h("span", { class: "step-label", text: "回顾" }), h("span", { class: "step-min", text: "15 分钟" })),
        h("h3", { class: "step-title", text: "复盘错题与易混点" }),
        h("div", { class: "step-body" },
          h("p", { class: "step-text", text: day.review }),
          h("a", { class: "step-link", href: "#/wrong" }, h("span", { text: "打开错题本" }), icon("chevron-right", 14))
        )
      ));
    }

    const stepsCard = h("section", { class: "steps-card card", "aria-labelledby": "steps-title" },
      h("div", { class: "section-head" },
        h("div", {},
          h("p", { class: "eyebrow", text: "今日任务" }),
          h("h2", { class: "section-title", id: "steps-title", text: allDone ? "路线已走完" : (isWeekend ? "周末整卷安排" : "三步走完今天") })
        ),
        stepsSub ? h("span", { class: "muted-text", text: stepsSub }) : null
      ),
      stepsEl
    );

    /* ───── 复盘与快捷操作 ───── */
    const wrongN = svc.wrongCount();
    const drillN = svc.drillNeed ? svc.drillNeed() : 2;
    const quickItems = [
      { href: "#/wrong", icon: "notebook", title: "错题本", text: wrongN ? "错题 " + wrongN + " 题 · 答对移出" : "暂无错题 · 保持手感" },
      { href: wrongN ? "#/practice/run?mode=drill" : "#/wrong", icon: "refresh", title: "错题复刷", text: wrongN ? "连对 " + drillN + " 次移出 · 现有 " + wrongN + " 题" : "先攒几道错题再复刷" },
      { href: "#/practice", icon: "target", title: "常考题型", text: "按本站作答与答错热度排序" },
      { href: "#/data", icon: "download", title: "数据备份", text: "导出 / 导入本机学习记录" }
    ];
    const quickCard = h("section", { class: "quick-card-home card", "aria-labelledby": "quick-title" },
      h("div", { class: "section-head" },
        h("div", {},
          h("p", { class: "eyebrow", text: "复盘与快捷" }),
          h("h2", { class: "section-title", id: "quick-title", text: "错题和手感，随时照看" })
        )
      ),
      h("div", { class: "quick-links" }, quickItems.map(function (it) {
        return h("a", { class: "quick-link", href: it.href },
          h("span", { class: "quick-link-icon" }, icon(it.icon, 17)),
          h("span", { class: "quick-link-text" }, h("strong", { text: it.title }), h("span", { text: it.text }))
        );
      }))
    );

    /* ───── 第二行：五科课程清单（左） + 今日三步 / 快捷操作（右） ───── */
    const courseRows = CCAA.SUBJECTS.map(function (s) {
      const st = svc.subjectStats(s.id);
      const range = s.weeks.length > 1 ? "第 " + s.weeks[0] + "–" + s.weeks[s.weeks.length - 1] + " 周" : "第 " + s.weeks[0] + " 周";
      const row = h("a", { class: "course-row", href: "#/learn/" + s.id, "aria-label": "进入" + s.name + "讲义" },
        h("span", { class: "course-icon" }, ui.subjectIcon(s.id, 38)),
        h("div", { class: "course-main" },
          h("div", { class: "course-top" },
            h("strong", { class: "course-name", text: s.name }),
            h("span", { class: "course-tag", text: s.tagline })
          ),
          h("div", { class: "course-meta", text: s.chapters.length + " 章 · 题库 " + st.total + " 题 · " + range + " · 路线 " + st.weeksDone + "/" + st.weeksTotal + " 周" + (st.wrong ? " · 错题 " + st.wrong : "") }),
          h("div", { class: "course-progress" },
            ui.progressBar(st.seen, st.total, "progress-cobalt", s.name + " 练题覆盖"),
            h("span", { class: "course-pct", text: "已练 " + st.seen + "/" + st.total + " 题" })
          )
        ),
        h("span", { class: "course-go", "aria-hidden": "true" }, icon("arrow-right", 17))
      );
      row.style.setProperty("--accent", s.accent);
      return row;
    });
    const coursesCard = h("section", { class: "courses-card card", "aria-labelledby": "courses-title" },
      h("div", { class: "section-head" },
        h("div", {},
          h("p", { class: "eyebrow", text: "五科课程" }),
          h("h2", { class: "section-title", id: "courses-title", text: "按科目看章节、题量与真实进度" })
        ),
        h("a", { class: "text-link", href: "#/learn" }, h("span", { text: "全部讲义" }), icon("arrow-right", 15))
      ),
      h("div", { class: "course-list" }, courseRows)
    );

    frag.appendChild(h("div", { class: "home-cols" },
      coursesCard,
      h("div", { class: "home-side" }, stepsCard, quickCard)
    ));

    /* ───── 近期记录 ───── */
    const recent = svc.recentRecords(5);
    const recentEl = h("div", { class: "recent-list" });
    if (!recent.length) {
      recentEl.appendChild(ui.emptyState({
        icon: "compass", title: "还没有学习记录",
        text: "完成今天的学习任务后，练习与模考记录会出现在这里。",
        action: h("a", { class: "btn btn-soft btn-sm", href: pendingHref }, h("span", { text: allDone ? "去整卷模拟" : "开始今日学习" }))
      }));
    } else {
      recent.forEach(function (r) {
        if (r.type === "exam") {
          const subj = CCAA.SUBJECT_MAP[r.record.subject];
          const g = r.grade;
          recentEl.appendChild(h("a", { class: "recent-item", href: "#/exam/result?id=" + encodeURIComponent(r.record.id) },
            h("span", { class: "recent-icon recent-exam" }, icon("timer", 18)),
            h("div", { class: "recent-main" },
              h("strong", { text: (subj ? subj.name : "模拟考试") + " · 整卷" }),
              h("span", { text: CCAA.engine.formatDateTime(r.at) + " · 用时 " + CCAA.engine.formatDuration(r.record.durationMs) + (r.record.autoSubmitted ? " · 超时自动交卷" : "") })
            ),
            h("div", { class: "recent-side" },
              h("span", { class: "recent-score", text: g.subjective.allAssessed ? g.total + " 分" : "客观 " + g.objective.total + " 分" }),
              ui.passPill(g.pass)
            )
          ));
        } else {
          const a = r.activity;
          const subj = a.subject ? CCAA.SUBJECT_MAP[a.subject] : null;
          const acc = a.total > 0 ? Math.round((a.correct / a.total) * 100) : 0;
          recentEl.appendChild(h("a", { class: "recent-item", href: "#/practice" },
            h("span", { class: "recent-icon recent-practice" }, icon("target", 18)),
            h("div", { class: "recent-main" },
              h("strong", { text: "专项练习 · " + (subj ? subj.name : "综合") + " · " + (a.title || "") }),
              h("span", { text: CCAA.engine.formatDateTime(a.at) + " · 作答 " + a.total + " 题 · 正确率 " + acc + "%" })
            ),
            h("div", { class: "recent-side" },
              h("span", { class: "recent-score", text: a.correct + " / " + a.total })
            )
          ));
        }
      });
    }
    frag.appendChild(h("section", { class: "recent-card card", "aria-labelledby": "recent-title" },
      h("div", { class: "section-head" },
        h("div", {},
          h("p", { class: "eyebrow", text: "近期记录" }),
          h("h2", { class: "section-title", id: "recent-title", text: "最近 5 条" })
        ),
        h("a", { class: "text-link", href: "#/history" }, h("span", { text: "全部记录" }), icon("arrow-right", 15))
      ),
      recentEl
    ));

    return { el: frag };
  };
})();
