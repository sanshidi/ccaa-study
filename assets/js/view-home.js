/* 研习室 · 首页：今日任务 + 明确开始按钮 + 课程进度 + 近期记录 */
(function () {
  "use strict";
  const CCAA = (globalThis.CCAA = globalThis.CCAA || {});
  const ui = CCAA.ui;
  const h = ui.h;
  const icon = ui.icon;
  const L = CCAA.links;
  CCAA.views = CCAA.views || {};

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
  function S() { return CCAA.services; }

  function weekLabel(cw) {
    if (cw.subject === "review") return "复盘冲刺";
    const s = CCAA.SUBJECT_MAP[cw.subject];
    return s ? s.name : "";
  }

  function examName(subject) {
    const s = CCAA.SUBJECT_MAP[subject];
    return s ? s.name : "模拟考试";
  }

  CCAA.views.home = function () {
    const course = CCAA.COURSE;
    const svc = CCAA.services;
    const sync = svc.syncExam();
    const active = sync.session;
    const expired = sync.expiredRecord;

    // 题库汇总（真实数据；题库尚未加载时显示 0 并给出提示）
    let totalQuestions = 0, paperCount = 0;
    CCAA.SUBJECTS.forEach(function (s) {
      const b = (CCAA.BANK || {})[s.id];
      if (b && Array.isArray(b.questions)) totalQuestions += b.questions.length;
      if (b && Array.isArray(b.paper) && b.paper.length) paperCount += 1;
    });

    const task = svc.todayTask();
    let pendingHref = "#/plan";
    if (!task.allDone) {
      const cw = task.courseWeek;
      if (task.item === "weekend") pendingHref = L.weekItemHref(cw, "weekend");
      else pendingHref = L.dayStartHref(cw, cw.days[task.itemIndex]);
    }

    /* ───── 首屏 Hero ───── */
    let ctaLabel = "开始今日学习", ctaHref = pendingHref, ctaIcon = "play";
    if (active) { ctaLabel = "继续未完成的考试"; ctaHref = "#/exam/run"; ctaIcon = "timer"; }
    else if (task.allDone) { ctaLabel = "去整卷模拟"; ctaHref = "#/exam"; ctaIcon = "timer"; }

    const hero = h("section", { class: "hero" },
      h("div", { class: "hero-copy" },
        h("p", { class: "hero-eyebrow" }, icon("target", 16), h("span", { text: "研习室 · CCAA 五科备考" })),
        h("h1", { class: "hero-title" },
          "把五门课，", h("br"), "读成", h("span", { class: "hl", text: "一条清晰的路线" })
        ),
        h("p", { class: "hero-sub", text: "五科原创题库、16 周学习路线、整卷仿真与错题复盘。不必等准备好，从今天的学习任务开始，每天约 60 分钟。" }),
        h("div", { class: "hero-actions" },
          h("a", { class: "btn btn-primary btn-lg", href: ctaHref, id: "hero-cta" }, icon(ctaIcon, 19), h("span", { text: ctaLabel })),
          h("a", { class: "btn btn-ghost btn-lg", href: "#/plan" }, h("span", { text: "查看学习路线" }), icon("arrow-right", 18))
        ),
        h("ul", { class: "hero-facts" },
          h("li", {}, icon("layers", 17), h("span", { text: "五科 " + totalQuestions + " 道原创题 · 每科一份完整卷" })),
          h("li", {}, icon("timer", 17), h("span", { text: "整卷 120 分钟 · 满分 100 · 70 分合格" })),
          h("li", {}, icon("shield", 17), h("span", { text: "数据只存本机 · 无账号 · 无追踪" }))
        )
      ),
      h("div", { class: "hero-art-wrap" }, ui.heroArt())
    );

    const frag = h("div", { class: "page home-page" }, hero);

    /* ───── 提示：进行中 / 刚超时 ───── */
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

    /* ───── 今日任务 ───── */
    const today = h("section", { class: "today card", "aria-labelledby": "today-title" });
    if (task.allDone) {
      today.appendChild(h("div", { class: "today-head" },
        h("div", {},
          h("p", { class: "eyebrow", text: "今天的学习任务" }),
          h("h2", { class: "today-title", id: "today-title", text: "16 周路线已全部打卡" })
        ),
        h("span", { class: "pill pill-pass" }, icon("check-circle", 15), "全部完成")
      ));
      today.appendChild(h("p", { class: "today-desc", text: "整条路线已经走完。接下来用整卷模拟和错题本保持手感，把错题清零即可。" }));
      today.appendChild(h("div", { class: "today-actions" },
        h("a", { class: "btn btn-primary btn-lg", href: "#/exam" }, icon("timer", 19), h("span", { text: "去整卷模拟" })),
        h("a", { class: "btn btn-ghost", href: "#/wrong" }, icon("notebook", 18), h("span", { text: "打开错题本" })),
        h("a", { class: "btn btn-ghost", href: "#/plan" }, icon("map", 18), h("span", { text: "回看学习路线" }))
      ));
    } else {
      const cw = task.courseWeek;
      const isWeekend = task.item === "weekend";
      const subjShort = cw.subject === "review" ? "复盘冲刺" : (CCAA.SUBJECT_MAP[cw.subject] ? CCAA.SUBJECT_MAP[cw.subject].short : "");
      const day = isWeekend ? null : cw.days[task.itemIndex];
      const heading = isWeekend ? "周末整卷 · " + (cw.weekend.subject ? examName(cw.weekend.subject) : "自选薄弱科目") : "学习日 " + (task.itemIndex + 1) + " · " + day.title;

      today.appendChild(h("div", { class: "today-head" },
        h("div", { class: "today-head-main" },
          h("p", { class: "eyebrow", text: "今天的学习任务" }),
          h("h2", { class: "today-title", id: "today-title", text: heading }),
          h("div", { class: "today-meta" },
            ui.subjectChip(cw.subject === "review" ? null : cw.subject, cw.subject === "review" ? "复盘冲刺" : undefined),
            h("span", { class: "meta-item" }, icon("map", 15), h("span", { text: "第 " + cw.week + " 周 · " + cw.title })),
            isWeekend ? h("span", { class: "meta-item" }, icon("clock", 15), h("span", { text: "120 分钟" }))
                      : h("span", { class: "meta-item" }, icon("clock", 15), h("span", { text: "约 60 分钟 · 学习日 " + (task.itemIndex + 1) + " / 5" }))
          )
        ),
        h("div", { class: "today-progress" },
          h("span", { class: "today-progress-label", text: "本周进度 " + task.weekDone + " / 6" }),
          ui.progressBar(task.weekDone, 6, "progress-mint", "第 " + cw.week + " 周进度")
        )
      ));

      if (isWeekend) {
        today.appendChild(h("div", { class: "weekend-panel" },
          h("div", { class: "weekend-main" },
            h("p", { class: "weekend-note", text: cw.weekend.note }),
            h("ul", { class: "weekend-facts" },
              h("li", {}, icon("timer", 16), h("span", { text: "闭卷 120 分钟" })),
              h("li", {}, icon("award", 16), h("span", { text: "满分 100 · 70 分合格" })),
              h("li", {}, icon("target", 16), h("span", { text: "建议目标 80 分（非合格线）" }))
            )
          ),
          h("a", { class: "btn btn-primary btn-lg", href: L.weekItemHref(cw, "weekend") }, icon("play", 19), h("span", { text: cw.weekend.subject ? "进入整卷模拟" : "选择科目开始整卷" }))
        ));
      } else {
        const steps = [];
        // 1 理解 / 回看
        if (day.learn && day.learn.length) {
          const links = day.learn.map(function (cid, i) {
            const ch = CCAA.CHAPTER_MAP[cid];
            const subject = ch ? ch.subject : cw.subject;
            return h("a", { class: "step-link", href: L.learnHref(subject, cid) }, h("span", { text: ch ? ch.title : cid }), icon("chevron-right", 14));
          });
          steps.push({ no: "01", tone: "cobalt", label: "理解", min: 20, title: "读讲义：定义、区别、研发例子", body: links });
        } else {
          const reviewChs = (day.practice.chapters || []).slice(0, 3).map(function (cid) {
            const ch = CCAA.CHAPTER_MAP[cid];
            return ch ? h("a", { class: "step-link", href: L.learnHref(ch.subject, cid) }, h("span", { text: ch.title }), icon("chevron-right", 14)) : null;
          });
          steps.push({
            no: "01", tone: "cobalt", label: "回看", min: 20, title: "回看讲义要点与易混清单",
            body: reviewChs.length ? reviewChs : [h("a", { class: "step-link", href: "#/wrong" }, h("span", { text: "打开错题本回看" }), icon("chevron-right", 14))]
          });
        }
        // 2 做题
        const ps = practiceSummary(day.practice);
        steps.push({
          no: "02", tone: "mint", label: "做题", min: 25, title: ps.text,
          body: [h("a", { class: "step-link step-link-strong", href: L.dayPracticeHref(day) }, h("span", { text: ps.action }), icon("arrow-right", 15))]
        });
        // 3 回顾
        steps.push({
          no: "03", tone: "amber", label: "回顾", min: 15, title: "复盘错题与易混点",
          body: [h("p", { class: "step-text", text: day.review }), h("a", { class: "step-link", href: day.practice.mode === "wrong" ? "#/wrong" : "#/wrong" }, h("span", { text: "打开错题本" }), icon("chevron-right", 14))]
        });

        today.appendChild(h("div", { class: "today-steps" },
          steps.map(function (s) {
            return h("div", { class: "step-card step-" + s.tone },
              h("div", { class: "step-head" },
                h("span", { class: "step-no", text: s.no }),
                h("span", { class: "step-label", text: s.label }),
                h("span", { class: "step-min", text: s.min + " 分钟" })
              ),
              h("h3", { class: "step-title", text: s.title }),
              h("div", { class: "step-body" }, s.body)
            );
          })
        ));
      }

      today.appendChild(h("div", { class: "today-actions" },
        h("a", { class: "btn btn-primary btn-lg", href: pendingHref, id: "today-cta" }, icon("play", 19), h("span", { text: isWeekend ? (cw.weekend.subject ? "进入整卷模拟" : "选择科目开始整卷") : "开始今日学习" })),
        h("a", { class: "btn btn-ghost", href: "#/plan?week=" + cw.week }, icon("map", 18), h("span", { text: "查看本周安排" })),
        h("span", { class: "today-hint", text: "任务自动定位到第一个未完成的打卡项；可在学习路线中自由调整进度。" })
      ));
    }
    frag.appendChild(today);

    /* ───── 学 · 练 · 测 ───── */
    const flow = [
      { icon: "book", tone: "cobalt", title: "学", sub: "16 周学习路线", text: "每章都有定义、易混对比、软件研发例子和易错点，20 分钟读完一章。", href: "#/learn", link: "浏览全部章节" },
      { icon: "target", tone: "mint", title: "练", sub: "专项练习", text: "按科目、章节或题型抽题，提交即看解析；错题自动进本，答对自动移出。", href: "#/practice", link: "去专项练习" },
      { icon: "timer", tone: "amber", title: "测", sub: "模拟考试", text: "每科一份完整卷：绝对计时、答题卡、标记、刷新续考、超时自动交卷。", href: "#/exam", link: "查看五科整卷" }
    ];
    frag.appendChild(h("section", { class: "flow-grid", "aria-label": "学练测闭环" },
      flow.map(function (f) {
        return h("a", { class: "flow-card card", href: f.href },
          h("div", { class: "flow-top" },
            h("span", { class: "flow-icon flow-" + f.tone }, icon(f.icon, 22)),
            h("div", {}, h("h3", { class: "flow-title", text: f.sub }), h("p", { class: "flow-kicker", text: "学 · 练 · 测之「" + f.title + "」" }))
          ),
          h("p", { class: "flow-text", text: f.text }),
          h("span", { class: "flow-link" }, h("span", { text: f.link }), icon("arrow-right", 16))
        );
      })
    ));

    /* ───── 进度 + 近期记录 ───── */
    const weeksDone = svc.completedWeeks().length;
    const progressRows = CCAA.SUBJECTS.map(function (s) {
      const st = svc.subjectStats(s.id);
      const range = s.weeks.length > 1 ? "第 " + s.weeks[0] + "–" + s.weeks[s.weeks.length - 1] + " 周" : "第 " + s.weeks[0] + " 周";
      return h("div", { class: "subject-row" },
        h("div", { class: "subject-row-head" },
          h("span", { class: "subject-dot", style: { background: s.accent } }),
          h("div", { class: "subject-row-name" },
            h("strong", { text: s.name }),
            h("span", { class: "subject-row-range", text: range + " · 已练 " + st.seen + " / " + st.total + " 题" + (st.wrong ? " · 错题 " + st.wrong : "") })
          ),
          h("div", { class: "subject-row-side" },
            h("span", { class: "subject-row-weeks", text: "路线 " + st.weeksDone + "/" + st.weeksTotal + " 周" }),
            h("a", { class: "icon-link", href: "#/learn", "aria-label": "进入" + s.name + "学习页" }, icon("arrow-right", 17))
          )
        ),
        ui.progressBar(st.seen, st.total, st.seen > 0 ? "progress-cobalt" : "", s.name + " 练题覆盖")
      );
    });

    const recent = svc.recentRecords(5);
    const recentEl = h("div", { class: "recent-list" });
    if (!recent.length) {
      recentEl.appendChild(ui.emptyState({
        icon: "compass", title: "还没有学习记录",
        text: "完成今天的学习任务后，练习与模考记录会出现在这里。",
        action: h("a", { class: "btn btn-soft btn-sm", href: pendingHref }, h("span", { text: task.allDone ? "去整卷模拟" : "开始今日学习" }))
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

    frag.appendChild(h("div", { class: "home-columns" },
      h("section", { class: "card card-pad progress-card", "aria-labelledby": "progress-title" },
        h("div", { class: "section-head" },
          h("div", {},
            h("p", { class: "eyebrow", text: "课程进度" }),
            h("h2", { class: "section-title", id: "progress-title", text: "16 周，已完成 " + weeksDone + " 周" })
          ),
          h("a", { class: "text-link", href: "#/plan" }, h("span", { text: "学习路线" }), icon("arrow-right", 15))
        ),
        h("div", { class: "overall-progress" }, ui.progressBar(weeksDone, 16, "progress-navy", "16 周总进度")),
        h("div", { class: "subject-list" }, progressRows)
      ),
      h("section", { class: "card card-pad recent-card", "aria-labelledby": "recent-title" },
        h("div", { class: "section-head" },
          h("div", {},
            h("p", { class: "eyebrow", text: "近期记录" }),
            h("h2", { class: "section-title", id: "recent-title", text: "最近 5 条" })
          ),
          h("a", { class: "text-link", href: "#/history" }, h("span", { text: "全部记录" }), icon("arrow-right", 15))
        ),
        recentEl
      )
    ));

    return { el: frag };
  };
})();
