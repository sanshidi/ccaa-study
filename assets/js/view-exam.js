/* 研习室 · 模拟考试：选科 / 考前说明 / 计时答题 / 成绩与主观题自评 / 历史记录 */
(function () {
  "use strict";
  const CCAA = (globalThis.CCAA = globalThis.CCAA || {});
  const ui = CCAA.ui;
  const h = ui.h;
  const icon = ui.icon;
  const L = CCAA.links;
  const E = CCAA.engine;
  CCAA.views = CCAA.views || {};

  function bankOf(subject) { return (CCAA.BANK || {})[subject] || null; }
  function subjectName(subject) { const s = CCAA.SUBJECT_MAP[subject]; return s ? s.name : "模拟考试"; }
  function blueprintText(subject) {
    return subject.blueprint.map(function (b) {
      const t = CCAA.TYPES[b.type] || { short: b.type };
      return t.short + " " + b.count + "×" + b.score;
    }).join(" · ");
  }
  function examsOf(subject) {
    return CCAA.services.listExams().filter(function (r) { return !subject || r.subject === subject; });
  }
  function bestScore(records) {
    let best = null;
    records.forEach(function (r) {
      const g = CCAA.services.gradeExam(r);
      if (g.subjective.allAssessed && (best === null || g.total > best)) best = g.total;
    });
    return best;
  }

  /* ───────────────────────── 考试首页 ───────────────────────── */

  CCAA.views.examHome = function () {
    const svc = CCAA.services;
    const sync = svc.syncExam();
    const active = sync.session;
    const expired = sync.expiredRecord;

    const frag = h("div", { class: "page exam-home" },
      ui.pageHead({
        eyebrow: "模拟考试 · 整卷仿真",
        title: "像正式考试一样，完整做一套卷",
        desc: "每科 5 套固定卷（共 25 套），题型与分值按大纲，卷与卷之间题目不重复：闭卷 120 分钟、满分 100 分、70 分合格。选一套开始，绝对时间计时、答题卡跳转、标记、刷新续考、超时自动交卷；交卷后逐题复盘，主观题对照要点自评。",
        actions: [ui.linkBtn("#/history", "考试记录", "btn-ghost", "list")]
      })
    );

    if (active) {
      frag.appendChild(h("div", { class: "notice notice-live" },
        h("span", { class: "notice-icon" }, icon("timer", 20)),
        h("div", { class: "notice-main" },
          h("strong", { text: "你有进行中的考试：" + subjectName(active.subject) }),
          h("span", { text: "开始于 " + E.formatDateTime(active.startedAt) + "，截止 " + E.formatDateTime(active.endAt) + "。计时按绝对时间进行，刷新或关闭页面后仍可继续，但剩余时间不会暂停。" })
        ),
        h("a", { class: "btn btn-primary btn-sm", href: "#/exam/run" }, icon("play", 16), h("span", { text: "继续考试" }))
      ));
    }
    if (expired) {
      frag.appendChild(h("div", { class: "notice notice-warn" },
        h("span", { class: "notice-icon" }, icon("alert", 20)),
        h("div", { class: "notice-main" },
          h("strong", { text: "上一场考试已超时自动交卷" }),
          h("span", { text: subjectName(expired.subject) + " · 主观题请到结果页对照参考要点自评。" })
        ),
        h("a", { class: "btn btn-soft btn-sm", href: "#/exam/result?id=" + encodeURIComponent(expired.id) }, h("span", { text: "查看成绩与自评" }))
      ));
    }

    // 考试说明条
    frag.appendChild(h("div", { class: "exam-facts" },
      h("div", { class: "exam-fact" }, icon("clock", 20), h("strong", { text: "120 分钟" }), h("span", { text: "闭卷 · 绝对计时" })),
      h("div", { class: "exam-fact" }, icon("award", 20), h("strong", { text: "满分 100" }), h("span", { text: "整卷分值合计 100" })),
      h("div", { class: "exam-fact" }, icon("check-circle", 20), h("strong", { text: "70 分合格" }), h("span", { text: "含 70 分" })),
      h("div", { class: "exam-fact" }, icon("target", 20), h("strong", { text: "建议 80 分" }), h("span", { text: "复习目标，非合格线" }))
    ));

    // 科目卡片
    const list = h("div", { class: "exam-subjects" });
    CCAA.SUBJECTS.forEach(function (s) {
      const bank = bankOf(s.id);
      const allPapers = svc.papersOf(s.id);
      const ready = !!(bank && bank.questions && allPapers.length && allPapers[0].questions.length);
      const records = examsOf(s.id);
      const best = bestScore(records);
      const last = records[0];
      const lastGrade = last ? svc.gradeExam(last) : null;
      const card = h("article", { class: "exam-subject card" });
      const accentBar = h("span", { class: "exam-subject-bar", style: { background: s.accent } });
      card.appendChild(accentBar);
      card.appendChild(h("div", { class: "exam-subject-head" },
        h("div", { class: "exam-subject-title" },
          h("span", { class: "subject-dot", style: { background: s.accent } }),
          h("div", {},
            h("h2", { class: "exam-subject-name", text: s.name }),
            h("p", { class: "exam-subject-meta", text: s.outlineNo + " · 固定卷 " + allPapers.length + " 套 × " + (ready ? allPapers[0].questions.length : s.totalQuestions) + " 题 · " + blueprintText(s) })
          )
        ),
        h("span", { class: "chip", text: s.weeks[0] + (s.weeks.length > 1 ? "–" + s.weeks[s.weeks.length - 1] : "") + " 周" })
      ));
      card.appendChild(h("p", { class: "exam-subject-blurb", text: s.blurb }));
      card.appendChild(h("div", { class: "exam-subject-hist" },
        h("span", {}, icon("list", 15), h("span", { text: records.length ? "已考 " + records.length + " 次" : "还没有考试记录" })),
        best !== null ? h("span", {}, icon("award", 15), h("span", { text: "历史最好 " + best + " 分" })) : null,
        lastGrade ? h("span", {}, h("span", { text: "最近：" + (lastGrade.subjective.allAssessed ? lastGrade.total + " 分" : "客观 " + lastGrade.objective.total + " 分 · 待自评") }), ui.passPill(lastGrade.pass)) : null
      ));
      // 5 套可选固定卷：卷号贯穿考前说明、续考、成绩、历史与备份
      if (ready) {
        const picks = h("div", { class: "paper-picks", role: "list", "aria-label": s.name + " 固定卷（" + allPapers.length + " 套）" });
        allPapers.forEach(function (p) {
          const inPaper = active && active.subject === s.id && Number(active.paperNo) === p.no;
          const recs = records.filter(function (r) { return Number(r.paperNo) === p.no; });
          const best = bestScore(recs);
          const stateText = inPaper ? "进行中" : (best !== null ? "历史最好 " + best + " 分" : (recs.length ? "已考 " + recs.length + " 次 · 待自评" : "未考"));
          picks.appendChild(h("a", {
            class: "paper-pick" + (inPaper ? " is-active" : ""), role: "listitem",
            href: inPaper ? "#/exam/run" : "#/exam/intro?subject=" + s.id + "&paper=" + p.no,
            "aria-label": s.name + " " + p.title + " · " + stateText
          },
            h("span", { class: "paper-pick-no", text: String(p.no) }),
            h("span", { class: "paper-pick-main" },
              h("strong", { text: p.title }),
              h("span", { text: p.questions.length + " 题 · " + stateText })
            ),
            icon(inPaper ? "play" : "chevron-right", 15)
          ));
        });
        card.appendChild(picks);
      }
      // 独立历史考点校准卷（仅通用基础 / IT 服务）：不计入 5 套固定卷，单独注册与标注
      const calPaper = svc.calibrationPaper ? svc.calibrationPaper(s.id) : null;
      if (calPaper) {
        const calRecs = records.filter(function (r) { return svc.paperKindOf(r) === "calibration"; });
        const calActive = active && active.subject === s.id && svc.paperKindOf(active) === "calibration";
        const calBest = bestScore(calRecs);
        const calState = calActive ? "进行中" : (calBest !== null ? "历史最好 " + calBest + " 分" : (calRecs.length ? "已考 " + calRecs.length + " 次 · 待自评" : "未考"));
        const calActs = h("div", { class: "calib-entry-acts" });
        if (calActive) {
          calActs.appendChild(h("a", { class: "btn btn-primary btn-sm", href: "#/exam/run" }, icon("play", 15), h("span", { text: "继续历史校准卷" })));
        } else if (!active) {
          calActs.appendChild(h("button", { type: "button", class: "btn btn-primary btn-sm calib-entry-start", dataset: { calStart: s.id }, onclick: function () {
            const r = svc.startExam(s.id, undefined, "cal");
            if (r.ok) CCAA.app.go("/exam/run");
            else ui.toast(r.error || "暂时无法开始历史校准卷", "error");
          } }, icon("play", 15), h("span", { text: calRecs.length ? "再做历史校准卷" : "开始历史校准卷" })));
        }
        calActs.appendChild(h("a", { class: "btn " + (calActive || active ? "btn-ghost" : "btn-soft") + " btn-sm calib-entry-link", href: "#/calibration?subject=" + s.id }, icon("doc", 15), h("span", { text: active && !calActive ? "查看历史校准卷" : "考点校准说明" })));
        card.appendChild(h("div", { class: "calib-entry" + (calActive ? " is-active" : ""), dataset: { subject: s.id } },
          h("div", { class: "calib-entry-main" },
            h("span", { class: "calib-entry-tag" }, icon("layers", 14), h("span", { text: "历史考点校准卷 · 不计入 25 套固定卷" })),
            h("strong", { class: "calib-entry-title", text: calPaper.title }),
            h("span", { class: "calib-entry-meta", text: calPaper.questions.length + " 题 · " + calPaper.dateLabel + " 历史样本 · 复用原题库、可能与固定卷重合 · " + calState })
          ),
          calActs
        ));
      }
      const actions = h("div", { class: "exam-subject-actions" });
      if (active && active.subject === s.id) {
        actions.appendChild(h("a", { class: "btn btn-primary", href: "#/exam/run" }, icon("play", 17), h("span", { text: "继续" + svc.paperLabel(active) })));
      } else if (!ready) {
        actions.appendChild(h("span", { class: "chip chip-muted", text: "题库未加载" }));
      }
      if (records.length) actions.appendChild(h("a", { class: "btn btn-ghost", href: "#/history?subject=" + s.id }, h("span", { text: "本科记录" }), icon("chevron-right", 15)));
      if (actions.children.length) card.appendChild(actions);
      list.appendChild(card);
    });
    frag.appendChild(list);

    frag.appendChild(h("section", { class: "card card-pad exam-rules" },
      h("h2", { class: "section-title", text: "模拟规则与计分约定" }),
      h("ul", { class: "rule-list" },
        h("li", {}, icon("check", 15), h("span", { text: "每科 5 套固定原创卷（共 25 套），题型与分值按大纲设置，同一科目的 5 套卷之间题目不重复；单选、多选、判断为客观题，问答、案例、综合应用为主观题。" })),
        h("li", {}, icon("check", 15), h("span", { text: "通用基础与 IT 服务另设一套「历史考点校准卷」（各 1 套）：复用本站原题库题号、按历史样本校准章节比例，可能与固定卷重合；不计入 25 套固定卷，记录单独标注为「历史校准卷（年月）」，不占用固定卷号。" })),
        h("li", {}, icon("check", 15), h("span", { text: "开始前选定卷号（固定卷 1–5）；卷号会随进行中的考试、续考、成绩、历史记录和备份一起保存，旧版记录标为「旧版整卷」仍可复盘。" })),
        h("li", {}, icon("check", 15), h("span", { text: "客观题交卷即自动评分；多选题在练习与模拟中统一按「全对才得分」计分，不给部分分。" })),
        h("li", {}, icon("check", 15), h("span", { text: "主观题在交卷后对照参考要点逐项勾选自评；所有主观题都完成自评后才判定是否合格，未自评不判合格。" })),
        h("li", {}, icon("check", 15), h("span", { text: "总分 ≥ 70 为合格；80 分是建议复习目标，不是合格线。考试成绩合格与人员注册条件分开，以 CCAA 现行规定为准。" })),
        h("li", {}, icon("check", 15), h("span", { text: "计时按截止时间计算，刷新、关闭页面或锁屏都不会暂停；时间到自动交卷。作答只保存在本机浏览器，不上传。" }))
      )
    ));

    return { el: frag };
  };

  /* ───────────────────────── 考前说明 ───────────────────────── */

  CCAA.views.examIntro = function (ctx) {
    const svc = CCAA.services;
    const subjectId = ctx.query.subject;
    const subject = CCAA.SUBJECT_MAP[subjectId];
    const bank = subject ? bankOf(subjectId) : null;
    const allPapers = subject && bank && bank.questions ? svc.papersOf(subjectId) : [];
    const wantNo = ctx.query.paper === undefined || ctx.query.paper === "" ? 1 : Number(ctx.query.paper);
    const paper = subject ? svc.paperInfo(subjectId, wantNo) : null;
    if (!subject || !bank || !bank.questions || !allPapers.length) {
      return { el: h("div", { class: "page" }, ui.emptyState({ icon: "compass", title: "没有找到这份试卷", text: "请从模拟考试首页选择科目。", action: ui.linkBtn("#/exam", "返回模拟考试", "btn-primary", "timer") })) };
    }
    if (!paper) {
      return { el: h("div", { class: "page" }, ui.emptyState({
        icon: "compass", title: "没有找到固定卷 " + (ctx.query.paper === undefined ? "1" : String(ctx.query.paper)),
        text: subject.name + " 共有 " + allPapers.length + " 套固定卷，请从模拟考试首页选择卷号。",
        action: ui.linkBtn("#/exam", "返回模拟考试", "btn-primary", "timer")
      })) };
    }
    const sync = svc.syncExam();
    const active = sync.session;
    const expired = sync.expiredRecord;

    ctx.setTitle(subject.name + " · 固定卷 " + paper.no + " · 考前说明");

    const frag = h("div", { class: "page exam-intro" },
      h("nav", { class: "breadcrumb", "aria-label": "面包屑" },
        h("a", { href: "#/exam", text: "模拟考试" }), icon("chevron-right", 13), h("span", { text: subject.name + " · 固定卷 " + paper.no + " · 考前说明" })
      ),
      ui.pageHead({
        eyebrow: "考前说明 · 固定卷 " + paper.no + " / " + allPapers.length,
        title: subject.name,
        desc: "固定卷 " + paper.no + "（共 " + allPapers.length + " 套，卷间题目不重复）：" + subject.blurb,
        actions: [ui.linkBtn("#/exam", "返回考试首页", "btn-ghost", "arrow-left")]
      })
    );
    // 同科其他固定卷快捷切换
    frag.appendChild(h("div", { class: "chip-row paper-switch", "aria-label": "切换固定卷" },
      allPapers.map(function (p) {
        return h("a", { class: "pick-chip" + (p.no === paper.no ? " is-on" : ""), href: "#/exam/intro?subject=" + subjectId + "&paper=" + p.no, "aria-current": p.no === paper.no ? "true" : undefined }, "固定卷 " + p.no);
      })
    ));

    if (expired) {
      frag.appendChild(h("div", { class: "notice notice-warn" },
        h("span", { class: "notice-icon" }, icon("alert", 20)),
        h("div", { class: "notice-main" }, h("strong", { text: "上一场考试因超时已自动交卷" }), h("span", { text: "请先查看成绩并完成主观题自评。" })),
        h("a", { class: "btn btn-soft btn-sm", href: "#/exam/result?id=" + encodeURIComponent(expired.id) }, h("span", { text: "查看结果" }))
      ));
    }

    let primary;
    if (active) {
      const same = active.subject === subjectId && Number(active.paperNo || 0) === paper.no;
      frag.appendChild(h("div", { class: "notice notice-live" },
        h("span", { class: "notice-icon" }, icon("timer", 20)),
        h("div", { class: "notice-main" },
          h("strong", { text: "你有一场进行中的考试：" + subjectName(active.subject) + " · " + svc.paperLabel(active) }),
          h("span", { text: same ? "考试已经开始计时，剩余时间不会暂停。直接继续作答即可。" : "同一时间只保留一场进行中的考试。请先完成或等待它超时自动交卷，再开始新的固定卷。" })
        )
      ));
      primary = h("a", { class: "btn btn-primary btn-lg", href: "#/exam/run" }, icon("play", 19), h("span", { text: same ? "继续进行中的固定卷 " + paper.no : "继续进行中的考试（" + svc.paperLabel(active) + "）" }));
    } else {
      const startBtn = h("button", { type: "button", class: "btn btn-primary btn-lg", id: "exam-start", onclick: function () {
        const r = svc.startExam(subjectId, undefined, paper.no);
        if (r.ok) CCAA.app.go("/exam/run");
        else ui.toast(r.error || "暂时无法开始考试", "error");
      } }, icon("play", 19), h("span", { text: "开始固定卷 " + paper.no + " · 开始计时" }));
      primary = startBtn;
    }

    // 试卷结构
    const table = h("table", { class: "bp-table" },
      h("thead", {}, h("tr", {}, h("th", { text: "题型" }), h("th", { text: "题数" }), h("th", { text: "单题分值" }), h("th", { text: "小计" }))),
      h("tbody", {}, subject.blueprint.map(function (b) {
        const t = CCAA.TYPES[b.type] || { label: b.type };
        return h("tr", {}, h("td", { text: t.label }), h("td", { text: b.count + " 题" }), h("td", { text: b.score + " 分" }), h("td", { text: b.count * b.score + " 分" }));
      })),
      h("tfoot", {}, h("tr", {}, h("td", { text: "合计" }), h("td", { text: subject.totalQuestions + " 题" }), h("td", { text: "—" }), h("td", { text: "100 分" })))
    );
    const hasSubjective = subject.blueprint.some(function (b) { return E.isSubjective({ type: b.type }); });

    frag.appendChild(h("div", { class: "intro-grid" },
      h("section", { class: "card card-pad intro-main" },
        h("h2", { class: "section-title", text: "试卷结构" }),
        h("div", { class: "table-wrap" }, table),
        h("div", { class: "intro-facts" },
          h("div", { class: "intro-fact" }, h("span", { text: "固定卷" }), h("strong", { text: paper.no + " / " + allPapers.length })),
          h("div", { class: "intro-fact" }, h("span", { text: "考试时长" }), h("strong", { text: "120 分钟" })),
          h("div", { class: "intro-fact" }, h("span", { text: "满分 / 合格线" }), h("strong", { text: "100 / 70 分" })),
          h("div", { class: "intro-fact" }, h("span", { text: "建议目标" }), h("strong", { text: "80 分" }))
        ),
        h("p", { class: "muted-text", text: "建议目标 80 分只是复习参考，不是合格线；正式考试以 70 分（含）为合格。成绩合格与注册条件分开，注册还需满足教育、工作经历、审核经历等要求。" })
      ),
      h("section", { class: "card card-pad intro-side" },
        h("h2", { class: "section-title", text: "考试须知" }),
        h("ol", { class: "rule-list rule-num" },
          h("li", {}, h("span", { text: "开始后按截止时间计时（120 分钟），刷新、关闭页面或切换标签都不会暂停计时。" })),
          h("li", {}, h("span", { text: "左侧答题、右侧答题卡跳转（手机点「答题卡」）；可标记拿不准的题，交卷前随时回看。" })),
          h("li", {}, h("span", { text: "考试中不显示答案与解析。单选题、判断题点选即保存；多选题选好所有选项后再改也无妨。" })),
          h("li", {}, h("span", { text: "多选题全对才得分；未作答或选错均为 0 分。" })),
          hasSubjective
            ? h("li", {}, h("span", { text: "主观题可在作答框写要点（仅存本机）。交卷后对照参考要点逐项自评；未自评不判定是否合格。" }))
            : h("li", {}, h("span", { text: "本卷全部为客观题与主观题，无判断题；交卷后仍可逐题复盘。" })),
          h("li", {}, h("span", { text: "时间到会自动交卷；也可随时点「交卷」并确认。交卷后不能修改答案。" })),
          h("li", {}, h("span", { text: "所有作答只保存在这台设备的浏览器里，不上传、不联网。" }))
        ),
        h("div", { class: "intro-cta" },
          primary,
          h("p", { class: "intro-cta-note", text: active ? "点击后回到答题界面，计时从原截止时间继续。" : "点击后立即锁定固定卷 " + paper.no + " 的 " + paper.questions.length + " 题并开始 120 分钟倒计时。" })
        )
      )
    ));

    return { el: frag, title: subject.name + " · 固定卷 " + paper.no + " · 考前说明" };
  };

  /* ───────────────────────── 答题界面 ───────────────────────── */

  CCAA.views.examRun = function (ctx) {
    const svc = CCAA.services;
    const sync = svc.syncExam();
    if (!sync.session) {
      if (sync.expiredRecord) {
        ui.toast("考试时间到，已自动交卷", "warn");
        window.setTimeout(function () { CCAA.app.go("/exam/result?id=" + encodeURIComponent(sync.expiredRecord.id)); }, 0);
      } else {
        window.setTimeout(function () { CCAA.app.go("/exam"); }, 0);
      }
      return { el: h("div", { class: "page" }) };
    }
    let session = sync.session;
    const subject = CCAA.SUBJECT_MAP[session.subject];
    const bank = bankOf(session.subject);
    const allQuestions = bank && bank.questions ? bank.questions : [];
    const questions = E.paperQuestions(allQuestions, session.paper);
    if (!questions.length) {
      window.setTimeout(function () { CCAA.app.go("/exam"); }, 0);
      return { el: h("div", { class: "page" }) };
    }

    let index = Math.max(0, Math.min(questions.length - 1, Number(session.index) || 0));
    let submitted = false;
    let timerId = null;
    let noteTimer = null;
    let submitModal = null;
    let sheetOpen = false;

    ctx.setTitle(subject ? subject.name + " · " + svc.paperLabel(session) + " · 模拟考试中" : "模拟考试中");

    const page = h("div", { class: "page exam-run-page" });
    const topHost = h("div", { class: "exam-top-host" });
    const mainEl = h("section", { class: "exam-main card", "aria-live": "off" });
    const sideEl = h("aside", { class: "exam-side card", "aria-label": "答题卡" });
    const backdrop = h("div", { class: "sheet-backdrop", on: { click: function () { setSheet(false); } } });
    const grid = h("div", { class: "exam-grid" }, mainEl, sideEl);
    page.appendChild(topHost);
    page.appendChild(grid);
    page.appendChild(backdrop);

    function answers() { return session.answers || {}; }
    function isAnswered(q) {
      if (E.isObjective(q)) return E.keysOf(answers()[q.id]).length > 0;
      const n = session.notes && session.notes[q.id] ? session.notes[q.id].trim() : "";
      return n.length > 0;
    }
    function stats() {
      let answered = 0, marks = 0;
      questions.forEach(function (q) { if (isAnswered(q)) answered += 1; });
      Object.keys(session.marks || {}).forEach(function (k) { if (session.marks[k]) marks += 1; });
      return { answered: answered, total: questions.length, marks: marks };
    }

    function refreshSession() { const s = svc.getSession(); if (s) session = s; }

    function autoSubmitted(record) {
      if (submitted) return;
      submitted = true;
      if (timerId) { window.clearInterval(timerId); timerId = null; }
      if (submitModal) { try { submitModal.close(); } catch (e) { /* 忽略 */ } submitModal = null; }
      ui.toast("考试时间到，已自动交卷", "warn");
      CCAA.app.go("/exam/result?id=" + encodeURIComponent(record.id) + "&auto=1");
    }

    /* 顶部栏 */
    function renderTop() {
      const s = stats();
      ui.clear(topHost);
      const timerText = h("span", { class: "exam-timer-text", id: "exam-timer-text", text: "—" });
      topHost.appendChild(h("div", { class: "exam-top card" },
        h("div", { class: "exam-top-left" },
          h("span", { class: "subject-dot", style: { background: subject ? subject.accent : "#2f5fe0" } }),
          h("div", {},
            h("strong", { class: "exam-top-name", text: (subject ? subject.name : "模拟考试") + " · " + svc.paperLabel(session) }),
            h("span", { class: "exam-top-sub", text: "闭卷 120 分钟 · 满分 100 · 70 分合格" })
          )
        ),
        h("div", { class: "exam-timer", role: "timer", "aria-label": "剩余时间" },
          icon("clock", 20),
          h("div", { class: "exam-timer-main" },
            timerText,
            h("span", { class: "exam-timer-label", text: "剩余时间" })
          )
        ),
        h("div", { class: "exam-top-right" },
          h("span", { class: "exam-count", id: "exam-count", text: "已答 " + s.answered + " / " + s.total }),
          h("button", { type: "button", class: "btn btn-ghost btn-sm exam-sheet-btn", "aria-expanded": sheetOpen ? "true" : "false", onclick: function () { setSheet(!sheetOpen); } }, icon("list", 16), h("span", { text: "答题卡" })),
          h("button", { type: "button", class: "btn btn-primary btn-sm", id: "exam-submit", onclick: openSubmit }, h("span", { text: "交卷" }))
        )
      ));
      tick();
    }

    function tick() {
      const timerEl = document.getElementById("exam-timer-text");
      const box = timerEl ? timerEl.closest(".exam-timer") : null;
      if (!timerEl) return;
      const rem = E.remainingMs(session.endAt, Date.now());
      timerEl.textContent = E.formatClock(rem);
      if (box) box.classList.toggle("is-danger", rem <= 5 * 60000);
      if (rem <= 0 && !submitted) {
        const r = svc.submitExam(Date.now(), { auto: true });
        if (r.ok) autoSubmitted(r.record);
      }
    }

    function updateCounts() {
      const s = stats();
      const el = document.getElementById("exam-count");
      if (el) el.textContent = "已答 " + s.answered + " / " + s.total;
    }

    /* 答题卡 */
    function renderSheet() {
      ui.clear(sideEl);
      const s = stats();
      const current = questions[index];
      sideEl.appendChild(h("div", { class: "sheet-head" },
        h("div", {},
          h("h2", { class: "sheet-title", text: "答题卡" }),
          h("p", { class: "sheet-sum", text: "已答 " + s.answered + " · 未答 " + (s.total - s.answered) + " · 标记 " + s.marks })
        ),
        h("button", { type: "button", class: "btn btn-ghost btn-sm sheet-close", onclick: function () { setSheet(false); }, "aria-label": "收起答题卡" }, icon("x", 16))
      ));
      sideEl.appendChild(h("div", { class: "sheet-legend" },
        h("span", {}, h("i", { class: "lg lg-done" }), "已答"),
        h("span", {}, h("i", { class: "lg lg-todo" }), "未答"),
        h("span", {}, h("i", { class: "lg lg-cur" }), "当前"),
        h("span", {}, h("i", { class: "lg lg-mark" }), "标记")
      ));
      const gridEl = h("div", { class: "sheet-grid" });
      questions.forEach(function (q, i) {
        const answered = isAnswered(q);
        const marked = !!(session.marks && session.marks[q.id]);
        const cls = "sheet-cell" + (answered ? " is-answered" : "") + (marked ? " is-marked" : "") + (i === index ? " is-current" : "") + (E.isSubjective(q) ? " is-subjective" : "");
        gridEl.appendChild(h("button", {
          type: "button", class: cls, dataset: { idx: String(i) },
          "aria-label": "第 " + (i + 1) + " 题，" + (answered ? "已答" : "未答") + (marked ? "，已标记" : "") + (i === index ? "，当前题" : ""),
          "aria-current": i === index ? "true" : undefined,
          onclick: function () { jumpTo(i); }
        }, String(i + 1)));
      });
      sideEl.appendChild(gridEl);
      sideEl.appendChild(h("div", { class: "sheet-foot" },
        h("p", { class: "sheet-note", text: "交卷前可随时回来检查。多选需选全所有正确项。" }),
        h("button", { type: "button", class: "btn btn-ghost btn-sm sheet-close-btn", onclick: function () { setSheet(false); } }, h("span", { text: "回到题目" }))
      ));
      const btn = topHost.querySelector(".exam-sheet-btn");
      if (btn) btn.setAttribute("aria-expanded", sheetOpen ? "true" : "false");
    }

    function setSheet(open) {
      sheetOpen = !!open;
      page.classList.toggle("sheet-open", sheetOpen);
      const btn = topHost.querySelector(".exam-sheet-btn");
      if (btn) btn.setAttribute("aria-expanded", sheetOpen ? "true" : "false");
      if (sheetOpen) renderSheet();
    }

    /* 题目区 */
    function renderQuestion() {
      ui.clear(mainEl);
      const q = questions[index];
      const mine = answers()[q.id] || [];
      const marked = !!(session.marks && session.marks[q.id]);
      const subjective = E.isSubjective(q);

      const head = h("div", { class: "exam-q-head" },
        h("div", { class: "exam-q-meta" },
          h("span", { class: "q-index", text: "第 " + (index + 1) + " / " + questions.length + " 题" }),
          ui.typeChip(q.type, q.score),
          h("span", { class: "q-point", text: (CCAA.CHAPTER_MAP[q.chapter] ? CCAA.CHAPTER_MAP[q.chapter].title : "") + " · " + q.point })
        ),
        h("button", {
          type: "button", class: "btn btn-ghost btn-sm mark-btn" + (marked ? " is-on" : ""), id: "exam-mark", "aria-pressed": marked ? "true" : "false",
          onclick: toggleMark
        }, icon("flag", 16), h("span", { text: marked ? "已标记" : "标记本题" }))
      );
      mainEl.appendChild(head);
      mainEl.appendChild(h("div", { class: "q-stem exam-stem" }, ui.emphasize(q.stem)));

      if (E.isObjective(q)) {
        if (q.type === "multi") mainEl.appendChild(h("p", { class: "q-hint", text: "多选题：选出所有正确项；全对才得分，多选、少选、错选均不得分。" }));
        if (q.type === "judge") mainEl.appendChild(h("p", { class: "q-hint", text: "判断题：判断上述陈述是否正确。" }));
        const opts = h("div", { class: "opts exam-opts", role: q.type === "multi" ? "group" : "radiogroup", "aria-label": "选项" });
        q.options.forEach(function (o) {
          const on = mine.indexOf(o.key) !== -1;
          opts.appendChild(h("button", {
            type: "button", class: "opt" + (on ? " opt-selected" : ""), "aria-pressed": on ? "true" : "false", dataset: { key: o.key },
            onclick: function () { chooseOption(q, o.key); }
          },
            h("span", { class: "opt-key", text: o.key }),
            h("span", { class: "opt-text", text: o.text })
          ));
        });
        mainEl.appendChild(opts);
        if (q.type === "multi") mainEl.appendChild(h("p", { class: "q-hint exam-save-hint", text: "选择会自动保存，点选/取消即更新答案。" }));
      } else {
        mainEl.appendChild(h("p", { class: "q-hint", text: "主观题（" + q.score + " 分）：在下方写下答题要点。交卷后对照参考要点逐项自评；本题未自评前不判定是否合格。" }));
        const ta = h("textarea", {
          class: "exam-textarea", id: "exam-note", rows: 7, maxlength: 5000, spellcheck: false,
          placeholder: "在这里写下你的答题要点（可选，仅保存在本机浏览器）……",
          "aria-label": "第 " + (index + 1) + " 题作答草稿"
        });
        ta.value = (session.notes && session.notes[q.id]) || "";
        const status = h("span", { class: "note-status", id: "note-status", text: ta.value ? "草稿已保存" : "未作答" });
        ta.addEventListener("input", function () {
          status.textContent = "正在保存…";
          if (noteTimer) window.clearTimeout(noteTimer);
          noteTimer = window.setTimeout(function () { saveNote(q); }, 260);
        });
        ta.addEventListener("blur", function () { saveNote(q); });
        mainEl.appendChild(ta);
        mainEl.appendChild(h("div", { class: "exam-note-foot" }, status, h("span", { class: "muted-text", text: "草稿不会上传；交卷后仍可补充修改自评。" })));
      }

      // 底部导航
      mainEl.appendChild(h("div", { class: "exam-q-nav" },
        h("button", { type: "button", class: "btn btn-ghost", disabled: index === 0, onclick: function () { goTo(index - 1); } }, icon("arrow-left", 17), h("span", { text: "上一题" })),
        h("span", { class: "exam-q-status", text: isAnswered(q) ? "本题已作答" : "本题未作答" }),
        index < questions.length - 1
          ? h("button", { type: "button", class: "btn btn-primary", onclick: function () { goTo(index + 1); } }, h("span", { text: "下一题" }), icon("arrow-right", 17))
          : h("button", { type: "button", class: "btn btn-primary", onclick: openSubmit }, h("span", { text: "去交卷" }), icon("check", 17))
      ));
    }

    function chooseOption(q, key) {
      if (submitted) return;
      let next;
      if (q.type === "multi") {
        const cur = (answers()[q.id] || []).slice();
        const i = cur.indexOf(key);
        if (i === -1) cur.push(key); else cur.splice(i, 1);
        next = cur.sort();
      } else {
        next = [key];
      }
      const r = svc.saveExamAnswer(q.id, next);
      if (!r.ok) {
        if (r.reason === "expired" && r.record) { autoSubmitted(r.record); return; }
        ui.toast("保存失败，请重试", "error");
        return;
      }
      refreshSession();
      renderQuestion();
      renderSheet();
      updateCounts();
    }

    function saveNote(q) {
      if (submitted) return;
      const ta = document.getElementById("exam-note");
      const status = document.getElementById("note-status");
      if (!ta) return;
      if (noteTimer) { window.clearTimeout(noteTimer); noteTimer = null; }
      const r = svc.saveExamNote(q.id, ta.value);
      if (!r.ok) {
        if (r.reason === "expired" && r.record) { autoSubmitted(r.record); return; }
        if (status) status.textContent = "保存失败";
        return;
      }
      refreshSession();
      if (status) status.textContent = r.note ? "草稿已保存" : "未作答";
      const st = mainEl.querySelector(".exam-q-status");
      if (st) st.textContent = isAnswered(q) ? "本题已作答" : "本题未作答";
      renderSheet();
      updateCounts();
    }

    function flushNote() {
      const ta = document.getElementById("exam-note");
      if (ta) { const q = questions[index]; saveNote(q); }
    }

    function toggleMark() {
      if (submitted) return;
      const q = questions[index];
      const r = svc.toggleExamMark(q.id);
      if (!r.ok) {
        if (r.reason === "expired" && r.record) { autoSubmitted(r.record); return; }
        return;
      }
      refreshSession();
      renderQuestion();
      renderSheet();
      updateCounts();
    }

    function jumpTo(i) {
      if (submitted || i < 0 || i >= questions.length) return;
      flushNote();
      index = i;
      svc.setExamIndex(i);
      refreshSession();
      setSheet(false);
      renderQuestion();
      renderSheet();
      updateCounts();
      const y = topHost.getBoundingClientRect().top + window.scrollY - 78;
      window.scrollTo(0, Math.max(0, y));
    }
    function goTo(i) { jumpTo(i); }

    /* 交卷 */
    function openSubmit() {
      if (submitted) return;
      flushNote();
      const s = stats();
      const unanswered = [];
      questions.forEach(function (q, i) { if (!isAnswered(q)) unanswered.push(i + 1); });
      const subjectiveCount = questions.filter(E.isSubjective).length;
      const body = h("div", { class: "submit-confirm" },
        h("p", { text: "你已作答 " + s.answered + " / " + s.total + " 题" + (s.marks ? "，标记 " + s.marks + " 题" : "") + "。" }),
        unanswered.length
          ? h("div", { class: "submit-warn" },
              h("strong", { text: "还有 " + unanswered.length + " 题未作答：" }),
              h("span", { text: unanswered.slice(0, 24).join("、") + (unanswered.length > 24 ? " …" : "") })
            )
          : h("p", { class: "submit-ok" }, icon("check-circle", 16), h("span", { text: "全部题目都已作答。" })),
        h("ul", { class: "submit-notes" },
          h("li", { text: "交卷后不能修改答案；客观题立即自动评分。" }),
          h("li", { text: "主观题需在结果页对照参考要点逐项自评，所有主观题自评完成后才判定是否合格。" }),
          h("li", { text: "剩余时间 " + E.formatClock(E.remainingMs(session.endAt, Date.now())) + "；现在交卷将立即结束本场考试。" })
        )
      );
      submitModal = ui.modal({
        title: "确认交卷？",
        body: body,
        dismissible: true,
        onClose: function () { submitModal = null; },
        actions: [
          { label: "继续答题", kind: "ghost", onClick: function (close) { close(); } },
          { label: "确认交卷", kind: "primary", id: "exam-submit-ok", onClick: function (close) { close(); doSubmit(false); } }
        ]
      });
    }

    function doSubmit(auto) {
      if (submitted) return;
      submitted = true;
      if (timerId) { window.clearInterval(timerId); timerId = null; }
      if (noteTimer) { window.clearTimeout(noteTimer); noteTimer = null; }
      const r = svc.submitExam(Date.now(), { auto: !!auto });
      if (!r.ok) { submitted = false; ui.toast("交卷失败，请重试", "error"); return; }
      CCAA.app.go("/exam/result?id=" + encodeURIComponent(r.record.id) + (r.record.autoSubmitted ? "&auto=1" : ""));
    }

    /* 启动 */
    renderTop();
    renderQuestion();
    renderSheet();
    timerId = window.setInterval(tick, 250);
    tick();

    // 离开页面（刷新/关闭）前尽量保存草稿
    function onVisibility() { if (document.visibilityState === "hidden" && !submitted) flushNote(); }
    document.addEventListener("visibilitychange", onVisibility);

    return {
      el: page,
      title: subject ? subject.name + " · " + svc.paperLabel(session) + " · 模拟考试中" : "模拟考试中",
      destroy: function () {
        if (timerId) { window.clearInterval(timerId); timerId = null; }
        if (noteTimer) { window.clearTimeout(noteTimer); noteTimer = null; }
        document.removeEventListener("visibilitychange", onVisibility);
        if (submitModal) { try { submitModal.close(); } catch (e) { /* 忽略 */ } submitModal = null; }
      }
    };
  };

  /* ───────────────────────── 成绩与复盘 ───────────────────────── */

  CCAA.views.examResult = function (ctx) {
    const svc = CCAA.services;
    const id = ctx.query.id;
    let record = svc.getExam(id);
    if (!record) {
      return { el: h("div", { class: "page" }, ui.emptyState({ icon: "doc", title: "没有找到这份考试记录", text: "记录可能已被清理，或链接不完整。", action: ui.linkBtn("#/history", "查看全部考试记录", "btn-primary", "list") })) };
    }
    const subject = CCAA.SUBJECT_MAP[record.subject];
    const questions = svc.questionsForRecord(record);
    if (!questions.length) {
      return { el: h("div", { class: "page" }, ui.emptyState({ icon: "doc", title: "题库中找不到这份试卷的题目", text: "题库可能已更新，旧记录暂时无法复盘。", action: ui.linkBtn("#/history", "返回考试记录", "btn-primary", "list") })) };
    }
    let grade = svc.gradeExam(record);
    const subjectiveQs = questions.filter(E.isSubjective);
    const objectiveQs = questions.filter(E.isObjective);
    let reviewFilter = "all";

    ctx.setTitle((subject ? subject.name : "模拟考试") + " · " + svc.paperLabel(record) + " · 成绩与复盘");

    const frag = h("div", { class: "page result-page" },
      h("nav", { class: "breadcrumb", "aria-label": "面包屑" },
        h("a", { href: "#/exam", text: "模拟考试" }), icon("chevron-right", 13),
        h("a", { href: "#/history", text: "考试记录" }), icon("chevron-right", 13),
        h("span", { text: "成绩与复盘" })
      )
    );

    const summaryHost = h("div", { class: "result-summary-host" });
    frag.appendChild(summaryHost);

    function scoreRing(total) {
      const pct = Math.max(0, Math.min(100, total));
      return h("div", { class: "score-ring score-ring-lg", style: { background: "conic-gradient(var(--cobalt) 0deg, var(--mint) " + (pct * 3.6) + "deg, var(--line) " + (pct * 3.6) + "deg)" }, role: "img", "aria-label": "总分 " + total + " 分，满分 100 分" },
        h("div", { class: "score-ring-inner" },
          h("strong", { text: String(total) }),
          h("span", { text: "分 / 100" })
        )
      );
    }

    function buildSummary(g) {
      const passed = g.pass;
      let verdictText;
      if (passed === null) verdictText = "还有 " + g.subjective.pendingCount + " 道主观题未自评，暂不判定是否合格。";
      else if (passed) verdictText = "达到合格线 70 分" + (g.recommend ? "，也达到了建议目标 80 分。" : "；距建议目标 80 分还差 " + (g.recommendScore - g.total) + " 分（建议目标不是合格线）。");
      else verdictText = "未达到合格线 70 分，还差 " + (g.passScore - g.total) + " 分。" + (g.total >= 50 ? "把错题本里的题重练一遍，下一次会稳很多。" : "建议先回看讲义，再做专项练习巩固基础。");

      const subTxt = g.subjective.allAssessed
        ? g.subjective.earned + " / " + g.subjective.max + " 分（已全部自评）"
        : g.subjective.earned + " / " + g.subjective.max + " 分（还有 " + g.subjective.pendingCount + " 题未自评，当前只计入已自评得分）";

      const wrap = h("section", { class: "card card-pad result-summary" });
      wrap.appendChild(h("div", { class: "result-top" },
        scoreRing(g.total),
        h("div", { class: "result-top-main" },
          h("p", { class: "eyebrow", text: "模拟考试结果" }),
          h("h1", { class: "result-title", text: (subject ? subject.name : "模拟考试") + " · " + svc.paperLabel(record) + "成绩" }),
          h("p", { class: "result-meta", text: "交卷时间 " + E.formatDateTime(record.submittedAt) + " · 用时 " + E.formatDuration(record.durationMs) + " · " + svc.paperLabel(record) + " · " + questions.length + " 题" + (record.autoSubmitted ? " · 超时自动交卷" : "") }),
          h("div", { class: "result-verdict" },
            ui.passPill(g.pass),
            h("span", { class: "result-verdict-text", text: verdictText })
          ),
          h("p", { class: "result-note", text: "合格线 70 分 · 建议目标 80 分（仅作复习参考）· 客观题自动评分，主观题按参考要点自评" })
        )
      ));

      // 分数构成
      const max = g.max || 100;
      const breakdown = h("div", { class: "result-breakdown" },
        h("div", { class: "bd-row" },
          h("div", { class: "bd-head" }, h("span", { text: "客观题（单选 / 多选 / 判断）" }), h("strong", { text: g.objective.total + " / " + g.objective.max + " 分" })),
          ui.progressBar(g.objective.total, g.objective.max, "progress-cobalt", "客观题得分")
        ),
        h("div", { class: "bd-row" },
          h("div", { class: "bd-head" }, h("span", { text: "主观题（问答 / 案例 / 综合应用）" }), h("strong", { text: subTxt })),
          ui.progressBar(g.subjective.earned, g.subjective.max, "progress-mint", "主观题得分")
        ),
        h("div", { class: "bd-row bd-total" },
          h("div", { class: "bd-head" }, h("span", { text: "总分" }), h("strong", { text: g.total + " / " + max + " 分" })),
          h("div", { class: "score-bar", role: "img", "aria-label": "总分 " + g.total + " 分，合格线 70，建议目标 80" },
            h("span", { class: "score-bar-fill", style: { width: Math.min(100, g.total) + "%" } }),
            h("i", { class: "score-tick tick-pass", style: { left: g.passScore + "%" } }),
            h("i", { class: "score-tick tick-rec", style: { left: g.recommendScore + "%" } })
          ),
          h("div", { class: "score-legend" },
            h("span", {}, h("i", { class: "lg-dot lg-pass" }), "70 合格线"),
            h("span", {}, h("i", { class: "lg-dot lg-rec" }), "80 建议目标")
          )
        )
      );
      wrap.appendChild(breakdown);

      // 操作
      const isCalRecord = svc.paperKindOf(record) === "calibration";
      const redoHref = isCalRecord ? "#/calibration?subject=" + record.subject : "#/exam/intro?subject=" + record.subject + (record.paperNo ? "&paper=" + record.paperNo : "");
      const redoText = isCalRecord ? "回校准卷页 · 再做一次历史校准卷" : (record.paperNo ? "再做一次固定卷 " + record.paperNo : "再做一次本科整卷（固定卷 1）");
      const acts = h("div", { class: "result-actions" },
        h("a", { class: "btn btn-primary", href: redoHref, dataset: { redo: isCalRecord ? "calibration" : "fixed" } }, icon("refresh", 17), h("span", { text: redoText })),
        h("a", { class: "btn btn-ghost", href: "#/history" }, icon("list", 16), h("span", { text: "全部考试记录" })),
        h("a", { class: "btn btn-ghost", href: "#/exam" }, h("span", { text: "返回模拟考试" }))
      );
      const wrongIds = objectiveQs.filter(function (q) { return !E.isCorrect(q, (record.answers || {})[q.id]); }).map(function (q) { return q.id; });
      if (wrongIds.length) {
        acts.appendChild(h("a", { class: "btn btn-soft", href: "#/wrong" }, icon("notebook", 16), h("span", { text: "错题本（本卷 " + wrongIds.length + " 道客观错题已收入）" })));
      }
      wrap.appendChild(acts);
      return wrap;
    }

    function refreshSummary() {
      grade = svc.gradeExam(record);
      ui.clear(summaryHost);
      summaryHost.appendChild(buildSummary(grade));
    }
    refreshSummary();

    /* ───── 主观题自评 ───── */
    if (subjectiveQs.length) {
      const saSection = h("section", { class: "card card-pad sa-section", id: "self-assess" },
        h("div", { class: "section-head" },
          h("div", {},
            h("p", { class: "eyebrow", text: "主观题自评" }),
            h("h2", { class: "section-title", text: "对照参考要点，逐项勾选你答到的内容" })
          ),
          h("span", { class: "pill pill-soft", text: "共 " + subjectiveQs.length + " 题 · " + grade.subjective.max + " 分" })
        ),
        h("p", { class: "muted-text", text: "勾选实际答到的要点后，点「保存本题自评」。所有主观题都保存自评后，才会结合客观题得分判定是否合格；未自评的题目按 0 分暂计且不判合格。" })
      );

      subjectiveQs.forEach(function (q) {
        const qIndex = questions.indexOf(q);
        let sa = (record.selfAssess || {})[q.id] || { checked: [], assessed: false };
        const initialChecked = Array.isArray(sa.checked) ? sa.checked.slice() : [];
        const savedScore = function (assessed, checked) {
          let sum = 0;
          (checked || []).forEach(function (i) { if (q.points[i]) sum += q.points[i].score; });
          return Math.min(sum, q.score);
        };
        const cardEl = h("article", { class: "sa-card", dataset: { qid: q.id } });
        const badge = h("span", { class: "pill " + (sa.assessed ? "pill-pass" : "pill-pending"), id: "sa-badge-" + q.id });
        function paintBadge(assessed, checked) {
          badge.className = "pill " + (assessed ? "pill-pass" : "pill-pending");
          badge.textContent = "";
          ui.append(badge, icon(assessed ? "check-circle" : "help-circle", 14), h("span", { text: assessed ? "已自评 · 得 " + savedScore(true, checked) + " / " + q.score + " 分" : "未自评" }));
        }
        paintBadge(sa.assessed, initialChecked);

        cardEl.appendChild(h("div", { class: "sa-head" },
          h("div", { class: "sa-head-left" },
            h("span", { class: "q-index", text: "第 " + (qIndex + 1) + " 题" }),
            ui.typeChip(q.type, q.score),
            h("span", { class: "q-point", text: (CCAA.CHAPTER_MAP[q.chapter] ? CCAA.CHAPTER_MAP[q.chapter].title : "") + " · " + q.point })
          ),
          badge
        ));
        cardEl.appendChild(h("div", { class: "q-stem sa-stem" }, ui.emphasize(q.stem)));

        const note = record.notes && record.notes[q.id] ? record.notes[q.id] : "";
        cardEl.appendChild(h("div", { class: "sa-answer" },
          h("h4", { class: "sa-sub", text: "你的作答（考试中写下）" }),
          note ? h("div", { class: "sa-answer-text", text: note }) : h("p", { class: "sa-answer-empty", text: "（未填写文字作答。请直接对照下方参考要点回忆自己的答案并勾选。）" })
        ));

        const pointList = h("div", { class: "sa-points" });
        const inputs = [];
        const liveSum = h("strong", { class: "sa-live", text: "已选 0 / " + q.score + " 分" });
        const saveBtn = h("button", { type: "button", class: "btn btn-primary", id: "sa-save-" + q.id });
        function currentChecked() {
          const out = [];
          inputs.forEach(function (inp, i) { if (inp.checked) out.push(i); });
          return out;
        }
        function updateLive() {
          const checked = currentChecked();
          liveSum.textContent = "已选 " + savedScore(true, checked) + " / " + q.score + " 分";
          saveBtn.disabled = false;
        }
        q.points.forEach(function (p, i) {
          const cb = h("input", { type: "checkbox", checked: initialChecked.indexOf(i) !== -1 });
          cb.addEventListener("change", updateLive);
          inputs.push(cb);
          pointList.appendChild(h("label", { class: "sa-point" + (initialChecked.indexOf(i) !== -1 ? " is-on" : "") },
            cb,
            h("span", { class: "sa-point-text", text: p.text }),
            h("span", { class: "sa-point-score", text: "+" + p.score + " 分" })
          ));
        });
        q.points.forEach(function (p, i) {
          const inp = inputs[i];
          inp.addEventListener("change", function () { inp.parentNode.classList.toggle("is-on", inp.checked); });
        });
        function paintSaveBtn(assessed) {
          ui.clear(saveBtn);
          saveBtn.appendChild(icon(assessed ? "refresh" : "check", 17));
          saveBtn.appendChild(h("span", { text: assessed ? "更新本题自评" : "保存本题自评" }));
          saveBtn.dataset.assessed = assessed ? "1" : "0";
        }
        paintSaveBtn(sa.assessed);
        saveBtn.addEventListener("click", function () {
          const checked = currentChecked();
          const newGrade = svc.assessSubjective(record.id, q.id, checked, true);
          if (!newGrade) { ui.toast("保存自评失败，请重试", "error"); return; }
          record = svc.getExam(record.id);
          grade = newGrade;
          paintBadge(true, checked);
          paintSaveBtn(true);
          updateLive();
          refreshSummary();
          ui.toast("已保存自评：" + savedScore(true, checked) + " 分", "ok");
        });
        updateLive();

        cardEl.appendChild(h("div", { class: "sa-points-head" }, h("h4", { class: "sa-sub", text: "参考要点（按实际答到的内容勾选）" }), h("span", { class: "muted-text", text: "每项分值之和等于本题分值" })));
        cardEl.appendChild(pointList);
        cardEl.appendChild(h("div", { class: "sa-foot" },
          liveSum,
          h("div", { class: "sa-foot-right" },
            h("a", { class: "text-link", href: L.learnHref(q.subject, q.chapter) }, icon("book", 15), h("span", { text: "回看知识点" })),
            saveBtn
          )
        ));
        cardEl.appendChild(h("div", { class: "sa-explain" },
          h("h4", { class: "explain-title", text: "解题思路与评分说明" }),
          h("p", { class: "explain-text" }, ui.emphasize(q.explanation))
        ));
        saSection.appendChild(cardEl);
      });
      frag.appendChild(saSection);
    }

    /* ───── 逐题复盘 ───── */
    const reviewSection = h("section", { class: "review-section", id: "review" });
    frag.appendChild(reviewSection);

    function isWrong(q) {
      if (E.isObjective(q)) return !E.isCorrect(q, (record.answers || {})[q.id]);
      const sa = (record.selfAssess || {})[q.id];
      if (!sa || sa.assessed !== true) return true;
      let sum = 0;
      (sa.checked || []).forEach(function (i) { if (q.points[i]) sum += q.points[i].score; });
      return Math.min(sum, q.score) < q.score;
    }

    function buildReviewItem(q) {
      const qIndex = questions.indexOf(q);
      const mine = (record.answers || {})[q.id] || [];
      const marked = !!(record.marks && record.marks[q.id]);
      const subjective = E.isSubjective(q);
      let label, tone;
      if (E.isObjective(q)) {
        if (!mine.length) { label = "未作答 · 0 分"; tone = "bad"; }
        else if (E.isCorrect(q, mine)) { label = "答对 · +" + q.score + " 分"; tone = "ok"; }
        else { label = "答错 · 0 分"; tone = "bad"; }
      } else {
        const sa = (record.selfAssess || {})[q.id];
        if (!sa || sa.assessed !== true) { label = "主观 · 待自评"; tone = "pending"; }
        else {
          let sum = 0;
          (sa.checked || []).forEach(function (i) { if (q.points[i]) sum += q.points[i].score; });
          const earned = Math.min(sum, q.score);
          label = "主观 · 自评 " + earned + " / " + q.score + " 分"; tone = earned === q.score ? "ok" : "bad";
        }
      }
      const snippet = q.stem.length > 46 ? q.stem.slice(0, 46) + "…" : q.stem;
      const det = h("details", { class: "review-q card" + (tone === "bad" ? " is-wrong" : ""), open: tone === "bad" || marked });
      det.appendChild(h("summary", { class: "review-q-summary" },
        h("span", { class: "review-q-no", text: String(qIndex + 1) }),
        ui.typeChip(q.type, q.score),
        h("span", { class: "review-q-snippet", text: snippet }),
        marked ? h("span", { class: "review-mark", title: "考试中标记过" }, icon("flag", 14)) : null,
        h("span", { class: "review-q-label tone-" + tone, text: label })
      ));

      const body = h("div", { class: "review-q-body" });
      body.appendChild(h("div", { class: "q-stem" }, ui.emphasize(q.stem)));

      if (E.isObjective(q)) {
        const opts = h("ul", { class: "review-opts" });
        q.options.forEach(function (o) {
          const isMine = mine.indexOf(o.key) !== -1;
          const isRight = (q.answer || []).indexOf(o.key) !== -1;
          const cls = isRight ? "is-right" : (isMine ? "is-wrong" : "is-dim");
          const marks = [];
          if (isRight) marks.push(h("span", { class: "ro-mark ro-ok" }, icon("check", 14), "正确答案"));
          if (isMine) marks.push(h("span", { class: "ro-mark " + (isRight ? "ro-ok" : "ro-bad") }, icon(isRight ? "check" : "x", 14), "你的选择"));
          opts.appendChild(h("li", { class: cls },
            h("span", { class: "opt-key", text: o.key }),
            h("span", { class: "ro-text", text: o.text }),
            h("span", { class: "ro-marks" }, marks)
          ));
        });
        body.appendChild(opts);
        if (!E.isCorrect(q, mine)) body.appendChild(h("p", { class: "review-wrong-note" }, icon("notebook", 15), h("span", { text: "本题已收入错题本，可在错题本中重练；答对一次后自动移出。" })));
      } else {
        const sa = (record.selfAssess || {})[q.id];
        if (record.notes && record.notes[q.id]) {
          body.appendChild(h("div", { class: "sa-answer" }, h("h4", { class: "sa-sub", text: "你的作答" }), h("div", { class: "sa-answer-text", text: record.notes[q.id] })));
        }
        const pl = h("ul", { class: "points-list review-points" }, q.points.map(function (p, i) {
          const checked = !!(sa && sa.assessed && Array.isArray(sa.checked) && sa.checked.indexOf(i) !== -1);
          return h("li", { class: checked ? "is-checked" : "" },
            h("span", { class: "pt-mark" }, checked ? icon("check", 13) : null),
            h("span", { class: "point-text", text: p.text }),
            h("span", { class: "point-score", text: p.score + " 分" })
          );
        }));
        body.appendChild(h("div", { class: "points-box" },
          h("h4", { class: "points-title" }, icon("list", 17), h("span", { text: sa && sa.assessed ? "参考要点（打勾为自评已答到）" : "参考要点（尚未自评）" })),
          pl
        ));
      }

      body.appendChild(h("div", { class: "explain" },
        h("h4", { class: "explain-title", text: subjective ? "解题思路与评分说明" : "解析" }),
        h("p", { class: "explain-text" }, ui.emphasize(q.explanation))
      ));
      body.appendChild(h("div", { class: "feedback-foot" },
        h("span", { class: "source-text" }, icon("doc", 14), h("span", { text: "参考来源：" + q.source })),
        h("div", { class: "review-q-actions" },
          h("a", { class: "text-link", href: L.learnHref(q.subject, q.chapter) }, icon("book", 15), h("span", { text: "回看：" + (CCAA.CHAPTER_MAP[q.chapter] ? CCAA.CHAPTER_MAP[q.chapter].title : q.chapter) })),
          (function () {
            const favBtn = h("button", { type: "button", class: "text-link fav-link" });
            function paint() {
              const on = svc.isFavorite(q.id);
              ui.clear(favBtn);
              favBtn.appendChild(icon("star", 15));
              favBtn.appendChild(h("span", { text: on ? "已收藏" : "收藏本题" }));
              favBtn.classList.toggle("is-on", on);
              favBtn.setAttribute("aria-pressed", on ? "true" : "false");
            }
            paint();
            favBtn.addEventListener("click", function () { svc.toggleFavorite(q); paint(); ui.toast(svc.isFavorite(q.id) ? "已收藏本题" : "已取消收藏", "info"); });
            return favBtn;
          })()
        )
      ));
      det.appendChild(body);
      return det;
    }

    function renderReview() {
      ui.clear(reviewSection);
      const wrongCount = questions.filter(isWrong).length;
      const markCount = questions.filter(function (q) { return record.marks && record.marks[q.id]; }).length;
      const filters = [
        { key: "all", label: "全部 " + questions.length },
        { key: "wrong", label: "错题 / 待加强 " + wrongCount },
        { key: "marked", label: "标记 " + markCount }
      ];
      reviewSection.appendChild(h("div", { class: "section-head review-head" },
        h("div", {},
          h("p", { class: "eyebrow", text: "逐题复盘" }),
          h("h2", { class: "section-title", text: "答案、解析与参考来源" })
        ),
        h("div", { class: "chip-row" }, filters.map(function (f) {
          return h("button", {
            type: "button", class: "pick-chip" + (reviewFilter === f.key ? " is-on" : ""), "aria-pressed": reviewFilter === f.key ? "true" : "false",
            onclick: function () { reviewFilter = f.key; renderReview(); }
          }, f.label);
        }))
      ));
      let list = questions;
      if (reviewFilter === "wrong") list = questions.filter(isWrong);
      if (reviewFilter === "marked") list = questions.filter(function (q) { return record.marks && record.marks[q.id]; });
      if (!list.length) {
        reviewSection.appendChild(ui.emptyState({ icon: "check-circle", title: reviewFilter === "wrong" ? "这一卷没有错题" : "没有标记过的题目", text: reviewFilter === "wrong" ? "客观题全部答对，主观题也都拿到了自评分。" : "考试中点亮「标记本题」的题目会集中显示在这里。" }));
        return;
      }
      const box = h("div", { class: "review-list" });
      list.forEach(function (q) { box.appendChild(buildReviewItem(q)); });
      reviewSection.appendChild(box);
    }
    renderReview();

    return { el: frag, title: (subject ? subject.name : "模拟考试") + " · " + svc.paperLabel(record) + " · 成绩与复盘" };
  };

  /* ───────────────────────── 考试记录 ───────────────────────── */

  CCAA.views.history = function (ctx) {
    const svc = CCAA.services;
    svc.syncExam();
    let filter = ctx.query.subject && CCAA.SUBJECT_MAP[ctx.query.subject] ? ctx.query.subject : "all";

    const frag = h("div", { class: "page history-page" },
      ui.pageHead({
        eyebrow: "考试记录",
        title: "每一次整卷，都留下复盘依据",
        desc: "这里保存你在本机做过的每一场模拟考试：固定卷号、历史校准卷标注、得分、结论、用时与逐题复盘入口（旧版记录标为「旧版整卷」，历史校准卷单独标注、不占用固定卷号）。数据只存在这台设备的浏览器中。",
        actions: [ui.linkBtn("#/data", "数据备份与恢复", "btn-ghost", "shield")]
      })
    );

    const listHost = h("div", { class: "history-host" });
    const chips = h("div", { class: "chip-row history-filter" });
    const options = [{ id: "all", label: "全部" }].concat(CCAA.SUBJECTS.map(function (s) { return { id: s.id, label: s.short }; }));
    options.forEach(function (o) {
      chips.appendChild(h("button", {
        type: "button", class: "pick-chip" + (filter === o.id ? " is-on" : ""), "aria-pressed": filter === o.id ? "true" : "false",
        onclick: function () { filter = o.id; renderList(); }
      }, o.label));
    });
    frag.appendChild(chips);
    frag.appendChild(listHost);

    function renderList() {
      Array.prototype.forEach.call(chips.children, function (b, i) { const on = options[i].id === filter; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", on ? "true" : "false"); });
      ui.clear(listHost);
      const all = svc.listExams();
      const list = all.filter(function (r) { return filter === "all" || r.subject === filter; });
      if (!all.length) {
        listHost.appendChild(h("div", { class: "card card-pad" }, ui.emptyState({
          icon: "timer", title: "还没有考试记录",
          text: "完成一份 120 分钟的整卷后，成绩、主观题自评与错题复盘都会自动保存在这里。",
          action: ui.linkBtn("#/exam", "去完成第一份整卷", "btn-primary", "timer")
        })));
        return;
      }
      if (!list.length) {
        listHost.appendChild(h("div", { class: "card card-pad" }, ui.emptyState({
          icon: "compass", title: "这科还没有考试记录",
          text: "换一个科目筛选，或去做一份本科整卷。",
          action: ui.linkBtn("#/exam/intro?subject=" + filter, "开始本科整卷", "btn-primary", "timer")
        })));
        return;
      }
      let judged = 0, passed = 0;
      const rows = h("div", { class: "history-list" });
      list.forEach(function (r) {
        const g = svc.gradeExam(r);
        if (g.pass !== null) { judged += 1; if (g.pass) passed += 1; }
        const s = CCAA.SUBJECT_MAP[r.subject];
        rows.appendChild(h("a", { class: "history-row card", href: "#/exam/result?id=" + encodeURIComponent(r.id) },
          h("div", { class: "history-row-main" },
            h("div", { class: "history-row-title" },
              h("span", { class: "subject-dot", style: { background: s ? s.accent : "#2f5fe0" } }),
              h("strong", { text: s ? s.name : "模拟考试" }),
              h("span", { class: "chip chip-paper", text: svc.paperLabel(r) }),
              r.autoSubmitted ? h("span", { class: "pill pill-pending" }, icon("clock", 13), "超时自动交卷") : null
            ),
            h("p", { class: "history-row-meta", text: E.formatDateTime(r.submittedAt) + " 交卷 · 用时 " + E.formatDuration(r.durationMs) + " · " + r.paper.length + " 题" })
          ),
          h("div", { class: "history-row-score" },
            h("strong", { text: g.subjective.allAssessed ? g.total + " 分" : "客观 " + g.objective.total + " 分" }),
            h("span", { text: g.subjective.allAssessed ? "满分 " + g.max + " · 主观 " + g.subjective.earned + "/" + g.subjective.max : "主观待自评 " + g.subjective.pendingCount + " 题" })
          ),
          h("div", { class: "history-row-verdict" }, ui.passPill(g.pass)),
          h("span", { class: "history-row-go" }, icon("chevron-right", 18))
        ));
      });
      listHost.appendChild(h("p", { class: "history-summary", text: "共 " + list.length + " 场" + (judged ? "，已判定 " + judged + " 场，其中达到合格线 " + passed + " 场。" : "，均待主观题自评后判定是否合格。") }));
      listHost.appendChild(rows);
    }
    renderList();

    return { el: frag };
  };
})();
