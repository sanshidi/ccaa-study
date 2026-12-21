/* 研习室 · 错题本：错题 / 收藏两个视图，支持按科目筛选、单题重练、移出与取消收藏 */
(function () {
  "use strict";
  const CCAA = (globalThis.CCAA = globalThis.CCAA || {});
  const ui = CCAA.ui;
  const h = ui.h;
  const icon = ui.icon;
  const L = CCAA.links;
  const E = CCAA.engine;
  CCAA.views = CCAA.views || {};

  let state = { tab: null, subject: "all" };

  CCAA.views.wrong = function (ctx) {
    const svc = CCAA.services;
    const q = ctx.query || {};
    if (q.tab === "fav" || q.tab === "wrong") state.tab = q.tab;
    if (q.subject && CCAA.SUBJECT_MAP[q.subject]) state.subject = q.subject;
    else if (q.subject === "all") state.subject = "all";
    if (state.tab !== "fav") state.tab = "wrong";
    if (state.subject !== "all" && !CCAA.SUBJECT_MAP[state.subject]) state.subject = "all";

    const frag = h("div", { class: "page wrong-page" },
      ui.pageHead({
        eyebrow: "错题本",
        title: "把错过的题，变成会做的题",
        desc: "答错自动进入错题本。重练答对即移出；复刷需连续答对 2 次才移出，适合反复巩固。收藏的题单独归类。",
        actions: [ui.linkBtn("#/practice", "去专项练习", "btn-primary", "target")]
      })
    );

    const wAll = svc.wrongCount();
    const fAll = svc.favCount();

    // 切换：错题 / 收藏
    const tabs = h("div", { class: "wb-tabs", role: "tablist", "aria-label": "错题本视图" },
      (function () {
        const t = h("button", { type: "button", class: "wb-tab" + (state.tab === "wrong" ? " is-on" : ""), role: "tab", "aria-selected": state.tab === "wrong" ? "true" : "false", onclick: function () { state.tab = "wrong"; ctx.rerender(); } },
          icon("refresh", 18), h("span", { class: "wb-tab-label", text: "错题" }), h("span", { class: "wb-tab-count", text: String(wAll) })
        );
        return t;
      })(),
      (function () {
        return h("button", { type: "button", class: "wb-tab" + (state.tab === "fav" ? " is-on" : ""), role: "tab", "aria-selected": state.tab === "fav" ? "true" : "false", onclick: function () { state.tab = "fav"; ctx.rerender(); } },
          icon("star", 18), h("span", { class: "wb-tab-label", text: "收藏" }), h("span", { class: "wb-tab-count", text: String(fAll) })
        );
      })()
    );
    frag.appendChild(tabs);

    // 科目筛选
    const chips = h("div", { class: "chip-row wb-filter" });
    const opts = [{ id: "all", label: "全部" }].concat(CCAA.SUBJECTS.map(function (s) {
      return { id: s.id, label: s.short + " " + (state.tab === "fav" ? svc.favCount(s.id) : svc.wrongCount(s.id)) };
    }));
    opts.forEach(function (o) {
      chips.appendChild(h("button", {
        type: "button", class: "pick-chip" + (state.subject === o.id ? " is-on" : ""), "aria-pressed": state.subject === o.id ? "true" : "false",
        onclick: function () { state.subject = o.id; ctx.rerender(); }
      }, o.label));
    });
    frag.appendChild(chips);

    const subjectParam = state.subject === "all" ? undefined : state.subject;
    const built = svc.buildPractice({ mode: state.tab, subject: subjectParam || null, count: 0 });
    const list = built.questions;

    if (!list.length) {
      const isWrongTab = state.tab === "wrong";
      const anyInTab = isWrongTab ? wAll > 0 : fAll > 0;
      frag.appendChild(h("div", { class: "card card-pad" }, ui.emptyState({
        icon: isWrongTab ? "check-circle" : "star",
        title: anyInTab ? "这个科目下暂时没有" + (isWrongTab ? "错题" : "收藏") : (isWrongTab ? "错题本还是空的" : "还没有收藏的题目"),
        text: anyInTab
          ? "切换到「全部」看看其他科目，或者去做一组新的练习。"
          : (isWrongTab ? "做专项练习或整卷时答错的题会自动收进来；重练答对即移出，复刷需连对 2 次才移出。" : "练习或整卷复盘时点题目右上角的「收藏」，就能在这里集中重练。"),
        action: anyInTab
          ? h("button", { type: "button", class: "btn btn-soft", onclick: function () { state.subject = "all"; ctx.rerender(); } }, h("span", { text: "查看全部科目" }))
          : ui.linkBtn("#/practice", "去专项练习", "btn-primary", "target")
      })));
      return { el: frag };
    }

    // 顶部操作条：错题 tab 同时提供「复刷」（连对 2 次移出）与「重练」（答对即移出）
    const need = svc.drillNeed();
    frag.appendChild(h("div", { class: "wb-actionbar card" },
      h("div", { class: "wb-actionbar-main" },
        h("strong", { text: (state.subject === "all" ? "全部科目" : CCAA.SUBJECT_MAP[state.subject].short) + " · " + (state.tab === "wrong" ? "错题 " : "收藏 ") + list.length + " 题" }),
        h("span", { class: "muted-text", text: state.tab === "wrong"
          ? "复刷：连续答对 " + need + " 次才移出，答错连对清零并继续保留；重练：答对即移出。"
          : "收藏重练不会自动取消收藏，可在题目卡片上手动取消。" })
      ),
      state.tab === "wrong"
        ? h("div", { class: "wb-actionbar-actions" },
            h("a", { class: "btn btn-primary", id: "start-drill", href: L.practiceHref({ mode: "drill", subject: subjectParam, count: 0 }) }, icon("refresh", 17), h("span", { text: "开始复刷 · " + list.length + " 题" })),
            h("a", { class: "btn btn-soft", href: L.practiceHref({ mode: "wrong", subject: subjectParam, count: 0 }), title: "答对即移出错题本" }, icon("play", 16), h("span", { text: "重练全部 " + list.length + " 题" }))
          )
        : h("a", { class: "btn btn-primary", href: L.practiceHref({ mode: state.tab, subject: subjectParam, count: 0 }) }, icon("play", 17), h("span", { text: "重练全部 " + list.length + " 题" }))
    ));

    const listEl = h("div", { class: "wb-list" });
    list.forEach(function (q, i) {
      const meta = state.tab === "wrong" ? (svc.getWrong()[q.id] || {}) : (svc.getFav()[q.id] || {});
      const chMeta = CCAA.CHAPTER_MAP[q.chapter] || { title: q.chapter };
      const card = h("article", { class: "wb-item card" });

      const info = state.tab === "wrong"
        ? h("span", { class: "wb-info" }, icon("refresh", 14), h("span", { text: "答错 " + (meta.count || 1) + " 次 · 连对 " + (Number(meta.streak) || 0) + "/" + need + " · 已复刷 " + (Number(meta.rounds) || 0) + " 次 · 最近 " + E.formatDateTime(meta.lastAt || Date.now()) }))
        : h("span", { class: "wb-info" }, icon("star", 14), h("span", { text: "收藏于 " + E.formatDateTime(meta.at || Date.now()) }));

      card.appendChild(h("div", { class: "wb-item-head" },
        h("span", { class: "wb-no", text: "错题 " + String(i + 1).padStart(2, "0") }),
        ui.subjectChip(q.subject),
        ui.typeChip(q.type, q.score),
        h("span", { class: "q-point", text: chMeta.title + " · " + q.point }),
        info
      ));
      card.appendChild(h("div", { class: "wb-stem", text: q.stem }));

      const actions = h("div", { class: "wb-item-actions" },
        state.tab === "wrong"
          ? h("a", { class: "btn btn-primary btn-sm", href: L.practiceHref({ mode: "drill", ids: q.id }) }, icon("refresh", 15), h("span", { text: "复刷本题" }))
          : null,
        h("a", { class: "btn " + (state.tab === "wrong" ? "btn-soft" : "btn-primary") + " btn-sm", href: L.practiceHref({ mode: "ids", ids: q.id }) }, icon("play", 15), h("span", { text: "重练本题" })),
        h("a", { class: "btn btn-ghost btn-sm", href: L.learnHref(q.subject, q.chapter) }, icon("book", 15), h("span", { text: "回看知识点" }))
      );
      if (state.tab === "wrong") {
        actions.appendChild(h("button", {
          type: "button", class: "btn btn-ghost btn-sm wb-remove",
          onclick: function () {
            svc.removeWrong(q.id);
            ui.toast("已移出错题本", "info");
            ctx.rerender();
          }
        }, icon("x", 15), h("span", { text: "移出" })));
      } else {
        actions.appendChild(h("button", {
          type: "button", class: "btn btn-ghost btn-sm wb-remove",
          onclick: function () {
            svc.toggleFavorite(q);
            ui.toast("已取消收藏", "info");
            ctx.rerender();
          }
        }, icon("star", 15), h("span", { text: "取消收藏" })));
      }
      card.appendChild(actions);
      listEl.appendChild(card);
    });
    frag.appendChild(listEl);

    frag.appendChild(h("p", { class: "wb-note" }, icon("bulb", 15),
      h("span", { text: "规则：重练（答对即移出）——客观题答对立刻移出，主观题「记为掌握」立刻移出。复刷（连对 " + need + " 次移出）——每次答对连对 +1，答错连对清零并继续保留；连对满 " + need + " 次才移出。两种模式答错都会累计次数。收藏与错题互相独立。" })
    ));

    return { el: frag };
  };
})();
