/*
 * 研习室 · CCAA 五科备考站 —— 路由、页面外壳与链接工具
 * hash 路由 + 相对路径，天然适配 GitHub Pages 子路径（如 /ccaa-study/）。
 */
(function () {
  "use strict";
  const CCAA = (globalThis.CCAA = globalThis.CCAA || {});
  const ui = CCAA.ui;
  const h = ui.h;

  const APP_NAME = "研习室 · CCAA 五科备考站";

  /* ───────────── 链接工具（课程卡片、学习页、练习页共用） ───────────── */

  function encodeQuery(params) {
    return Object.keys(params)
      .filter(function (k) { return params[k] !== undefined && params[k] !== null && params[k] !== ""; })
      .map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(params[k]); })
      .join("&");
  }

  function learnHref(subject, chapterId) {
    return "#/learn/" + encodeURIComponent(subject) + "/" + encodeURIComponent(chapterId);
  }

  /** p: {mode, subject, chapters:[], types:[], count, order, ids} */
  function practiceHref(p) {
    const o = p || {};
    const q = {};
    if (o.mode) q.mode = o.mode;
    if (o.subject) q.subject = o.subject;
    if (o.chapters && o.chapters.length) q.chapters = Array.isArray(o.chapters) ? o.chapters.join(",") : o.chapters;
    if (o.types && o.types.length) q.types = Array.isArray(o.types) ? o.types.join(",") : o.types;
    if (o.count) q.count = o.count;
    if (o.order) q.order = o.order;
    if (o.ids) q.ids = Array.isArray(o.ids) ? o.ids.join(",") : o.ids;
    const s = encodeQuery(q);
    return "#/practice/run" + (s ? "?" + s : "");
  }

  function dayPracticeHref(day) {
    const p = day.practice || {};
    if (p.mode === "wrong" || p.mode === "fav") {
      return practiceHref({ mode: p.mode, subject: p.subject || undefined, count: p.count || undefined });
    }
    return practiceHref({ mode: "smart", subject: p.subject, chapters: p.chapters, types: p.types, count: p.count, order: "smart" });
  }

  function dayStartHref(week, day) {
    const p = day.practice || {};
    if (p.mode === "wrong" || p.mode === "fav" || !day.learn || !day.learn.length) return dayPracticeHref(day);
    return learnHref(p.subject || week.subject, day.learn[0]);
  }

  function weekItemHref(week, item) {
    if (item === "weekend") {
      const we = week.weekend;
      return we && we.subject ? "#/exam/intro?subject=" + we.subject : "#/exam";
    }
    const idx = ["d1", "d2", "d3", "d4", "d5"].indexOf(item);
    return dayStartHref(week, week.days[idx]);
  }

  /** 历史考点校准卷页面（历史样本单独统计，仅通用基础 / IT 服务两科有校准卷） */
  function calibrationHref(subject) {
    return "#/calibration" + (subject ? "?subject=" + encodeURIComponent(subject) : "");
  }

  CCAA.links = {
    learnHref: learnHref,
    practiceHref: practiceHref,
    dayPracticeHref: dayPracticeHref,
    dayStartHref: dayStartHref,
    weekItemHref: weekItemHref,
    calibrationHref: calibrationHref
  };

  /* ───────────── 路由解析 ───────────── */

  function parseHash() {
    let raw = (window.location.hash || "").replace(/^#/, "");
    if (!raw) raw = "/";
    const qi = raw.indexOf("?");
    let pathPart = qi === -1 ? raw : raw.slice(0, qi);
    const queryPart = qi === -1 ? "" : raw.slice(qi + 1);
    if (pathPart.charAt(0) !== "/") pathPart = "/" + pathPart;
    const segs = pathPart.split("/").filter(Boolean).map(function (s) {
      try { return decodeURIComponent(s); } catch (e) { return s; }
    });
    const query = {};
    new URLSearchParams(queryPart).forEach(function (v, k) { query[k] = v; });
    return { path: pathPart, segs: segs, query: query };
  }

  function dispatch(route) {
    const segs = route.segs;
    if (!segs.length) return { view: "home", nav: "home", title: "首页" };
    switch (segs[0]) {
      case "plan": return { view: "plan", nav: "plan", title: "学习路线" };
      case "learn":
        return segs[1]
          ? { view: "learnChapter", nav: "learn", title: "学习" }
          : { view: "learnIndex", nav: "learn", title: "学习" };
      case "practice":
        return segs[1] === "run"
          ? { view: "practiceRun", nav: "practice", title: "专项练习" }
          : { view: "practice", nav: "practice", title: "专项练习" };
      case "exam":
        if (segs[1] === "intro") return { view: "examIntro", nav: "exam", title: "考前说明" };
        if (segs[1] === "run") return { view: "examRun", nav: "exam", title: "模拟考试" };
        if (segs[1] === "result") return { view: "examResult", nav: "exam", title: "成绩与复盘" };
        return { view: "examHome", nav: "exam", title: "模拟考试" };
      case "wrong": return { view: "wrong", nav: "wrong", title: "错题本" };
      case "weak": return { view: "weak", nav: "", title: "薄弱分析" };
      case "trends": return { view: "trends", nav: "", title: "历年考情分析" };
      case "calibration": return { view: "calibration", nav: "", title: "历史考点校准卷" };
      case "history": return { view: "history", nav: "exam", title: "考试记录" };
      case "data": return { view: "data", nav: "", title: "数据备份与恢复" };
      default: return { view: "notFound", nav: "", title: "页面不存在" };
    }
  }

  function go(path) {
    const target = path.charAt(0) === "#" ? path : "#" + path;
    if (window.location.hash === target) { renderCurrent({ keepScroll: false }); return; }
    window.location.hash = target;
  }

  function hapticScrollReset() { /* 占位，保留扩展 */ }

  /* ───────────── 渲染 ───────────── */

  let current = null;

  function makeCtx(route, info, onTitle) {
    return {
      route: route,
      segs: route.segs,
      query: route.query,
      info: info,
      go: go,
      setTitle: function (t) { if (typeof onTitle === "function") onTitle(t); },
      rerender: function () {
        const y = window.scrollY || window.pageYOffset || 0;
        renderCurrent({ keepScroll: true, scrollY: y });
      }
    };
  }

  function errorNode(err) {
    return h("div", { class: "page" },
      ui.emptyState({
        icon: "alert",
        title: "页面加载遇到问题",
        text: "请刷新页面重试；你的学习数据仍保存在本机。若问题持续，可到「数据备份与恢复」先导出备份。",
        action: ui.linkBtn("#/", "回到首页", "btn-primary", "home")
      })
    );
  }

  function renderCurrent(opts) {
    const o = opts || {};
    const route = parseHash();
    const info = dispatch(route);
    if (current && typeof current.destroy === "function") {
      try { current.destroy(); } catch (e) { /* 忽略清理异常 */ }
    }
    current = null;
    const main = document.getElementById("main");
    if (!main) return;
    const viewFn = (CCAA.views || {})[info.view] || (CCAA.views || {}).notFound;
    let requestedTitle = null;
    const ctx = makeCtx(route, info, function (t) { requestedTitle = t; });
    let result;
    if (typeof viewFn !== "function") {
      result = { el: errorNode(new Error("view missing: " + info.view)) };
    } else {
      try {
        result = viewFn(ctx);
      } catch (err) {
        if (window.console && console.error) console.error(err);
        result = { el: errorNode(err) };
      }
    }
    ui.clear(main);
    if (result && result.el) main.appendChild(result.el);
    else if (result instanceof Node) main.appendChild(result);
    current = result && result.el ? result : null;

    const title = (result && result.title) || requestedTitle || info.title || "首页";
    document.title = title + " · " + APP_NAME;
    setActiveNav(info.nav);
    closeMenu();
    if (o.keepScroll) window.scrollTo(0, typeof o.scrollY === "number" ? o.scrollY : 0);
    else window.scrollTo(0, 0);
  }

  function setActiveNav(key) {
    const links = document.querySelectorAll("#site-nav a[data-nav]");
    Array.prototype.forEach.call(links, function (a) {
      const on = a.getAttribute("data-nav") === key;
      a.classList.toggle("active", on);
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  }

  function closeMenu() {
    const header = document.getElementById("site-header");
    const btn = document.getElementById("menu-toggle");
    if (header) header.classList.remove("menu-open");
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function bindShell() {
    const brandHost = document.getElementById("brand-mark");
    if (brandHost && !brandHost.firstChild) brandHost.appendChild(ui.brandMark(38));
    const footerHost = document.getElementById("footer-mark");
    if (footerHost && !footerHost.firstChild) footerHost.appendChild(ui.brandMark(34));
    const btn = document.getElementById("menu-toggle");
    const header = document.getElementById("site-header");
    if (btn && header) {
      btn.addEventListener("click", function () {
        const open = header.classList.toggle("menu-open");
        btn.setAttribute("aria-expanded", String(open));
      });
      document.addEventListener("keydown", function (e) { if (e.key === "Escape" && header.classList.contains("menu-open")) closeMenu(); });
    }
    const main = document.getElementById("main");
    if (main) {
      main.addEventListener("click", function (e) {
        const t = e.target;
        if (t && header && header.classList.contains("menu-open") && t.closest && t.closest("#site-nav a")) closeMenu();
      });
    }
  }

  function init() {
    bindShell();
    window.addEventListener("hashchange", function () { renderCurrent({ keepScroll: false }); });
    renderCurrent({ keepScroll: false });
    if (CCAA.store && !CCAA.store.isPersistent()) {
      ui.toast("浏览器禁用了本地存储，学习记录仅在本次打开期间有效", "warn");
    }
  }

  CCAA.app = { go: go, render: renderCurrent, parseHash: parseHash, dispatch: dispatch };
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else window.setTimeout(init, 0);
  }
})();
