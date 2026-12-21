/*
 * 研习室 · CCAA 五科备考站 —— DOM 工具、图标、插画与通用组件
 * 安全约定：所有动态文本一律通过 textContent / createTextNode 写入；
 * 仅本文件内置的静态 SVG 常量使用 innerHTML 解析。用户输入与导入数据永不进入 innerHTML。
 */
(function () {
  "use strict";
  const CCAA = (globalThis.CCAA = globalThis.CCAA || {});

  /* ───────────── 基础 DOM 构造 ───────────── */

  function append(el, child) {
    if (child === null || child === undefined || child === false || child === true) return;
    if (Array.isArray(child)) { child.forEach(function (c) { append(el, c); }); return; }
    if (child instanceof Node) { el.appendChild(child); return; }
    el.appendChild(document.createTextNode(String(child)));
  }

  /**
   * h("div", { class: "card", on: { click: fn }, dataset: { id: "x" } }, child1, child2, ...)
   * 不提供 html 注入入口；所有文本走 textContent。
   */
  function h(tag, attrs) {
    const el = document.createElement(tag);
    const a = attrs || {};
    Object.keys(a).forEach(function (k) {
      const v = a[k];
      if (v === null || v === undefined || v === false) return;
      if (k === "class" || k === "className") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k === "on" && typeof v === "object") {
        Object.keys(v).forEach(function (ev) { el.addEventListener(ev, v[ev]); });
      } else if (k === "dataset" && typeof v === "object") {
        Object.keys(v).forEach(function (dk) { el.dataset[dk] = v[dk]; });
      } else if (k === "style" && typeof v === "object") {
        Object.keys(v).forEach(function (sk) { el.style[sk] = v[sk]; });
      } else if (k === "value" || k === "checked" || k === "disabled" || k === "selected" || k === "readOnly") {
        el[k] = v;
      } else if (v === true) el.setAttribute(k, "");
      else if (typeof v === "function") el[k] = v;
      else el.setAttribute(k, String(v));
    });
    for (let i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }

  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }

  function svgFromString(markup) {
    const tpl = document.createElement("template");
    tpl.innerHTML = markup.trim();
    return tpl.content.firstElementChild;
  }

  /* ───────────── 图标（24×24 线性图标，静态常量） ───────────── */

  const ICON_PATHS = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9.5 21v-6h5v6"/>',
    map: '<path d="M9 4 3 6.5v13L9 17l6 2.5 6-2.5v-13L15 6.5 9 4Z"/><path d="M9 4v13M15 6.5v13"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none"/><path d="M12 1.8v3.6M12 18.6v3.6M1.8 12h3.6M18.6 12h3.6"/>',
    timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6M12 2v3"/>',
    notebook: '<path d="M6 3h13v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M8 3v18M11 8h5M11 12h5"/>',
    bookmark: '<path d="M6 3h12v18l-6-4.5L6 21V3Z"/>',
    flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
    check: '<path d="M4.5 12.5 10 18 19.5 6.5"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    "arrow-right": '<path d="M4.5 12h15M13.5 6l6 6-6 6"/>',
    "arrow-left": '<path d="M19.5 12h-15M10.5 6l-6 6 6 6"/>',
    "chevron-down": '<path d="M6 9.5l6 6 6-6"/>',
    "chevron-right": '<path d="M9.5 6l6 6-6 6"/>',
    download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M4.5 19.5h15"/>',
    upload: '<path d="M12 16V5M7.5 9.5 12 5l4.5 4.5M4.5 19.5h15"/>',
    shield: '<path d="M12 3 4.5 6v6c0 4.5 3 7.8 7.5 9 4.5-1.2 7.5-4.5 7.5-9V6L12 3Z"/><path d="M8.8 12.2 11 14.4l4.2-4.4"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.5-4M4 4v5h5M4 13a8 8 0 0 0 14.5 4M20 20v-5h-5"/>',
    undo: '<path d="M8 7 3.5 11.5 8 16"/><path d="M3.5 11.5H14a6 6 0 0 1 6 6v1"/>',
    star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.9l-5.3 2.8 1.1-5.9L3.5 9.7l5.9-.8L12 3.5Z"/>',
    play: '<path d="M8 5.5v13l11-6.5-11-6.5Z"/>',
    bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z"/>',
    alert: '<path d="M12 3.5 2.5 20h19L12 3.5Z"/><path d="M12 10v4.5M12 17.2v.3"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
    list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    doc: '<path d="M6 3h8l4 4v14H6V3Z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
    award: '<circle cx="12" cy="9" r="5"/><path d="M9 13.5 7.5 21 12 18.5 16.5 21 15 13.5"/>',
    layers: '<path d="M12 3 3 8l9 5 9-5-9-5Z"/><path d="m3 13 9 5 9-5M3 17.5 12 22l9-4.5"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6.5 7l1 14h9l1-14M10 11v6M14 11v6"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    "check-circle": '<circle cx="12" cy="12" r="9"/><path d="m8 12.3 2.8 2.8L16.2 9.5"/>',
    "x-circle": '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>',
    "help-circle": '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.3a2.6 2.6 0 1 1 3.7 2.4c-.8.4-1.2.9-1.2 1.8M12 16.8v.3"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z"/>',
    book: '<path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H19v17H7.5A2.5 2.5 0 0 0 5 21.5V4.5Z"/><path d="M5 21.5A2.5 2.5 0 0 1 7.5 19H19v3H7.5"/>',
    trending: '<path d="M3.5 17 9 11.5l4 4 7.5-8.5"/><path d="M14.5 7H21v6.5"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>'
  };

  function icon(name, size, extraClass) {
    const s = size || 20;
    const body = ICON_PATHS[name] || ICON_PATHS.doc;
    const markup = '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + body + "</svg>";
    const span = document.createElement("span");
    span.className = "icon" + (extraClass ? " " + extraClass : "");
    span.appendChild(svgFromString(markup));
    return span;
  }

  /* ───────────── 品牌标（蓝紫几何书页） ───────────── */

  function brandMark(size) {
    const s = size || 32;
    const markup =
      '<svg viewBox="0 0 48 48" width="' + s + '" height="' + s + '" aria-hidden="true" focusable="false">' +
      '<rect width="48" height="48" rx="12" fill="#4b57e0"/>' +
      '<rect x="1" y="1" width="46" height="46" rx="11" fill="none" stroke="#ffffff" stroke-opacity=".20"/>' +
      '<path d="M11 15 22.5 12v22L11 37Z" fill="#ffffff"/>' +
      '<path d="M37 15 25.5 12v22L37 37Z" fill="#c9cdff"/>' +
      '<path d="M26.5 13.5h7.5v8.6l-3.75-2.7-3.75 2.7Z" fill="#ffb35c"/>' +
      "</svg>";
    return svgFromString(markup);
  }

  /* ───────────── 五科定制双色线图标（40×40 手绘线条） ───────────── */

  const SUBJECT_ICONS = {
    general: { a: "#4755df", b: "#98a1ff", body:
      '<circle cx="20" cy="15.5" r="8.2" stroke="' + "#4755df" + '" stroke-width="2"/>' +
      '<path d="M16.2 15.6l2.7 2.7 4.9-5.4" stroke="' + "#4755df" + '" stroke-width="2"/>' +
      '<path d="M14.8 22.8 13.2 35l6.8-4 6.8 4-1.6-12.2" stroke="' + "#98a1ff" + '" stroke-width="2"/>' +
      '<path d="M31.5 6.5v4.4M29.3 8.7h4.4" stroke="' + "#98a1ff" + '" stroke-width="2"/>' },
    itsms: { a: "#0c8f7d", b: "#6fd6c3", body:
      '<rect x="6" y="7" width="28" height="10" rx="3" stroke="' + "#0c8f7d" + '" stroke-width="2"/>' +
      '<circle cx="12" cy="12" r="1.5" fill="' + "#0c8f7d" + '"/><path d="M17.5 12h10" stroke="' + "#0c8f7d" + '" stroke-width="2"/>' +
      '<rect x="6" y="23" width="28" height="10" rx="3" stroke="' + "#6fd6c3" + '" stroke-width="2"/>' +
      '<circle cx="12" cy="28" r="1.5" fill="' + "#6fd6c3" + '"/><path d="M17.5 28h10" stroke="' + "#6fd6c3" + '" stroke-width="2"/>' +
      '<path d="M20 17v6" stroke="' + "#0c8f7d" + '" stroke-width="2" stroke-dasharray="2 3"/>' },
    qms: { a: "#d9821b", b: "#f4bd77", body:
      '<circle cx="20" cy="20" r="7.4" stroke="' + "#d9821b" + '" stroke-width="2"/>' +
      '<path d="M16.4 20.3l2.6 2.6 4.7-5.2" stroke="' + "#d9821b" + '" stroke-width="2"/>' +
      '<path d="M20 3v4.2M20 32.8V37M3 20h4.2M32.8 20H37M8 8l3 3M29 29l3 3M32 8l-3 3M11 29l-3 3" stroke="' + "#f4bd77" + '" stroke-width="2.2"/>' },
    mgmt: { a: "#7c5cd6", b: "#b8a4f0", body:
      '<rect x="13" y="5" width="14" height="8" rx="2.5" stroke="' + "#7c5cd6" + '" stroke-width="2"/>' +
      '<path d="M20 13v6M9 27v-8h22v8M20 19v8" stroke="' + "#7c5cd6" + '" stroke-width="2"/>' +
      '<rect x="4" y="27" width="10" height="8" rx="2.5" stroke="' + "#b8a4f0" + '" stroke-width="2"/>' +
      '<rect x="15" y="27" width="10" height="8" rx="2.5" stroke="' + "#b8a4f0" + '" stroke-width="2"/>' +
      '<rect x="26" y="27" width="10" height="8" rx="2.5" stroke="' + "#b8a4f0" + '" stroke-width="2"/>' },
    isms: { a: "#2b7fd4", b: "#84c0f4", body:
      '<path d="M20 4.5 33 9.2v9.4c0 8-5.4 13.4-13 16-7.6-2.6-13-8-13-16V9.2L20 4.5Z" stroke="' + "#2b7fd4" + '" stroke-width="2"/>' +
      '<rect x="14.6" y="19.4" width="10.8" height="8.4" rx="2.2" stroke="' + "#84c0f4" + '" stroke-width="2"/>' +
      '<path d="M17.2 19.4v-3a2.8 2.8 0 0 1 5.6 0v3" stroke="' + "#84c0f4" + '" stroke-width="2"/>' +
      '<circle cx="20" cy="23.4" r="1.4" fill="' + "#2b7fd4" + '"/>' }
  };

  function subjectIcon(subjectId, size) {
    const s = size || 38;
    const def = SUBJECT_ICONS[subjectId] || SUBJECT_ICONS.general;
    const markup =
      '<svg viewBox="0 0 40 40" width="' + s + '" height="' + s + '" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      def.body + "</svg>";
    return svgFromString(markup);
  }

  /* ───────────── 首页今日卡插画：层叠蓝紫远山 · 暖杏圆日 · 白色山径 · 松树飞鸟（全手绘 SVG） ───────────── */

  function landscapeArt() {
    const trail = [
      ["M340 148 C336 158 344 160 330 172", 6],
      ["M330 172 C310 190 350 202 322 224", 10],
      ["M322 224 C286 246 352 262 300 288", 16],
      ["M300 288 C252 308 328 332 262 356", 24],
      ["M262 356 C220 372 300 386 244 404", 34]
    ];
    const trailShadow = trail.map(function (t) {
      return '<path d="' + t[0] + '" stroke="#3742b4" stroke-opacity=".26" stroke-width="' + t[1] + '"/>';
    }).join("");
    const trailMain = trail.map(function (t) {
      return '<path d="' + t[0] + '" stroke="#fffaf2" stroke-width="' + t[1] + '"/>';
    }).join("");

    const svg =
      '<svg class="today-art" viewBox="0 0 560 400" preserveAspectRatio="xMaxYMid slice" role="img" aria-labelledby="today-art-title" aria-hidden="false">' +
      '<title id="today-art-title">插画：层叠蓝紫远山、暖杏圆日、薄云、白色蜿蜒山径从前景通向山顶小旗，近景松树与飞鸟</title>' +
      "<defs>" +
        '<radialGradient id="la-sun-glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffe1b4" stop-opacity=".85"/><stop offset="1" stop-color="#ffe1b4" stop-opacity="0"/></radialGradient>' +
        '<linearGradient id="la-sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffebc9"/><stop offset="1" stop-color="#ffc88a"/></linearGradient>' +
        '<linearGradient id="la-far" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9cbfb"/><stop offset="1" stop-color="#a9aef3"/></linearGradient>' +
        '<linearGradient id="la-mid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#989cf1"/><stop offset="1" stop-color="#7d83e9"/></linearGradient>' +
        '<linearGradient id="la-near" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7279e4"/><stop offset="1" stop-color="#5d64db"/></linearGradient>' +
        '<linearGradient id="la-front" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5760d2"/><stop offset="1" stop-color="#4951c6"/></linearGradient>' +
        '<linearGradient id="la-ground" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#444dc0"/><stop offset="1" stop-color="#3c44b6"/></linearGradient>' +
      "</defs>" +

      // 暖杏圆日与光晕
      '<circle cx="408" cy="130" r="82" fill="url(#la-sun-glow)"/>' +
      '<circle cx="408" cy="130" r="44" fill="url(#la-sun)"/>' +
      '<circle cx="408" cy="130" r="44" fill="none" stroke="#ffffff" stroke-opacity=".35" stroke-width="1.4"/>' +

      // 薄云
      '<g fill="#ffffff" opacity=".86" transform="translate(0 22)">' +
        '<rect x="286" y="72" width="94" height="15" rx="7.5"/><circle cx="318" cy="73" r="15"/><circle cx="348" cy="64" r="21"/><circle cx="376" cy="75" r="13"/>' +
      "</g>" +
      '<g fill="#ffffff" opacity=".72">' +
        '<rect x="452" y="150" width="84" height="12" rx="6"/><circle cx="478" cy="150" r="12"/><circle cx="502" cy="142" r="17"/><circle cx="526" cy="151" r="10"/>' +
      "</g>" +
      '<g fill="#ffffff" opacity=".62">' +
        '<rect x="170" y="98" width="66" height="11" rx="5.5"/><circle cx="194" cy="98" r="11"/><circle cx="216" cy="90" r="14"/>' +
      "</g>" +

      // 飞鸟
      '<g class="art-birds" fill="none" stroke="#27348f" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" transform="translate(238 -52)">' +
        '<path d="M112 98c4-5 8-5 12 0 4-5 8-5 12 0"/>' +
        '<path d="M148 78c3.4-4 6.8-4 10 0 3.2-4 6.6-4 10 0"/>' +
        '<path d="M170 108c2.8-3.4 5.6-3.4 8.4 0 2.8-3.4 5.6-3.4 8.4 0"/>' +
      "</g>" +

      // 星点
      '<g fill="#ffffff">' +
        '<circle cx="250" cy="48" r="2" opacity=".8"/><circle cx="332" cy="34" r="1.6" opacity=".7"/><circle cx="536" cy="92" r="2.2" opacity=".75"/><circle cx="86" cy="58" r="1.8" opacity=".7"/><circle cx="470" cy="48" r="1.4" opacity=".6"/>' +
      "</g>" +

      // 层叠远山（远 → 中 → 近 → 前景）
      '<path d="M40 400V262C110 214 170 186 228 196 272 170 306 142 340 140 386 152 430 178 470 194 510 190 536 200 560 216V400Z" fill="url(#la-far)"/>' +
      '<path d="M340 140 384 196 352 214 330 186 300 200 278 180Z" fill="#ffffff" opacity=".14"/>' +
      '<path d="M0 400V312C70 276 140 240 206 250 258 226 300 206 338 214 400 224 452 250 520 268 540 266 552 268 560 272V400Z" fill="url(#la-mid)"/>' +
      '<path d="M0 400V340C80 316 160 296 236 308 300 286 360 282 420 300 470 296 516 304 560 322V400Z" fill="url(#la-near)"/>' +
      '<rect x="0" y="252" width="560" height="30" fill="#ffffff" opacity=".08"/>' +
      '<path d="M0 400V354C96 332 200 340 288 358 360 348 450 344 560 360V400Z" fill="url(#la-front)"/>' +
      '<path d="M0 400V378C140 364 300 376 430 368 486 364 528 370 560 376V400Z" fill="url(#la-ground)"/>' +

      // 山顶小旗
      '<path d="M340 143V97" stroke="#152343" stroke-width="3.2" stroke-linecap="round"/>' +
      '<path d="M340 98 372 107 340 117Z" fill="#ff9e6b"/>' +
      '<path d="M340 102 361 107.5 340 112Z" fill="#ffc09a"/>' +
      '<circle cx="340" cy="96" r="3" fill="#ffd9a8"/>' +

      // 白色蜿蜒山径（阴影 + 主体）
      '<g fill="none" stroke-linecap="round" stroke-linejoin="round" transform="translate(2 3)">' + trailShadow + "</g>" +
      '<g fill="none" stroke-linecap="round" stroke-linejoin="round">' + trailMain + "</g>" +

      // 山径上的小石点
      '<g fill="#8f93ee" opacity=".55"><circle cx="305" cy="312" r="2.2"/><circle cx="328" cy="252" r="1.8"/><circle cx="292" cy="272" r="1.6"/><circle cx="326" cy="204" r="1.4"/><circle cx="256" cy="382" r="2.4"/></g>' +

      // 近景松树（右二 · 左二）
      '<g>' +
        '<rect x="483" y="372" width="10" height="32" rx="2" fill="#1d2675"/>' +
        '<path d="M488 236 462 290h52Z" fill="#25308c"/>' +
        '<path d="M488 268 452 332h72Z" fill="#2a3595"/>' +
        '<path d="M488 308 440 386h96Z" fill="#2e3a9e"/>' +
        '<path d="M488 236 476 262l12 6 12-6Z" fill="#7f8be8" opacity=".38"/>' +
        '<path d="M488 268 470 302l18 8 18-8Z" fill="#7f8be8" opacity=".26"/>' +
      "</g>" +
      '<g>' +
        '<rect x="534" y="384" width="8" height="20" rx="2" fill="#1d2675"/>' +
        '<path d="M538 292 520 332h36Z" fill="#25308c"/>' +
        '<path d="M538 318 512 372h48Z" fill="#2e3a9e"/>' +
        '<path d="M538 292 530 310l8 4 8-4Z" fill="#7f8be8" opacity=".34"/>' +
      "</g>" +
      '<g>' +
        '<rect x="124" y="382" width="8" height="22" rx="2" fill="#1d2675"/>' +
        '<path d="M128 298 108 338h40Z" fill="#25308c"/>' +
        '<path d="M128 324 100 380h56Z" fill="#2e3a9e"/>' +
        '<path d="M128 298 120 316l8 4 8-4Z" fill="#8f9bf0" opacity=".34"/>' +
      "</g>" +
      '<g>' +
        '<rect x="78" y="388" width="6" height="16" rx="1.6" fill="#1d2675"/>' +
        '<path d="M81 336 68 360h26Z" fill="#25308c"/>' +
        '<path d="M81 352 62 390h38Z" fill="#2a3595"/>' +
      "</g>" +

      // 前景草石点
      '<g fill="#7c86ea" opacity=".5"><ellipse cx="360" cy="392" rx="9" ry="2.6"/><ellipse cx="196" cy="396" rx="7" ry="2.2"/><ellipse cx="430" cy="388" rx="5" ry="1.8"/></g>' +
      "</svg>";
    return svgFromString(svg);
  }

  /* ───────────── 轻提示 ───────────── */

  let toastSeq = 0;
  function toast(message, kind) {
    const root = document.getElementById("toast-root");
    if (!root) return;
    const type = kind || "info";
    const icons = { info: "check-circle", ok: "check-circle", warn: "alert", error: "alert" };
    const el = h("div", { class: "toast toast-" + type, role: "status", dataset: { id: "t" + ++toastSeq } }, icon(icons[type] || "check-circle", 18), h("span", { text: String(message) }));
    root.appendChild(el);
    while (root.children.length > 3) root.removeChild(root.firstChild);
    window.setTimeout(function () {
      el.classList.add("leaving");
      window.setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 220);
    }, 3200);
  }

  /* ───────────── 弹层 / 确认框 ───────────── */

  let modalSeq = 0;
  function trapFocus(dialog, e) {
    const focusables = Array.prototype.slice.call(dialog.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
      .filter(function (n) { return n.offsetParent !== null || n === document.activeElement; });
    if (!focusables.length) { e.preventDefault(); dialog.focus(); return; }
    const first = focusables[0], last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  function modal(opts) {
    const o = opts || {};
    const root = document.getElementById("modal-root");
    const prevFocus = document.activeElement;
    const titleId = "modal-title-" + ++modalSeq;
    const overlay = h("div", { class: "modal-overlay" });
    const dialog = h("div", { class: "modal", role: "dialog", "aria-modal": "true", "aria-labelledby": titleId, tabindex: "-1" });
    const titleEl = h("h2", { class: "modal-title", id: titleId, text: o.title || "提示" });
    const bodyEl = h("div", { class: "modal-body" });
    if (o.body) append(bodyEl, o.body);
    const footEl = h("div", { class: "modal-actions" });
    let closed = false;

    function onKey(e) {
      if (e.key === "Escape" && o.dismissible !== false) { e.preventDefault(); close(false); }
      else if (e.key === "Tab") trapFocus(dialog, e);
    }
    function close(result) {
      if (closed) return;
      closed = true;
      document.removeEventListener("keydown", onKey);
      overlay.classList.remove("open");
      window.setTimeout(function () { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); }, 180);
      if (typeof o.onClose === "function") o.onClose(result);
      if (prevFocus && typeof prevFocus.focus === "function") { try { prevFocus.focus(); } catch (e) { /* 忽略 */ } }
    }

    (o.actions || []).forEach(function (a) {
      const btn = h("button", {
        type: "button",
        class: "btn " + (a.kind === "primary" ? "btn-primary" : a.kind === "danger" ? "btn-danger" : "btn-ghost") + (a.id ? "" : ""),
        dataset: a.id ? { id: a.id } : undefined,
        onclick: function () {
          if (typeof a.onClick === "function") a.onClick(close, dialog);
          else close(a.value === undefined ? true : a.value);
        }
      }, a.label);
      if (a.id) btn.id = a.id;
      footEl.appendChild(btn);
      a.el = btn;
    });

    dialog.appendChild(titleEl);
    dialog.appendChild(bodyEl);
    if (footEl.children.length) dialog.appendChild(footEl);
    overlay.appendChild(dialog);
    overlay.addEventListener("mousedown", function (e) { if (e.target === overlay && o.dismissible !== false) close(false); });
    root.appendChild(overlay);
    document.addEventListener("keydown", onKey);
    window.requestAnimationFrame(function () { overlay.classList.add("open"); });
    const primary = dialog.querySelector(".btn-primary, .btn-danger") || dialog;
    window.setTimeout(function () { try { primary.focus(); } catch (e) { /* 忽略 */ } }, 30);
    return { close: close, el: dialog, body: bodyEl, actions: o.actions || [] };
  }

  /** 确认框：支持“需勾选确认”的防误操作；返回 Promise<boolean> */
  function confirmDialog(opts) {
    const o = opts || {};
    return new Promise(function (resolve) {
      let done = false;
      const body = h("div", { class: "confirm-body" });
      if (o.body) append(body, o.body);
      let check = null;
      if (o.requireCheck) {
        check = h("input", { type: "checkbox", id: "confirm-check" });
        body.appendChild(h("label", { class: "checkline", for: "confirm-check" }, check, h("span", { text: o.requireCheck })));
      }
      const m = modal({
        title: o.title || "请确认",
        body: body,
        dismissible: true,
        onClose: function (v) { if (!done) { done = true; resolve(false); } },
        actions: [
          { label: o.cancelLabel || "取消", kind: "ghost", onClick: function (close) { close(false); } },
          {
            label: o.confirmLabel || "确认", kind: o.danger ? "danger" : "primary", id: "confirm-ok",
            onClick: function (close) {
              if (check && !check.checked) return;
              done = true;
              close(true);
              resolve(true);
            }
          }
        ]
      });
      const okBtn = m.el.querySelector("#confirm-ok");
      if (check && okBtn) {
        okBtn.disabled = true;
        check.addEventListener("change", function () { okBtn.disabled = !check.checked; });
      }
    });
  }

  /* ───────────── 通用展示组件 ───────────── */

  function subjectChip(subjectId, labelOverride) {
    const s = (CCAA.SUBJECT_MAP || {})[subjectId];
    if (!s) return h("span", { class: "chip chip-muted", text: labelOverride || "综合" });
    return h("span", { class: "chip subject-chip" },
      h("span", { class: "dot", style: { background: s.accent } }),
      h("span", { text: labelOverride || s.short })
    );
  }

  function typeChip(type, withScore) {
    const t = (CCAA.TYPES || {})[type] || { label: type, short: type };
    return h("span", { class: "chip type-chip type-" + type, text: t.label + (withScore !== undefined ? " · " + withScore + " 分" : "") });
  }

  function progressBar(value, max, cls, label) {
    const pct = max > 0 ? Math.max(0, Math.min(100, Math.round((value / max) * 100))) : 0;
    return h("div", { class: "progress " + (cls || ""), role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(max), "aria-valuenow": String(value), "aria-label": label || "进度" },
      h("span", { class: "progress-fill", style: { width: pct + "%" } })
    );
  }

  function emptyState(opts) {
    const o = opts || {};
    return h("div", { class: "empty" },
      h("div", { class: "empty-icon" }, icon(o.icon || "compass", 26)),
      h("h3", { class: "empty-title", text: o.title || "这里还是空的" }),
      o.text ? h("p", { class: "empty-text", text: o.text }) : null,
      o.action ? h("div", { class: "empty-action" }, o.action) : null
    );
  }

  function pageHead(opts) {
    const o = opts || {};
    return h("header", { class: "page-head" },
      h("div", { class: "page-head-main" },
        o.eyebrow ? h("p", { class: "eyebrow", text: o.eyebrow }) : null,
        h("h1", { class: "page-title", text: o.title || "" }),
        o.desc ? h("p", { class: "lead", text: o.desc }) : null
      ),
      o.actions ? h("div", { class: "page-head-actions" }, o.actions) : null
    );
  }

  /** 合格结论胶囊：pass===true 合格；false 未合格；null 待自评 */
  function passPill(pass) {
    if (pass === true) return h("span", { class: "pill pill-pass" }, icon("check-circle", 15), "合格");
    if (pass === false) return h("span", { class: "pill pill-fail" }, icon("x-circle", 15), "未合格");
    return h("span", { class: "pill pill-pending" }, icon("help-circle", 15), "待自评");
  }

  function linkBtn(href, label, kind, iconName, opts) {
    const o = opts || {};
    const children = [];
    if (iconName) children.push(icon(iconName, o.iconSize || 18));
    if (label) children.push(h("span", { text: label }));
    return h("a", { class: "btn " + (kind || "btn-ghost") + (o.small ? " btn-sm" : ""), href: href, target: o.external ? "_blank" : undefined, rel: o.external ? "noopener" : undefined }, children);
  }

  function button(label, kind, iconName, onClick, opts) {
    const o = opts || {};
    const children = [];
    if (iconName) children.push(icon(iconName, o.iconSize || 18));
    if (label) children.push(h("span", { text: label }));
    return h("button", Object.assign({ type: "button", class: "btn " + (kind || "btn-ghost") + (o.small ? " btn-sm" : ""), onclick: onClick, disabled: !!o.disabled, id: o.id, "aria-pressed": o.pressed === undefined ? undefined : String(!!o.pressed) }, o.attrs || {}), children);
  }

  /* ───────────── 重点标记：把关键术语与数字包装成着色节点（仅 textContent，无 HTML 注入） ───────────── */

  // 重点术语词表（按长度降序匹配，避免「认证」抢在「认证机构」之前）
  const EMPHASIS_WORDS = [
    "合格评定机构", "合格评定活动", "合格评定", "强制性产品认证", "管理体系认证", "服务认证", "产品认证",
    "认证机构", "认可机构", "认证证书", "认证标志", "认证方案", "认证规则", "认证依据", "认证决定", "认证审核",
    "认证委托人", "监督审核", "再认证", "初次认证", "暂停认证", "撤销认证", "注销认证", "认可标志", "国际互认",
    "审核方案", "审核计划", "审核准则", "审核证据", "审核发现", "审核结论", "审核组", "审核员", "技术专家",
    "第一方审核", "第二方审核", "第三方审核", "客观证据", "抽样方案", "管理体系", "最高管理者", "管理评审",
    "内部审核", "过程方法", "基于风险的思维", "持续改进", "纠正措施", "顾客满意", "组织环境", "成文信息",
    "风险评估", "风险处置", "适用性声明", "信息安全", "信息安全事件", "业务连续性", "访问控制", "服务级别协议",
    "信息技术服务", "服务台", "事件管理", "问题管理", "变更管理", "配置管理", "发布管理", "可用性", "保密性",
    "完整性", "认证", "认可", "审核", "风险", "机遇", "不符合", "纠正", "预防措施", "相关方", "外包", "能力",
    "意识", "公正性", "保密", "申诉", "投诉", "利益冲突", "资产", "威胁", "脆弱性", "密码", "法律法规",
    "PDCA", "SLA", "SoA", "IAF", "ILAC",
    "ISO 9001", "ISO/IEC 27001", "ISO/IEC 27000", "ISO/IEC 20000", "ISO/IEC 17021", "ISO/IEC 17065", "ISO/IEC 17024",
    "ISO/IEC 17020", "ISO/IEC 17000", "ISO 14001", "ISO 45001", "GB/T 19001", "GB/T 27021", "GB/T 27065", "GB/T 27024"
  ];
  const EMPHASIS_RE = (function () {
    const esc = function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); };
    const words = EMPHASIS_WORDS.slice().sort(function (a, b) { return b.length - a.length; }).map(esc).join("|");
    // 词表命中 → kw（术语）；数字 + 单位 → kw-num（关键字段）
    return new RegExp("(" + words + ")|(\\d+(?:\\.\\d+)?\\s*(?:分钟|小时|个月|个工作日|工作日|分|周|天|题|%|年|次|条|项|人))", "g");
  })();

  function emphasize(text) {
    const s = String(text == null ? "" : text);
    const frag = document.createDocumentFragment();
    if (!s) return frag;
    let last = 0;
    const seen = Object.create(null);
    EMPHASIS_RE.lastIndex = 0;
    let m;
    while ((m = EMPHASIS_RE.exec(s))) {
      if (m[0].length === 0) { EMPHASIS_RE.lastIndex += 1; continue; }
      if (m.index > last) frag.appendChild(document.createTextNode(s.slice(last, m.index)));
      if (m[1]) {
        // 术语：同一段文本里同一个词只高亮首次出现，避免通篇着色
        if (seen[m[1]]) {
          frag.appendChild(document.createTextNode(m[0]));
        } else {
          seen[m[1]] = true;
          const mark = document.createElement("mark");
          mark.className = "kw";
          mark.textContent = m[0];
          frag.appendChild(mark);
        }
      } else {
        // 数字 + 单位：关键数字少量高亮（橙色）
        const num = document.createElement("mark");
        num.className = "kw-num";
        num.textContent = m[0];
        frag.appendChild(num);
      }
      last = m.index + m[0].length;
    }
    if (last < s.length) frag.appendChild(document.createTextNode(s.slice(last)));
    return frag;
  }

  CCAA.ui = {
    h: h, append: append, clear: clear, svgFromString: svgFromString, icon: icon,
    brandMark: brandMark, subjectIcon: subjectIcon, landscapeArt: landscapeArt, toast: toast, modal: modal, confirm: confirmDialog,
    emphasize: emphasize,
    subjectChip: subjectChip, typeChip: typeChip, progressBar: progressBar, emptyState: emptyState,
    pageHead: pageHead, passPill: passPill, linkBtn: linkBtn, button: button
  };
})();
