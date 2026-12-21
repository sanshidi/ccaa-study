/* 研习室 · 专项练习：筛选配置 + 答题会话（即时反馈、错题自动进出、收藏、主观题自评） */
(function () {
  "use strict";
  const CCAA = (globalThis.CCAA = globalThis.CCAA || {});
  const ui = CCAA.ui;
  const h = ui.h;
  const icon = ui.icon;
  const L = CCAA.links;
  const E = CCAA.engine;
  CCAA.views = CCAA.views || {};

  function splitList(s) {
    return String(s || "").split(",").map(function (x) { return x.trim(); }).filter(Boolean);
  }

  /* ───────────────────────── 配置页 ───────────────────────── */

  let cfg = { subject: "general", chapters: [], types: [], count: 10, order: "smart" };

  CCAA.views.practice = function (ctx) {
    const svc = CCAA.services;
    const q = ctx.query || {};
    const subjects = CCAA.SUBJECTS;

    // 用查询参数或上次配置初始化
    if (q.subject && CCAA.SUBJECT_MAP[q.subject]) {
      cfg = { subject: q.subject, chapters: [], types: [], count: q.count ? Number(q.count) : 10, order: q.order || "smart" };
      const validCh = (CCAA.SUBJECT_MAP[q.subject].chapters || []).map(function (c) { return c.id; });
      cfg.chapters = splitList(q.chapters).filter(function (id) { return validCh.indexOf(id) !== -1; });
      cfg.types = splitList(q.types).filter(function (t) { return !!CCAA.TYPES[t]; });
    } else if (!CCAA.SUBJECT_MAP[cfg.subject]) {
      cfg = { subject: "general", chapters: [], types: [], count: 10, order: "smart" };
    }
    const state = cfg;
    const host = h("div", { class: "practice-config-host" });

    function pool() {
      const bank = (CCAA.BANK || {})[state.subject];
      const qs = bank && bank.questions ? bank.questions : [];
      return qs.filter(function (x) {
        if (state.chapters.length && state.chapters.indexOf(x.chapter) === -1) return false;
        if (state.types.length && state.types.indexOf(x.type) === -1) return false;
        return true;
      });
    }

    function buildConfig() {
      const subject = CCAA.SUBJECT_MAP[state.subject];
      const bank = (CCAA.BANK || {})[state.subject];
      const all = bank && bank.questions ? bank.questions : [];
      const filtered = pool();
      const take = state.count > 0 ? Math.min(state.count, filtered.length) : filtered.length;
      const startHref = L.practiceHref({
        mode: "smart", subject: state.subject, chapters: state.chapters, types: state.types,
        count: state.count, order: state.order
      });

      const card = h("div", { class: "card card-pad practice-config" });

      // 1 科目
      card.appendChild(h("div", { class: "cfg-block" },
        h("h3", { class: "cfg-title" }, h("span", { class: "cfg-no", text: "1" }), h("span", { text: "选择科目" })),
        h("div", { class: "subject-pick" }, subjects.map(function (s) {
          const b = (CCAA.BANK || {})[s.id];
          const n = b && b.questions ? b.questions.length : 0;
          const on = s.id === state.subject;
          return h("button", {
            type: "button", class: "subject-pick-btn" + (on ? " is-on" : ""), "aria-pressed": on ? "true" : "false",
            style: { "--accent": s.accent },
            onclick: function () {
              if (state.subject === s.id) return;
              state.subject = s.id; state.chapters = []; state.types = [];
              refresh();
            }
          },
            h("span", { class: "subject-pick-dot", style: { background: s.accent } }),
            h("span", { class: "subject-pick-main" }, h("strong", { text: s.short }), h("span", { text: s.name })),
            h("span", { class: "subject-pick-count", text: n + " 题" })
          );
        }))
      ));

      // 2 章节
      const chChips = h("div", { class: "chip-row" });
      chChips.appendChild(h("button", {
        type: "button", class: "pick-chip" + (state.chapters.length === 0 ? " is-on" : ""), "aria-pressed": state.chapters.length === 0 ? "true" : "false",
        onclick: function () { state.chapters = []; refresh(); }
      }, "全部章节"));
      (subject.chapters || []).forEach(function (c) {
        const n = all.filter(function (x) { return x.chapter === c.id; }).length;
        const on = state.chapters.indexOf(c.id) !== -1;
        chChips.appendChild(h("button", {
          type: "button", class: "pick-chip" + (on ? " is-on" : ""), "aria-pressed": on ? "true" : "false",
          onclick: function () {
            const i = state.chapters.indexOf(c.id);
            if (i === -1) state.chapters.push(c.id); else state.chapters.splice(i, 1);
            refresh();
          }
        }, c.title + " · " + n));
      });
      card.appendChild(h("div", { class: "cfg-block" },
        h("h3", { class: "cfg-title" }, h("span", { class: "cfg-no", text: "2" }), h("span", { text: "章节范围" }), h("span", { class: "cfg-hint", text: "可不选＝全部章节，可选多个" })),
        chChips
      ));

      // 3 题型（统计基于已选章节）
      const chFiltered = all.filter(function (x) { return !state.chapters.length || state.chapters.indexOf(x.chapter) !== -1; });
      const typeChips = h("div", { class: "chip-row" });
      typeChips.appendChild(h("button", {
        type: "button", class: "pick-chip" + (state.types.length === 0 ? " is-on" : ""), "aria-pressed": state.types.length === 0 ? "true" : "false",
        onclick: function () { state.types = []; refresh(); }
      }, "全部题型"));
      CCAA.TYPE_ORDER.forEach(function (t) {
        const n = chFiltered.filter(function (x) { return x.type === t; }).length;
        if (!n) return;
        const on = state.types.indexOf(t) !== -1;
        typeChips.appendChild(h("button", {
          type: "button", class: "pick-chip" + (on ? " is-on" : ""), "aria-pressed": on ? "true" : "false",
          onclick: function () {
            const i = state.types.indexOf(t);
            if (i === -1) state.types.push(t); else state.types.splice(i, 1);
            refresh();
          }
        }, CCAA.TYPES[t].label + " · " + n));
      });
      card.appendChild(h("div", { class: "cfg-block" },
        h("h3", { class: "cfg-title" }, h("span", { class: "cfg-no", text: "3" }), h("span", { text: "题型" })),
        typeChips
      ));

      // 4 数量 + 5 顺序
      const counts = [5, 10, 15, 20, 0];
      const countRow = h("div", { class: "seg-row" });
      counts.forEach(function (c) {
        const on = state.count === c;
        countRow.appendChild(h("button", {
          type: "button", class: "seg-btn" + (on ? " is-on" : ""), "aria-pressed": on ? "true" : "false",
          onclick: function () { state.count = c; refresh(); }
        }, c === 0 ? "全部" : c + " 题"));
      });
      const orders = [{ v: "smart", label: "智能 · 未做优先" }, { v: "bank", label: "题库顺序" }, { v: "random", label: "随机" }];
      const orderRow = h("div", { class: "seg-row" });
      orders.forEach(function (o) {
        const on = state.order === o.v;
        orderRow.appendChild(h("button", {
          type: "button", class: "seg-btn" + (on ? " is-on" : ""), "aria-pressed": on ? "true" : "false",
          onclick: function () { state.order = o.v; refresh(); }
        }, o.label));
      });
      card.appendChild(h("div", { class: "cfg-two" },
        h("div", { class: "cfg-block" }, h("h3", { class: "cfg-title" }, h("span", { class: "cfg-no", text: "4" }), h("span", { text: "数量" })), countRow),
        h("div", { class: "cfg-block" }, h("h3", { class: "cfg-title" }, h("span", { class: "cfg-no", text: "5" }), h("span", { text: "抽题顺序" })), orderRow)
      ));

      // 开始
      const summaryText = filtered.length
        ? "当前筛选共 " + filtered.length + " 题，本次抽取 " + take + " 题。"
        : "当前筛选下没有题目，请放宽章节或题型。";
      const hotHref = L.practiceHref({
        mode: "hot", subject: state.subject, chapters: state.chapters, types: state.types, count: state.count
      });
      const hotActive = svc.hotSummary({ subject: state.subject, chapters: state.chapters, types: state.types }).active;
      card.appendChild(h("div", { class: "cfg-start" },
        h("div", { class: "cfg-summary" }, icon("target", 18), h("span", { text: summaryText }),
          h("span", { class: "cfg-summary-sub", text: "单选、判断点选即判；多选全对才得分；主观题对照要点自评。" })
        ),
        filtered.length
          ? h("div", { class: "cfg-start-actions" },
              h("a", { class: "btn btn-soft btn-lg", href: hotHref, id: "start-hot", title: "按你在本站的作答记录，把练得多、错得多的题排在前面" }, icon("target", 18), h("span", { text: "常考题型 · 抽 " + take + " 题" })),
              h("a", { class: "btn btn-primary btn-lg", href: startHref, id: "start-practice" }, icon("play", 19), h("span", { text: "开始练习 · " + take + " 题" }))
            )
          : h("button", { type: "button", class: "btn btn-primary btn-lg", disabled: true }, h("span", { text: "没有可练的题目" }))
      ));
      if (filtered.length) {
        card.appendChild(h("p", { class: "cfg-hot-note", text: hotActive
          ? "常考题型：当前筛选范围内已有 " + hotActive + " 道题带作答或整卷记录，会按「作答次数 + 答错次数 × 3 + 整卷出现 × 2 + 仍在错题本 × 4」自动排到最前（只统计你本站的学习记录，不代表外部考频）。"
          : "常考题型：当前筛选范围内还没有作答记录，会先按题库顺序出题；做几道题后自动按练习与答错次数排序（只统计你本站的学习记录，不代表外部考频）。" }));
      }

      return card;
    }

    function refresh() {
      ui.clear(host);
      host.appendChild(buildConfig());
    }

    const frag = h("div", { class: "page practice-page" },
      ui.pageHead({
        eyebrow: "专项练习",
        title: "按自己的薄弱点，抽一组题",
        desc: "选科目、章节或题型，提交后立即看到解析与关联知识点；答错的题自动进入错题本，重练答对后自动移出。"
      })
    );

    // 快速入口：错题重练 / 收藏重练
    const wTotal = svc.wrongCount();
    const fTotal = svc.favCount();
    frag.appendChild(h("div", { class: "quick-grid" },
      h("div", { class: "quick-card card" },
        h("span", { class: "quick-icon quick-mint" }, icon("refresh", 22)),
        h("div", { class: "quick-main" },
          h("h2", { class: "quick-title", text: "错题重练" }),
          h("p", { class: "quick-text", text: wTotal ? "错题本里现有 " + wTotal + " 道题。可「重练」（答对即移出）或「复刷」（连续答对 2 次才移出，适合反复巩固）。" : "错题本还是空的。练习或整卷中答错的题会自动收进来。" })
        ),
        wTotal
          ? h("div", { class: "quick-actions" },
              h("a", { class: "btn btn-primary btn-sm", href: L.practiceHref({ mode: "drill", count: 0 }), id: "quick-drill" }, icon("refresh", 16), h("span", { text: "复刷全部 " + wTotal + " 题" })),
              h("a", { class: "btn btn-soft btn-sm", href: L.practiceHref({ mode: "wrong", count: 10 }) }, icon("play", 15), h("span", { text: "重练 " + Math.min(10, wTotal) + " 题" }))
            )
          : h("a", { class: "btn btn-ghost btn-sm", href: "#/wrong" }, h("span", { text: "查看错题本" }))
      ),
      h("div", { class: "quick-card card" },
        h("span", { class: "quick-icon quick-amber" }, icon("star", 22)),
        h("div", { class: "quick-main" },
          h("h2", { class: "quick-title", text: "收藏重练" }),
          h("p", { class: "quick-text", text: fTotal ? "已收藏 " + fTotal + " 道题，集中重练标记过的重点。" : "还没有收藏。练习时点题目右上角的星标即可收藏。" })
        ),
        fTotal
          ? h("a", { class: "btn btn-soft", href: L.practiceHref({ mode: "fav", count: 0 }) }, icon("play", 16), h("span", { text: "全部重练" }))
          : h("span", { class: "quick-empty", text: "暂无收藏" })
      )
    ));

    // 常考题型：按本站在练习 / 整卷 / 错题本里的记录自动排序（不使用任何外部考频）
    const hotInfo = svc.hotSummary({});
    const hotTypes = hotInfo.types.filter(function (t) { return t.active > 0; })
      .map(function (t) { return t.label + " " + t.active + " 题"; }).slice(0, 3).join(" · ");
    frag.appendChild(h("div", { class: "quick-card card quick-hot-card", id: "hot-card" },
      h("span", { class: "quick-icon quick-flame" }, icon("target", 22)),
      h("div", { class: "quick-main" },
        h("h2", { class: "quick-title", text: "常考题型" }),
        h("p", { class: "quick-text", text: hotInfo.active
          ? "按你在本站的作答记录自动排序：已作答 " + hotInfo.seen + " 次、整卷出现 " + hotInfo.exams + " 次，练得越多、错得越多的题排越前。"
          : "按你在本站的作答记录自动排序，把练得多、错得多的题挑出来优先练。先做几道题，这里就会出现排序。" }),
        hotInfo.active
          ? h("p", { class: "quick-sub", text: "高频题型：" + hotTypes + "（五科范围；下方配置里还能按当前科目 / 章节 / 题型筛选）" })
          : null
      ),
      hotInfo.active
        ? h("a", { class: "btn btn-primary btn-sm", href: L.practiceHref({ mode: "hot", count: 10 }), id: "quick-hot" }, icon("target", 16), h("span", { text: "练最常考的 " + Math.min(10, hotInfo.active) + " 题" }))
        : h("span", { class: "quick-empty", text: "暂无作答记录" })
    ));

    // 历年考情分析入口：第三方公开预览页的重复考点统计（只读，不参与本页抽题）
    frag.appendChild(h("div", { class: "quick-card card quick-trends-card", id: "trends-card" },
      h("span", { class: "quick-icon quick-indigo" }, icon("trending", 22)),
      h("div", { class: "quick-main" },
        h("h2", { class: "quick-title", text: "历年考情分析" }),
        h("p", { class: "quick-text", text: "按科目与年份查看第三方公开预览页里重复出现的考点，附来源页题序、对应讲义与本站原创变式随堂卡；只数预览样本，不代表官方考频，不做押题。" })
      ),
      h("a", { class: "btn btn-soft btn-sm", href: "#/trends", id: "quick-trends" }, icon("trending", 16), h("span", { text: "查看考情分析" }))
    ));

    refresh();
    frag.appendChild(host);
    return { el: frag };
  };

  /* ───────────────────────── 答题会话 ───────────────────────── */

  CCAA.views.practiceRun = function (ctx) {
    const svc = CCAA.services;
    const q = ctx.query || {};
    const mode = ["smart", "wrong", "fav", "ids", "drill", "hot"].indexOf(q.mode) !== -1 ? q.mode : "smart";
    const built = svc.buildPractice({
      mode: mode,
      subject: q.subject || undefined,
      chapters: splitList(q.chapters),
      types: splitList(q.types),
      count: q.count ? Number(q.count) : 0,
      order: q.order || "smart",
      ids: q.ids || ""
    });

    const page = h("div", { class: "page run-page" });

    if (built.error || !built.questions.length) {
      let title = "当前筛选下没有题目", text = "换一个章节或题型再试试。", action = ui.linkBtn("#/practice", "调整筛选", "btn-primary", "target");
      if (mode === "wrong") {
        title = "错题本里暂时没有题目";
        text = "做专项练习或整卷时答错的题会自动收进来；重练答对后会自动移出。";
        action = ui.linkBtn("#/practice", "去专项练习", "btn-primary", "target");
      } else if (mode === "fav") {
        title = "收藏夹还是空的";
        text = "练习或复盘时点题目右上角的「收藏」，就能在这里集中重练。";
        action = ui.linkBtn("#/practice", "去专项练习", "btn-primary", "target");
      } else if (mode === "ids") {
        title = "没有找到这些题目";
        text = "题目可能已从题库移除，回到错题本重新选择。";
        action = ui.linkBtn("#/wrong", "回到错题本", "btn-primary", "notebook");
      } else if (mode === "drill") {
        title = "错题本里暂时没有需要复刷的题目";
        text = "做专项练习或整卷时答错的题会自动收进来；复刷时连续答对 2 次才会移出。";
        action = ui.linkBtn("#/practice", "去专项练习", "btn-primary", "target");
      } else if (mode === "hot") {
        title = "当前筛选下没有题目";
        text = "换一个科目、章节或题型再试试。";
        action = ui.linkBtn("#/practice", "调整筛选", "btn-primary", "target");
      }
      page.appendChild(ui.emptyState({ icon: "compass", title: title, text: text, action: action }));
      return { el: page, title: title };
    }

    const questions = built.questions;
    const total = questions.length;
    const subjectMeta = built.subject ? CCAA.SUBJECT_MAP[built.subject] : null;
    let modeTitle = "专项练习";
    if (mode === "wrong") modeTitle = built.fallback ? "智能练习" : "错题重练";
    else if (mode === "fav") modeTitle = "收藏重练";
    else if (mode === "ids") modeTitle = "单题重练";
    else if (mode === "drill") modeTitle = "错题复刷";
    else if (mode === "hot") modeTitle = "常考题型";
    const runTitle = (subjectMeta ? subjectMeta.short + " · " : (mode === "wrong" || mode === "fav" || mode === "ids" || mode === "drill" || mode === "hot" ? "" : "五科 · ")) + modeTitle;

    const ctxTitle = subjectMeta ? subjectMeta.name + " · " + modeTitle : modeTitle;
    ctx.setTitle(ctxTitle);

    let idx = 0;
    let finished = null;
    const results = {};   // qid -> { correct, mine, mastered }
    const revealed = {};  // 主观题是否展开参考要点
    let pending = [];     // 多选题当前勾选

    const topHost = h("div", { class: "run-top-host" });
    const cardHost = h("div", { class: "run-card-host" });
    page.appendChild(topHost);
    page.appendChild(cardHost);

    const meta = (function () {
      const parts = ["共 " + total + " 题"];
      if (mode === "drill") parts.push("连续答对 " + svc.drillNeed() + " 次移出错题本，答错连对清零并继续保留");
      else if (mode === "hot") parts.push("按你的作答与答错次数自动排序，练得多、错得多的题排在前面（仅统计本站记录）");
      else if (mode === "wrong" && built.fallback) parts.push("错题本暂无错题，本次自动改为智能练习");
      else if (mode === "wrong") parts.push("答对即移出错题本，答错保留并累计次数");
      else if (mode === "fav") parts.push("答错的题会进入错题本");
      else if (mode === "ids") parts.push("答完自动返回结果");
      else parts.push("提交后立即反馈，错题自动进入错题本");
      if (!built.subject) parts.push("五科混合");
      return parts.join(" · ");
    })();

    function counts() {
      const done = Object.keys(results).length;
      let correct = 0;
      Object.keys(results).forEach(function (id) { if (results[id].correct) correct += 1; });
      return { done: done, correct: correct, wrong: done - correct };
    }

    function renderTop() {
      const c = counts();
      ui.clear(topHost);
      topHost.appendChild(h("div", { class: "run-top card" },
        h("div", { class: "run-top-main" },
          h("p", { class: "eyebrow", text: "专项练习 · " + (subjectMeta ? subjectMeta.name : "五科") }),
          h("h1", { class: "run-title", text: runTitle }),
          h("p", { class: "run-sub", text: meta })
        ),
        h("div", { class: "run-top-side" },
          h("div", { class: "run-stat" },
            h("span", { class: "run-stat-num", text: c.done + " / " + total }),
            h("span", { class: "run-stat-label", text: "已答 · 答对 " + c.correct + " · 答错 " + c.wrong })
          ),
          ui.progressBar(c.done, total, "progress-mint", "已答题数"),
          h("button", { type: "button", class: "btn btn-ghost btn-sm", onclick: quit }, icon("x", 15), h("span", { text: "退出练习" }))
        )
      ));
    }

    function quit() {
      const c = counts();
      if (c.done === 0) { CCAA.app.go("/practice"); return; }
      ui.confirm({
        title: "退出本次练习？",
        body: h("p", { text: "已完成 " + c.done + " 题。退出后本次练习不会记入「近期记录」，已产生的错题本与收藏变动仍会保留。" }),
        confirmLabel: "退出练习", cancelLabel: "继续做题", danger: true
      }).then(function (yes) { if (yes) CCAA.app.go("/practice"); });
    }

    function finish() {
      const c = counts();
      if (c.done === 0) {
        ui.toast("还没有作答任何题目", "warn");
        return;
      }
      if (c.done < total) {
        ui.confirm({
          title: "提前结束练习？",
          body: h("p", { text: "还有 " + (total - c.done) + " 题未作答。已作答的 " + c.done + " 题会计入本次记录。" }),
          confirmLabel: "结束并查看结果", cancelLabel: "继续做题"
        }).then(function (yes) { if (yes) doFinish(); });
      } else {
        doFinish();
      }
    }

    function doFinish() {
      const c = counts();
      finished = { done: c.done, correct: c.correct, wrong: c.wrong };
      svc.finishPractice({
        subject: built.subject || null, mode: mode, total: c.done, correct: c.correct,
        title: (mode === "smart" ? "专项练习" : modeTitle)
      });
      renderSummary();
    }

    /* ───── 题目渲染 ───── */

    function optionClass(q, o, done, mine) {
      if (!done) return "opt" + (mine.indexOf(o.key) !== -1 ? " opt-selected" : "");
      const isMine = mine.indexOf(o.key) !== -1;
      const isRight = (q.answer || []).indexOf(o.key) !== -1;
      if (isRight && isMine) return "opt opt-correct opt-mine";
      if (isRight) return "opt opt-correct";
      if (isMine) return "opt opt-wrong";
      return "opt opt-dim";
    }

    function renderQuestion(scrollTop) {
      ui.clear(cardHost);
      const q = questions[idx];
      const res = results[q.id];
      const done = !!res;
      const mine = done ? (res.mine || []) : (q.type === "multi" ? pending : []);
      const favOn = svc.isFavorite(q.id);
      const chMeta = CCAA.CHAPTER_MAP[q.chapter] || { title: q.chapter, subject: q.subject, id: q.chapter };

      const card = h("article", { class: "q-card card" });

      // 元信息行
      card.appendChild(h("div", { class: "q-meta" },
        h("span", { class: "q-index", text: "第 " + (idx + 1) + " / " + total + " 题" }),
        ui.typeChip(q.type, q.score),
        ui.subjectChip(q.subject),
        (function () {
          if (mode !== "drill") return null;
          const wm = svc.wrongMeta(q.id);
          const streak = wm ? wm.streak : 0, rounds = wm ? wm.rounds : 0, need = wm ? wm.need : svc.drillNeed();
          return h("span", { class: "drill-chip" }, icon("refresh", 13), h("span", { text: "连对 " + streak + "/" + need + " · 已复刷 " + rounds + " 次" }));
        })(),
        h("span", { class: "q-point", text: q.point }),
        h("button", {
          type: "button", class: "fav-btn" + (favOn ? " is-on" : ""), "aria-pressed": favOn ? "true" : "false",
          title: favOn ? "取消收藏" : "收藏本题",
          onclick: function () {
            const on = svc.toggleFavorite(q);
            ui.toast(on ? "已收藏本题" : "已取消收藏", "info");
            renderQuestion(false);
          }
        }, icon("star", 17), h("span", { text: favOn ? "已收藏" : "收藏" }))
      ));

      // 题干
      card.appendChild(h("div", { class: "q-stem" }, ui.emphasize(q.stem)));

      // 作答区
      if (E.isObjective(q)) {
        if (q.type === "multi" && !done) {
          card.appendChild(h("p", { class: "q-hint", text: "多选题：选出所有正确项，全部选对才得分。" }));
        }
        const opts = h("div", { class: "opts" + (done ? " is-done" : ""), role: q.type === "multi" ? "group" : "radiogroup", "aria-label": "选项" });
        q.options.forEach(function (o) {
          const on = mine.indexOf(o.key) !== -1;
          const btn = h("button", {
            type: "button",
            class: optionClass(q, o, done, mine),
            disabled: done,
            "aria-pressed": on ? "true" : "false",
            dataset: { key: o.key },
            onclick: function () { chooseOption(q, o.key, done); }
          },
            h("span", { class: "opt-key", text: o.key }),
            h("span", { class: "opt-text" }, ui.emphasize(o.text)),
            done && (q.answer || []).indexOf(o.key) !== -1 ? h("span", { class: "opt-mark opt-mark-ok" }, icon("check", 17)) : null,
            done && mine.indexOf(o.key) !== -1 && (q.answer || []).indexOf(o.key) === -1 ? h("span", { class: "opt-mark opt-mark-bad" }, icon("x", 17)) : null
          );
          opts.appendChild(btn);
        });
        card.appendChild(opts);

        if (q.type === "multi" && !done) {
          const submitBtn = h("button", {
            type: "button", class: "btn btn-primary q-submit", disabled: pending.length === 0,
            onclick: function () { submitMulti(q); }
          }, icon("check", 17), h("span", { text: pending.length ? "提交答案（已选 " + pending.length + " 项）" : "请选择答案" }));
          card.appendChild(h("div", { class: "q-actions" }, submitBtn));
        }

        if (done) card.appendChild(feedbackBlock(q, res));
      } else {
        // 主观题
        card.appendChild(h("p", { class: "q-hint", text: "主观题：先在心里或草稿上列出要点，再对照参考要点自评。本题 " + q.score + " 分。" }));
        if (!revealed[q.id] && !done) {
          card.appendChild(h("div", { class: "q-actions" },
            h("button", { type: "button", class: "btn btn-primary", onclick: function () { revealed[q.id] = true; renderQuestion(false); } }, icon("doc", 17), h("span", { text: "对照参考要点" }))
          ));
        } else {
          card.appendChild(pointsBlock(q));
          if (!done) {
            card.appendChild(h("div", { class: "self-assess" },
              h("p", { class: "self-assess-title", text: "对照之后，这道题你答得怎么样？" }),
              h("div", { class: "self-assess-actions" },
                h("button", { type: "button", class: "btn btn-mint", onclick: function () { submitSubjective(q, true); } }, icon("check", 17), h("span", { text: "答得不错 · 记为掌握" })),
                h("button", { type: "button", class: "btn btn-ghost", onclick: function () { submitSubjective(q, false); } }, icon("refresh", 17), h("span", { text: "还不够熟 · 加入错题本" }))
              ),
              h("p", { class: "q-hint", text: mode === "drill" ? "记为掌握 = 答对：连对次数 +1，满 " + svc.drillNeed() + " 次移出错题本；还不够熟 = 答错：连对清零，继续保留。" : "记为掌握：若在错题本中会被移出；还不够熟：加入错题本并累计次数。" })
            ));
          } else {
            card.appendChild(feedbackBlock(q, res));
          }
        }
      }

      // 底部导航
      const nav = h("div", { class: "run-nav" },
        h("button", { type: "button", class: "btn btn-ghost", disabled: idx === 0, onclick: function () { go(idx - 1); } }, icon("arrow-left", 17), h("span", { text: "上一题" })),
        h("span", { class: "run-nav-mid", text: (idx + 1) + " / " + total }),
        idx < total - 1
          ? h("button", { type: "button", class: "btn btn-primary", onclick: function () { go(idx + 1); } }, h("span", { text: "下一题" }), icon("arrow-right", 17))
          : h("button", { type: "button", class: "btn btn-primary", onclick: finish }, icon("check-circle", 17), h("span", { text: "完成练习" }))
      );
      card.appendChild(nav);

      cardHost.appendChild(card);
      if (scrollTop) {
        const y = topHost.getBoundingClientRect().top + window.scrollY - 84;
        window.scrollTo(0, Math.max(0, y));
      }
    }

    function chooseOption(q, key, done) {
      if (done) return;
      if (q.type === "multi") {
        const i = pending.indexOf(key);
        if (i === -1) pending.push(key); else pending.splice(i, 1);
        pending.sort();
        renderQuestion(false);
        return;
      }
      // 单选 / 判断：点选即判
      const mine = [key];
      const correct = E.isCorrect(q, mine);
      const drillRes = mode === "drill" ? svc.recordDrillResult(q, correct) : (svc.recordPracticeResult(q, correct), null);
      results[q.id] = { correct: correct, mine: mine, drill: drillRes };
      renderTop();
      renderQuestion(false);
    }

    function submitMulti(q) {
      if (!pending.length) return;
      const mine = pending.slice().sort();
      const correct = E.isCorrect(q, mine);
      const drillRes = mode === "drill" ? svc.recordDrillResult(q, correct) : (svc.recordPracticeResult(q, correct), null);
      results[q.id] = { correct: correct, mine: mine, drill: drillRes };
      pending = [];
      renderTop();
      renderQuestion(false);
    }

    function submitSubjective(q, mastered) {
      const drillRes = mode === "drill" ? svc.recordDrillResult(q, mastered) : (svc.recordSubjectivePractice(q, mastered), null);
      results[q.id] = { correct: mastered, mine: null, mastered: mastered, drill: drillRes };
      renderTop();
      renderQuestion(false);
    }

    function pointsBlock(q) {
      const box = h("div", { class: "points-box" },
        h("h4", { class: "points-title" }, icon("list", 17), h("span", { text: "参考要点（共 " + q.points.length + " 条，满分 " + q.score + " 分）" })),
        h("ul", { class: "points-list" }, q.points.map(function (p) {
          return h("li", {}, h("span", { class: "point-text", text: p.text }), h("span", { class: "point-score", text: p.score + " 分" }));
        }))
      );
      return box;
    }

    function feedbackBlock(q, res) {
      const objective = E.isObjective(q);
      const ok = res.correct;
      const box = h("div", { class: "feedback " + (ok ? "feedback-ok" : "feedback-bad") });
      let title, detail;
      const dr = res.drill || null;
      if (objective) {
        title = ok ? "回答正确" : "回答错误";
        if (ok) detail = "答对，+" + q.score + " 分。";
        else {
          const right = (q.answer || []).join("、");
          if (q.type === "multi") {
            const picked = (res.mine || []).join("、");
            const partial = (res.mine || []).length > 0 && (res.mine || []).every(function (k) { return (q.answer || []).indexOf(k) !== -1; });
            detail = "正确答案：" + right + "。你选了 " + picked + (partial ? "（少选）" : "（含错误选项）") + "；多选需全部选对才得分，本题 0 分。";
          } else {
            detail = "正确答案：" + right + "，本题 0 分。";
          }
        }
        if (dr) {
          if (ok) {
            if (dr.already) detail += " 本题已不在错题本中。";
            else if (dr.removed) { title = "回答正确 · 已攻克"; detail += " 已连续答对 " + dr.need + " 次，移出错题本。"; }
            else { title = "回答正确 · 连对 " + dr.streak + "/" + dr.need; detail += " 再连续答对 " + (dr.need - dr.streak) + " 次即可移出错题本。"; }
          } else {
            title = "回答错误 · 连对清零";
            detail += " 连对回到 0/" + dr.need + "，继续留在错题本。";
          }
        }
      } else {
        if (dr) {
          if (ok) {
            if (dr.already) { title = "已记为掌握"; detail = "本题已不在错题本中。"; }
            else if (dr.removed) { title = "已记为掌握 · 已攻克"; detail = "连续答对 " + dr.need + " 次，已移出错题本。"; }
            else { title = "已记为掌握 · 连对 " + dr.streak + "/" + dr.need; detail = "再连续掌握 " + (dr.need - dr.streak) + " 次即可移出错题本。"; }
          } else { title = "还不够熟 · 连对清零"; detail = "继续留在错题本，下一轮复刷再练一次。"; }
        } else {
          title = ok ? "已记为掌握" : "已加入错题本";
          detail = ok ? "若这道题在错题本中，已为你移出。" : "对照参考要点再回看一遍，下次重练答对即可移出。";
        }
      }
      box.appendChild(h("div", { class: "feedback-head" },
        h("span", { class: "feedback-icon" }, icon(ok ? "check-circle" : "x-circle", 20)),
        h("strong", { text: title }),
        h("span", { class: "feedback-detail", text: detail })
      ));

      const body = h("div", { class: "feedback-body" });
      if (!objective) body.appendChild(pointsBlock(q));
      body.appendChild(h("div", { class: "explain" },
        h("h4", { class: "explain-title", text: objective ? "解析" : "解题思路与评分说明" }),
        h("p", { class: "explain-text" }, ui.emphasize(q.explanation))
      ));
      body.appendChild(h("div", { class: "feedback-foot" },
        h("span", { class: "source-text" }, icon("doc", 14), h("span", { text: "参考来源：" + q.source })),
        h("a", { class: "text-link", href: L.learnHref(q.subject, q.chapter) }, icon("book", 15), h("span", { text: "回看知识点：" + (CCAA.CHAPTER_MAP[q.chapter] ? CCAA.CHAPTER_MAP[q.chapter].title : q.chapter) }))
      ));
      box.appendChild(body);
      return box;
    }

    function go(i) {
      if (i < 0 || i >= total) return;
      idx = i;
      pending = [];
      renderQuestion(true);
    }

    /* ───── 完成摘要 ───── */

    function renderSummary() {
      ui.clear(topHost);
      ui.clear(cardHost);
      const f = finished;
      const acc = f.done > 0 ? Math.round((f.correct / f.done) * 100) : 0;
      const wrongQs = questions.filter(function (q) { return results[q.id] && !results[q.id].correct; });

      const ring = h("div", { class: "score-ring", style: { background: "conic-gradient(var(--mint) " + (acc * 3.6) + "deg, var(--line) 0deg)" }, role: "img", "aria-label": "正确率 " + acc + "%" },
        h("div", { class: "score-ring-inner" },
          h("strong", { text: acc + "%" }),
          h("span", { text: "正确率" })
        )
      );

      const isDrill = mode === "drill";
      const remaining = isDrill ? questions.filter(function (q) { return !!svc.getWrong()[q.id]; }) : [];
      const cleared = isDrill ? questions.length - remaining.length : 0;
      let summaryActions;
      if (isDrill) {
        summaryActions = [
          remaining.length
            ? h("a", { class: "btn btn-primary", id: "drill-again", href: L.practiceHref({ mode: "drill", ids: remaining.map(function (q) { return q.id; }) }) }, icon("refresh", 17), h("span", { text: "再来一轮 · 剩余 " + remaining.length + " 题" }))
            : h("span", { class: "pill pill-pass", id: "drill-cleared" }, icon("check-circle", 15), "本轮题目全部攻克，已移出错题本"),
          h("a", { class: "btn btn-soft", href: "#/wrong" }, icon("notebook", 16), h("span", { text: "查看错题本" })),
          h("a", { class: "btn btn-ghost", href: "#/practice" }, h("span", { text: "返回专项练习" }))
        ];
      } else {
        summaryActions = [
          wrongQs.length
            ? h("a", { class: "btn btn-primary", href: L.practiceHref({ mode: "ids", ids: wrongQs.map(function (q) { return q.id; }) }) }, icon("refresh", 17), h("span", { text: "重练本次错题 · " + wrongQs.length + " 题" }))
            : h("span", { class: "pill pill-pass" }, icon("check-circle", 15), "本次作答全部正确"),
          h("a", { class: "btn btn-soft", href: L.practiceHref({ mode: mode, subject: built.subject || undefined, chapters: q.chapters ? splitList(q.chapters) : undefined, types: q.types ? splitList(q.types) : undefined, count: built.questions.length, order: q.order || "smart" }) }, icon("play", 16), h("span", { text: "再练一组" })),
          h("a", { class: "btn btn-ghost", href: "#/practice" }, h("span", { text: "返回专项练习" }))
        ];
      }
      const summary = h("section", { class: "card card-pad run-summary" },
        h("div", { class: "run-summary-top" },
          ring,
          h("div", { class: "run-summary-main" },
            h("p", { class: "eyebrow", text: isDrill ? "复刷完成" : "练习完成" }),
            h("h1", { class: "run-title", text: runTitle }),
            h("p", { class: "run-sub", text: "作答 " + f.done + " 题（共 " + total + " 题） · 答对 " + f.correct + " · 答错 " + f.wrong + (f.done < total ? " · 未作答 " + (total - f.done) : "") + (isDrill ? " · 已攻克 " + cleared + " 题 · 仍在错题本 " + remaining.length + " 题" : "") }),
            isDrill
              ? h("p", { class: "run-sub", text: "复刷规则：连续答对 " + svc.drillNeed() + " 次才移出错题本；本轮答对但未满 " + svc.drillNeed() + " 连对的题仍留在错题本，可点「再来一轮」继续巩固。" })
              : null,
            h("div", { class: "run-summary-actions" }, summaryActions)
          )
        )
      );

      if (wrongQs.length) {
        const list = h("div", { class: "review-list" });
        wrongQs.forEach(function (q) {
          const r = results[q.id];
          list.appendChild(h("div", { class: "review-item" },
            h("div", { class: "review-item-head" },
              ui.typeChip(q.type, q.score),
              h("strong", { class: "review-item-point", text: q.point }),
              E.isObjective(q) ? h("span", { class: "review-item-ans", text: "正确答案：" + (q.answer || []).join("、") }) : h("span", { class: "review-item-ans", text: "自评：还不够熟" })
            ),
            h("p", { class: "review-item-stem", text: q.stem }),
            h("p", { class: "review-item-expl" }, ui.emphasize(q.explanation)),
            h("a", { class: "text-link", href: L.learnHref(q.subject, q.chapter) }, icon("book", 15), h("span", { text: "回看：" + (CCAA.CHAPTER_MAP[q.chapter] ? CCAA.CHAPTER_MAP[q.chapter].title : q.chapter) }))
          ));
        });
        summary.appendChild(h("div", { class: "run-summary-wrong" },
          h("h2", { class: "section-title", text: "这次答错的 " + wrongQs.length + " 题" }),
          h("p", { class: "muted-text", text: mode === "drill" ? "这些题本轮答错或未作答，连对已清零，继续留在错题本；下一轮复刷时再次出现。" : "客观题已收入错题本；答对一次就会自动移出。主观题已加入错题本，重练时「记为掌握」即可移出。" }),
          list
        ));
      }
      cardHost.appendChild(summary);
      window.scrollTo(0, 0);
    }

    renderTop();
    renderQuestion(false);
    return { el: page };
  };
})();
