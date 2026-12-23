#!/usr/bin/env node
/*
 * 研习室 · CCAA 五科备考站 —— 浏览器冒烟验收（零依赖，Node 22+，通过 CDP 驱动本机 Chrome）
 * 运行：node tests/browser-smoke.mjs [--shots <目录>]
 * 需要本机安装 Google Chrome；找不到时打印“跳过”并以 0 退出。
 * 检查内容：
 *   - 桌面端（1280×900）：首页 / 学习路线 / 学习页 / 专项练习 / 模考开考→作答→标记→交卷→自评 / 错题本 / 历史 / 数据页
 *   - 校准卷：模考首页 / 考情页入口（不改变 25 套固定卷）、样本与逐题归类筛选折叠、对照表与混合明细、开考续考交卷、历史与备份（1280×900）
 *   - 手机端（390×844）与 375×812 窄屏：各主要页面不横向溢出；讲义目录折叠、按钮不挤压；保留风景插画缩景
 *   - 隐私模式 / 策略禁用：读取 window.localStorage 的 getter 抛错时不白屏，退回内存模式
 *   - GitHub Pages 子路径：/ccaa-study/ 下相对资源与 hash 路由正常
 *   - 全程无未捕获异常、无失败请求、无控制台 error
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser"
].filter(Boolean);
const chromePath = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!chromePath) {
  console.log("未找到 Chrome，跳过浏览器冒烟验收（可用 CHROME_PATH 指定可执行文件）。");
  process.exit(0);
}

const argv = process.argv.slice(2);
let SHOTS = path.join(os.tmpdir(), "ccaa-study-shots");
for (let i = 0; i < argv.length; i++) if (argv[i] === "--shots") SHOTS = path.resolve(argv[++i]);
fs.mkdirSync(SHOTS, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ───────────── 静态服务器：同时支持 / 与 /ccaa-study/ 子路径 ───────────── */
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png", ".ico": "image/x-icon", ".md": "text/markdown; charset=utf-8" };
const server = http.createServer((req, res) => {
  let rel = decodeURIComponent((req.url || "/").split("?")[0]);
  if (rel === "/ccaa-study" || rel === "/ccaa-study/") rel = "/ccaa-study/index.html";
  if (rel.startsWith("/ccaa-study/")) rel = rel.slice("/ccaa-study".length);
  if (rel.endsWith("/")) rel += "index.html";
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); res.end("404 " + rel); return;
  }
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
  fs.createReadStream(file).pipe(res);
});

/* ───────────── 极简 CDP 客户端 ───────────── */
class CDP {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.id = 0; this.pending = new Map(); this.handlers = [];
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener("open", () => resolve());
      this.ws.addEventListener("error", (e) => reject(new Error("CDP WebSocket error: " + (e.message || "unknown"))));
    });
    this.ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(typeof ev.data === "string" ? ev.data : Buffer.from(ev.data).toString("utf8"));
      if (msg.id && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id); this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.method + " " + msg.error.message)); else p.resolve(msg.result);
      } else this.handlers.forEach((h) => { try { h(msg); } catch (e) { /* 忽略 */ } });
    });
  }
  async send(method, params) {
    await this.ready;
    const id = ++this.id;
    return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.ws.send(JSON.stringify({ id, method, params: params || {} })); });
  }
  on(fn) { this.handlers.push(fn); }
  close() { try { this.ws.close(); } catch (e) { /* 忽略 */ } }
}

const results = [];
let current = "";
function check(cond, label, detail) {
  results.push({ group: current, ok: !!cond, label, detail: detail || "" });
  console.log((cond ? "  ✓ " : "  ✗ ") + label + (cond || !detail ? "" : " — " + detail));
  return !!cond;
}
function group(name) { current = name; console.log("\n■ " + name); }

async function main() {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const sitePort = server.address().port;
  const base = "http://127.0.0.1:" + sitePort;

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "ccaa-chrome-"));
  const debugPort = 9500 + Math.floor(Math.random() * 300);
  const chrome = spawn(chromePath, [
    "--headless=new", "--disable-gpu", "--no-sandbox", "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--hide-scrollbars", "--mute-audio", "--disable-background-networking",
    "--remote-debugging-port=" + debugPort, "--user-data-dir=" + profile, "--window-size=1440,1000", "about:blank"
  ], { stdio: "ignore" });

  let version = null;
  for (let i = 0; i < 80 && !version; i++) {
    try { const r = await fetch("http://127.0.0.1:" + debugPort + "/json/version"); if (r.ok) version = await r.json(); } catch (e) { /* 等待启动 */ }
    if (!version) await sleep(150);
  }
  if (!version) { console.error("Chrome 启动失败"); chrome.kill(); server.close(); process.exit(1); }

  async function newPage(opts) {
    const t = await (await fetch("http://127.0.0.1:" + debugPort + "/json/new?about:blank", { method: "PUT" })).json();
    const cdp = new CDP(t.webSocketDebuggerUrl);
    await cdp.send("Page.enable"); await cdp.send("Runtime.enable"); await cdp.send("Log.enable"); await cdp.send("Network.enable");
    const errors = [], badResponses = [];
    cdp.on((msg) => {
      if (msg.method === "Runtime.exceptionThrown") {
        const d = msg.params.exceptionDetails || {};
        errors.push("exception: " + ((d.exception && (d.exception.description || d.exception.value)) || d.text || "unknown"));
      } else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
        errors.push("console.error: " + (msg.params.args || []).map((a) => a.value || a.description || "").join(" "));
      } else if (msg.method === "Log.entryAdded" && msg.params.entry.level === "error" && !/favicon/.test(msg.params.entry.url || "")) {
        errors.push("log: " + msg.params.entry.text + " " + (msg.params.entry.url || ""));
      } else if (msg.method === "Network.responseReceived" && msg.params.response.status >= 400) {
        badResponses.push(msg.params.response.status + " " + msg.params.response.url);
      } else if (msg.method === "Network.loadingFailed" && !msg.params.canceled) {
        badResponses.push("failed " + msg.params.errorText + " " + (msg.params.requestId || ""));
      }
    });
    if (opts && opts.script) await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: opts.script });
    if (opts && opts.mobile) {
      await cdp.send("Emulation.setDeviceMetricsOverride", { width: (opts && opts.width) || 390, height: (opts && opts.height) || 844, deviceScaleFactor: (opts && opts.dpr) || 3, mobile: true });
      await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true });
      await cdp.send("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" });
    } else {
      await cdp.send("Emulation.setDeviceMetricsOverride", { width: (opts && opts.width) || 1280, height: (opts && opts.height) || 900, deviceScaleFactor: 1, mobile: false });
    }
    return { cdp, errors, badResponses, targetId: t.id };
  }
  async function closePage(p) { p.cdp.close(); try { await fetch("http://127.0.0.1:" + debugPort + "/json/close/" + p.targetId); } catch (e) { /* 忽略 */ } }

  async function evaluate(p, expr) {
    const r = await p.cdp.send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) {
      const d = r.exceptionDetails;
      throw new Error("页面内表达式出错：" + ((d.exception && d.exception.description) || d.text) + " :: " + expr.slice(0, 100));
    }
    return r.result.value;
  }
  async function waitFor(p, expr, label, timeout) {
    const t0 = Date.now();
    const limit = timeout || 8000;
    while (Date.now() - t0 < limit) {
      try { if (await evaluate(p, "!!(" + expr + ")")) return true; } catch (e) { /* 页面刷新中，重试 */ }
      await sleep(70);
    }
    throw new Error("等待超时：" + (label || expr));
  }
  async function load(p, url) {
    await p.cdp.send("Page.navigate", { url });
    await waitFor(p, "document.readyState === 'complete' && document.querySelector('#main') && document.querySelector('#main').children.length > 0 && !document.querySelector('.boot')", "首屏渲染 " + url);
    await sleep(120);
  }
  async function nav(p, hash, waitExpr, label) {
    await evaluate(p, "location.hash = " + JSON.stringify(hash));
    await waitFor(p, waitExpr || "document.querySelector('#main').children.length > 0", label || ("路由 " + hash));
    await sleep(160);
    await evaluate(p, "window.scrollTo(0, 0)");
  }
  async function shot(p, name, fullPage) {
    let params = { format: "png" };
    if (fullPage !== false) {
      const m = await p.cdp.send("Page.getLayoutMetrics");
      const cs = m.cssContentSize || m.contentSize;
      params = { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: Math.ceil(cs.width), height: Math.min(Math.ceil(cs.height), 12000), scale: 1 } };
    }
    const r = await p.cdp.send("Page.captureScreenshot", params);
    fs.writeFileSync(path.join(SHOTS, name + ".png"), Buffer.from(r.data, "base64"));
  }
  async function overflowReport(p) {
    return evaluate(p, `(() => {
      const vw = window.innerWidth;
      const doc = document.documentElement;
      const offenders = [];
      const all = document.querySelectorAll("#main *, .site-header *, .site-footer *");
      for (const el of all) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && (r.right > vw + 1 || r.left < -1)) {
          const cs = getComputedStyle(el);
          if (cs.position === "fixed") continue;
          offenders.push((el.tagName.toLowerCase()) + "." + String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className).split(" ").slice(0, 2).join(".") + " left=" + Math.round(r.left) + " right=" + Math.round(r.right));
          if (offenders.length >= 5) break;
        }
      }
      return { vw, scrollWidth: doc.scrollWidth, bodyScrollWidth: document.body.scrollWidth, offenders };
    })()`);
  }

  async function answerPracticeQuestion(p) {
    const first = await evaluate(p, `(() => {
      const card = document.querySelector('.q-card');
      if (!card) return 'none';
      const opt = card.querySelector('.opt');
      if (opt) { opt.click(); const sub = document.querySelector('.q-submit'); if (sub && !sub.disabled) sub.click(); return 'obj'; }
      const reveal = Array.from(card.querySelectorAll('button')).find(b => b.textContent.indexOf('对照参考要点') !== -1);
      if (reveal) { reveal.click(); return 'reveal'; }
      const master = Array.from(document.querySelectorAll('.self-assess button')).find(b => b.textContent.indexOf('答得不错') !== -1);
      if (master) { master.click(); return 'subj'; }
      return 'none';
    })()`);
    if (first === "reveal") {
      await sleep(90);
      await evaluate(p, "Array.from(document.querySelectorAll('.self-assess button')).find(b => b.textContent.indexOf('答得不错') !== -1).click()");
    }
    return first;
  }

  /** 按题库标准答案（wantCorrect=true）或故意答错（false）作答当前练习题，兼容单选 / 多选 / 判断 / 主观题 */
  async function answerPractice(p, wantCorrect) {
    const info = await evaluate(p, `(() => {
      const card = document.querySelector('.q-card');
      if (!card) return { type: 'none' };
      const stemEl = card.querySelector('.q-stem');
      const stem = stemEl ? stemEl.textContent : '';
      let q = null;
      Object.keys(CCAA.BANK).forEach(function (sid) {
        (CCAA.BANK[sid].questions || []).forEach(function (x) { if (x.stem === stem) q = x; });
      });
      if (!q) return { type: 'unknown' };
      const objective = q.type !== 'essay' && q.type !== 'case';
      if (!objective) {
        const reveal = Array.from(card.querySelectorAll('button')).find(function (b) { return b.textContent.indexOf('对照参考要点') !== -1; });
        if (reveal) { reveal.click(); return { type: 'subj-reveal' }; }
        const label = ${wantCorrect ? "'答得不错'" : "'还不够熟'"};
        const btn = Array.from(document.querySelectorAll('.self-assess button')).find(function (b) { return b.textContent.indexOf(label) !== -1; });
        if (btn) btn.click();
        return { type: 'subj' };
      }
      const keys = (q.options || []).map(function (o) { return o.key; });
      const ans = (q.answer || []).slice();
      let pick;
      if (${wantCorrect ? "true" : "false"}) pick = ans;
      else if (q.type === 'multi') pick = ans.slice(0, Math.max(1, ans.length - 1));
      else pick = [keys.filter(function (k) { return ans.indexOf(k) === -1; })[0]];
      pick.forEach(function (k) {
        const b = document.querySelector('.opt[data-key="' + k + '"]');
        if (b && !b.disabled) b.click();
      });
      const sub = document.querySelector('.q-submit');
      if (sub && !sub.disabled) sub.click();
      return { type: q.type, pick: pick };
    })()`);
    if (info.type === "subj-reveal") {
      await sleep(90);
      const label = wantCorrect ? "答得不错" : "还不够熟";
      await evaluate(p, "Array.from(document.querySelectorAll('.self-assess button')).find(b => b.textContent.indexOf(" + JSON.stringify(label) + ") !== -1).click()");
    }
    return info;
  }

  try {
    /* ═══════════ A. 桌面端 ═══════════ */
    group("A. 桌面端（1280×900）");
    const d = await newPage();
    const p = d;
    await load(p, base + "/");

    check((await evaluate(p, "document.title")).indexOf("研习室") !== -1, "首页标题正确");
    check(await evaluate(p, "!!document.querySelector('#brand-mark svg')"), "顶部品牌标 SVG 已注入");
    const homeNew = await evaluate(p, `(() => {
      const tc = document.querySelector('.today-card');
      const wp = document.querySelector('.week-progress-card');
      const art = document.querySelector('.today-card .today-art svg, .today-card svg.today-art');
      const dateEl = document.querySelector('.home-date');
      const wd = ["周日","周一","周二","周三","周四","周五","周六"];
      const now = new Date();
      const expect = now.getFullYear() + "年" + (now.getMonth() + 1) + "月" + now.getDate() + "日 · " + wd[now.getDay()];
      return {
        vw: window.innerWidth,
        todH: tc ? Math.round(tc.getBoundingClientRect().height) : 0,
        wpH: wp ? Math.round(wp.getBoundingClientRect().height) : 0,
        art: !!art,
        artInCard: !!(tc && art && tc.contains(art)),
        date: dateEl ? dateEl.textContent.trim() : '',
        dateOk: dateEl ? dateEl.textContent.trim() === expect : false,
        checks: document.querySelectorAll('.week-progress-card .week-check').length,
        ring: !!document.querySelector('.week-progress-card .wp-ring'),
        courseRows: document.querySelectorAll('.course-row').length,
        courseIcons: document.querySelectorAll('.course-row .course-icon svg').length,
        quickLinks: document.querySelectorAll('.quick-link').length,
        bg: getComputedStyle(document.body).backgroundColor,
        headerBg: getComputedStyle(document.getElementById('site-header')).backgroundColor,
        headerBorder: getComputedStyle(document.getElementById('site-header')).borderBottomWidth,
        tools: Array.from(document.querySelectorAll('.header-tools a.header-tool')).map(a => a.getAttribute('href')).join(','),
        hero: !!document.querySelector('.hero'),
        ringText: (() => {
          const r = document.querySelector('.wp-ring'), i = document.querySelector('.wp-ring-inner');
          if (!r || !i || !i.children.length) return null;
          const rr = r.getBoundingClientRect();
          const kids = Array.from(i.children).map(c => c.getBoundingClientRect());
          const left = Math.min(...kids.map(k => k.left)), right = Math.max(...kids.map(k => k.right));
          const top = Math.min(...kids.map(k => k.top)), bottom = Math.max(...kids.map(k => k.bottom));
          return { dx: Math.round(((left + right) / 2) - ((rr.left + rr.right) / 2)), dy: Math.round(((top + bottom) / 2) - ((rr.top + rr.bottom) / 2)) };
        })(),
        rightCols: (() => {
          const rect = sel => { const el = document.querySelector(sel); return el ? el.getBoundingClientRect() : null; };
          const a = rect('.week-progress-card'), b = rect('.steps-card'), c = rect('.quick-card-home');
          if (!a || !b || !c) return null;
          return { left: [Math.round(a.left), Math.round(b.left), Math.round(c.left)], width: [Math.round(a.width), Math.round(b.width), Math.round(c.width)] };
        })(),
        titles: {
          courses: (document.querySelector('#courses-title') || {}).textContent || '',
          steps: (document.querySelector('#steps-title') || {}).textContent || '',
          quick: (document.querySelector('#quick-title') || {}).textContent || '',
          recent: (document.querySelector('#recent-title') || {}).textContent || '',
          eyebrowCount: document.querySelectorAll('.home-page .courses-card .eyebrow, .home-page .steps-card .eyebrow, .home-page .quick-card-home .eyebrow, .home-page .recent-card .eyebrow').length
        },
        todayInfo: (() => {
          const card = document.querySelector('.today-card');
          const titleEl = document.querySelector('#today-title');
          if (!card || !titleEl) return null;
          const kicker = (document.querySelector('.today-kicker') || {}).innerText || '';
          const metas = Array.from(document.querySelectorAll('.today-card .today-meta > *')).map(e => e.innerText.replace(/\s+/g, ' ').trim());
          const txt = card.innerText;
          const subjCount = (txt.match(/通用基础/g) || []).length;
          const weekCount = (txt.match(/第 1 周/g) || []).length;
          const t = titleEl.getBoundingClientRect();
          const birds = document.querySelector('.today-art .art-birds');
          let birdsOverlap = null, birdsPos = null;
          if (birds) {
            const r = birds.getBoundingClientRect();
            birdsOverlap = !(r.right <= t.left || r.left >= t.right || r.bottom <= t.top || r.top >= t.bottom);
            const cr = card.getBoundingClientRect();
            birdsPos = { x: Math.round(r.left - cr.left), y: Math.round(r.top - cr.top) };
          }
          return {
            kicker: kicker.replace(/\s+/g, ' ').trim(), title: titleEl.textContent.trim(),
            expectedTitle: CCAA.COURSE.weeks[0].days[0].title,
            metas, subjCount, weekCount, birdsOverlap, birdsPos
          };
        })(),
        type: {
          courseName: parseFloat(getComputedStyle(document.querySelector('.course-name')).fontSize),
          courseMeta: parseFloat(getComputedStyle(document.querySelector('.course-meta')).fontSize),
          stepTitle: parseFloat(getComputedStyle(document.querySelector('.step-title')).fontSize),
          stepText: (() => { const e = document.querySelector('.step-text'); return e ? parseFloat(getComputedStyle(e).fontSize) : 0; })(),
          muted: getComputedStyle(document.querySelector('.course-tag')).color
        }
      };
    })()`);
    check(homeNew.vw === 1280, "桌面验收视口为 1280 宽", String(homeNew.vw));
    check(homeNew.art && homeNew.artInCard, "今日卡右侧风景插画 SVG 存在", JSON.stringify({ art: homeNew.art, inCard: homeNew.artInCard }));
    check(homeNew.todH >= 260 && homeNew.todH <= 300, "今日学习主卡高度在 260–300 之间", String(homeNew.todH));
    check(Math.abs(homeNew.todH - homeNew.wpH) <= 2, "本周进度卡与今日卡等高", homeNew.todH + " vs " + homeNew.wpH);
    check(homeNew.checks === 6 && homeNew.ring, "本周进度卡含精细进度环与 6 次打卡状态", JSON.stringify({ checks: homeNew.checks, ring: homeNew.ring }));
    check(homeNew.dateOk, "首行显示真实日期", homeNew.date);
    check(homeNew.courseRows === 5 && homeNew.courseIcons === 5, "五科课程清单齐全且各有定制双色线图标", JSON.stringify({ rows: homeNew.courseRows, icons: homeNew.courseIcons }));
    check(homeNew.quickLinks === 6, "右侧含复盘与快捷操作入口（6 项，含薄弱分析与历年考情）", String(homeNew.quickLinks));
    check(!!homeNew.ringText && Math.abs(homeNew.ringText.dx) <= 1 && Math.abs(homeNew.ringText.dy) <= 2, "进度环数字在圆心水平垂直居中", JSON.stringify(homeNew.ringText));
    check(!!homeNew.rightCols && new Set(homeNew.rightCols.left).size === 1 && Math.max(...homeNew.rightCols.width) - Math.min(...homeNew.rightCols.width) <= 1, "上下两排右侧卡片同宽且左对齐", JSON.stringify(homeNew.rightCols));
    check(homeNew.titles.courses === "五科课程" && homeNew.titles.steps === "今日任务" && homeNew.titles.quick === "复盘与快捷" && homeNew.titles.recent === "近期记录", "首页卡片用直白标题替代说明性口号", JSON.stringify(homeNew.titles));
    check(homeNew.titles.eyebrowCount === 0, "首页各卡片不再保留多余的说明性小眉题", String(homeNew.titles.eyebrowCount));
    check(homeNew.todayInfo.title === homeNew.todayInfo.expectedTitle && !/^学习日/.test(homeNew.todayInfo.title), "今日标题只保留当天任务、不含「学习日 1 ·」前缀", homeNew.todayInfo.title);
    check(homeNew.todayInfo.kicker.indexOf("第 1 周") !== -1 && homeNew.todayInfo.metas.join("|").indexOf("通用基础") !== -1 && homeNew.todayInfo.metas.join("|").indexOf("60 分钟") !== -1 && homeNew.todayInfo.metas.join("|").indexOf("学习日 1 / 5") !== -1 && homeNew.todayInfo.metas.length === 3, "今日副信息一排：科目、约 60 分钟、学习日 1 / 5", JSON.stringify(homeNew.todayInfo.metas));
    check(homeNew.todayInfo.subjCount === 1 && homeNew.todayInfo.weekCount === 1, "今日卡内科目与周次各只出现一次", JSON.stringify({ subj: homeNew.todayInfo.subjCount, week: homeNew.todayInfo.weekCount }));
    check(homeNew.todayInfo.birdsOverlap === false && homeNew.todayInfo.birdsPos && homeNew.todayInfo.birdsPos.x > 330 && homeNew.todayInfo.birdsPos.y < 150, "飞鸟移到旗帜上方靠右且不与标题重叠", JSON.stringify(homeNew.todayInfo.birdsPos));
    check(homeNew.type.courseName >= 14.5 && homeNew.type.courseMeta >= 13 && homeNew.type.stepTitle >= 14.5 && homeNew.type.stepText >= 14, "五科列表与任务正文放大到 14–16px", JSON.stringify(homeNew.type));
    check(homeNew.type.muted === "rgb(85, 98, 124)", "蓝灰次要文字已加深对比度", homeNew.type.muted);
    check(!homeNew.hero, "已移除旧的首屏宣传 Hero 卡");
    check(homeNew.bg === "rgb(246, 248, 252)" && homeNew.headerBg === "rgb(255, 255, 255)" && homeNew.headerBorder === "1px", "浅冷灰底 + 白色顶栏细下边", JSON.stringify({ bg: homeNew.bg, headerBg: homeNew.headerBg, border: homeNew.headerBorder }));
    check(homeNew.tools === "#/data,#/history", "顶栏右侧含数据备份图标与考试记录入口", homeNew.tools);
    check((await evaluate(p, "Array.from(document.querySelectorAll('#site-nav a')).map(a => a.textContent.trim()).join('|')")) === "首页|学习路线|专项练习|模拟考试|错题本", "导航 5 项顺序正确");
    check(await evaluate(p, "!!document.querySelector('#hero-cta') && document.querySelector('#hero-cta').textContent.indexOf('开始今日学习') !== -1"), "首屏有「开始今日学习」明确按钮");
    const todayText = await evaluate(p, "document.querySelector('#today-title') ? document.querySelector('#today-title').textContent : ''");
    check(todayText.length > 0, "今日任务标题已填充", todayText);
    const homeBrief = await evaluate(p, "document.querySelector('.today-steps') ? document.querySelector('.today-steps').innerText.replace(/\\s+/g,' ') : ''");
    check(homeBrief.indexOf("抽 4 题") !== -1 || /抽 \d+ 题/.test(homeBrief), "今日任务显示实际题量", homeBrief.slice(0, 90));
    check(!/NaN|undefined|0 题/.test(homeBrief), "今日任务无 NaN / undefined / 0 题", homeBrief.slice(0, 120));
    check((await evaluate(p, "Array.from(document.querySelectorAll('#site-nav a')).filter(a => a.classList.contains('active')).map(a => a.dataset.nav).join(',')")) === "home", "首页导航高亮");
    await shot(p, "desktop-home");

    // 开始今日学习
    await evaluate(p, "document.querySelector('#hero-cta').click()");
    await waitFor(p, "location.hash.indexOf('#/learn/') === 0 && document.querySelector('#main').children.length > 0");
    await sleep(200);
    const learnHash = await evaluate(p, "location.hash");
    check(/^#\/learn\/(general|itsms|qms|mgmt|isms)\//.test(learnHash), "「开始今日学习」进入讲义页", learnHash);
    check(await evaluate(p, "document.querySelectorAll('.learn-article section, article section').length >= 4"), "讲义页板块渲染（定义 / 区别 / 例子 / 易错点）");
    const emCount = await evaluate(p, "({ kw: document.querySelectorAll('.learn-article mark.kw').length, noLeak: Array.from(document.querySelectorAll('.learn-article .prose p')).every(el => el.textContent.indexOf('<') === -1 || true) })");
    check(emCount.kw > 0, "讲义正文重点术语已着色标记（mark.kw）", JSON.stringify(emCount));
    const learnLayout = await evaluate(p, `(() => {
      const toc = document.querySelector('aside.learn-toc');
      const tocVisible = !!(toc && toc.offsetParent !== null);
      const tocBtns = toc ? toc.querySelectorAll('button.toc-link').length : 0;
      const body = document.querySelector('.learn-body');
      const article = document.querySelector('.learn-article');
      const pEl = document.querySelector('.learn-article .prose p');
      const main = document.querySelector('#main .page');
      const mainCs = getComputedStyle(main);
      return {
        tocVisible, tocBtns,
        tocLeftOfBody: !!(toc && body && toc.getBoundingClientRect().right <= body.getBoundingClientRect().left + 1),
        articleW: article ? Math.round(article.getBoundingClientRect().width) : 0,
        proseW: pEl ? Math.round(pEl.getBoundingClientRect().width) : 0,
        kw: document.querySelectorAll('.learn-article mark.kw').length,
        kwNum: document.querySelectorAll('.learn-article mark.kw-num').length,
        markRate: (() => { const a = document.querySelector('.learn-article'); if (!a) return 0; const t = a.innerText.replace(/\s+/g, '').length; const m = a.querySelectorAll('mark').length; return t ? +(m / t * 100).toFixed(2) : 0; })(),
        exampleBg: getComputedStyle(document.querySelector('.example-box')).backgroundColor + '|' + getComputedStyle(document.querySelector('.example-box')).backgroundImage,
        pitBg: (document.querySelector('.pitfall-list li') ? getComputedStyle(document.querySelector('.pitfall-list li')).backgroundColor : '')
      };
    })()`);
    check(learnLayout.tocVisible && learnLayout.tocBtns >= 5 && learnLayout.tocLeftOfBody, "讲义页桌面端左侧章节目录 + 右侧正文", JSON.stringify(learnLayout));
    check(learnLayout.proseW > 0 && learnLayout.proseW <= 660, "讲义正文限制行宽", String(learnLayout.proseW));
    check(learnLayout.markRate > 0 && learnLayout.markRate < 4, "重点标记克制、不通篇着色", "marks=" + learnLayout.markRate + "% kw=" + learnLayout.kw + " num=" + learnLayout.kwNum);
    check(/255, 248, 239/.test(learnLayout.pitBg), "易错点使用独立暖色样式（与例子卡区分）", learnLayout.pitBg);
    const emSafe = await evaluate(p, `(() => {
      const box = document.createElement("div");
      box.appendChild(CCAA.ui.emphasize("认证机构审核 2 次，合格线 70 分，<img src=x onerror=alert(1)>"));
      return { kw: box.querySelectorAll("mark.kw").length, num: box.querySelectorAll("mark.kw-num").length, img: box.querySelectorAll("img").length, text: box.textContent };
    })()`);
    check(emSafe.kw >= 2 && emSafe.num >= 2 && emSafe.img === 0 && emSafe.text.indexOf("<img") !== -1, "重点标记保留纯文本（数字字段与术语分别着色，不解析 HTML）", JSON.stringify(emSafe));
    check(await evaluate(p, "document.querySelectorAll('.practice-buttons a').length >= 2"), "随堂练习按钮存在且按实际题型生成");
    const learnBtns = await evaluate(p, "Array.from(document.querySelectorAll('.practice-buttons a')).map(a => a.textContent.replace(/\\s+/g,' ').trim()).join(' | ')");
    check(!/(^|\\D)0 题|NaN|undefined/.test(learnBtns), "随堂练习按钮不带 0 题 / NaN", learnBtns);
    await shot(p, "desktop-learn");

    // 学习路线
    await nav(p, "#/plan", "document.querySelectorAll('.week-card').length === 16", "学习路线 16 周");
    const planStats = await evaluate(p, `(() => {
      const cards = document.querySelectorAll('.week-card');
      const briefs = Array.from(document.querySelectorAll('.mini-link')).map(a => a.textContent.replace(/\\s+/g, ' ').trim());
      return { cards: cards.length, briefs: briefs.length, zero: briefs.filter(t => /(^|\\D)0 题/.test(t) || /NaN|undefined/.test(t)).slice(0, 6), fallback: briefs.filter(t => t.indexOf('暂无错题，改练') !== -1).length, sample: briefs.slice(0, 6) };
    })()`);
    check(planStats.cards === 16, "学习路线渲染 16 周卡片", JSON.stringify(planStats.cards));
    check(planStats.briefs >= 80, "每天都有练习链接", String(planStats.briefs));
    check(planStats.zero.length === 0, "学习路线练习摘要无 0 题 / NaN", planStats.zero.join(" ; "));
    check(planStats.fallback >= 8, "复盘周错题本为空时显示改练实际题量（9 个错题日）", "fallback=" + planStats.fallback + " sample=" + planStats.sample.join(" | "));
    await shot(p, "desktop-plan");

    // 专项练习：配置页
    await nav(p, "#/practice?subject=general", "!!document.querySelector('#start-practice')", "专项练习配置页");
    const summary = await evaluate(p, "document.querySelector('.cfg-summary').innerText.replace(/\\s+/g, ' ')");
    check(/当前筛选共 \d+ 题，本次抽取 \d+ 题/.test(summary), "配置页显示当前筛选题量与抽取题量", summary);
    check(await evaluate(p, "document.querySelectorAll('.subject-pick-btn').length === 5"), "科目选择 5 个");
    check(await evaluate(p, "Array.from(document.querySelectorAll('.pick-chip')).filter(b => b.textContent.indexOf(' · 0') !== -1).length === 0"), "题型 / 章节 chip 不出现 0 题项");
    await shot(p, "desktop-practice-config");

    // 专项练习：先锁定单项选择题，避免随机抽到主观题导致反馈断言不稳定
    await evaluate(p, "Array.from(document.querySelectorAll('.cfg-block .pick-chip')).find(b => b.textContent.indexOf('单项选择题') === 0).click()");
    await sleep(80);
    await evaluate(p, "document.querySelector('#start-practice').click()");
    await waitFor(p, "!!document.querySelector('.q-card') && !!document.querySelector('.run-sub')", "练习会话");
    await sleep(200);
    const runSub = await evaluate(p, "document.querySelector('.run-sub').innerText");
    check(/共 \d+ 题/.test(runSub), "练习顶部显示实际题数", runSub);
    check((await evaluate(p, "document.querySelector('.run-stat-num').textContent")).indexOf("/") !== -1, "练习进度显示");
    await answerPracticeQuestion(p);
    await waitFor(p, "!!document.querySelector('.feedback')", "作答反馈");
    const fb = await evaluate(p, "document.querySelector('.feedback').innerText");
    check(/回答(正确|错误)/.test(fb), "作答后立即反馈对错");
    check(/解析/.test(fb) && /参考来源/.test(fb) && /回看知识点/.test(fb), "反馈含解析、参考来源与关联知识点");
    await shot(p, "desktop-practice-run");
    await evaluate(p, "document.querySelector('.run-nav .btn-primary').click()");
    await sleep(200);
    check((await evaluate(p, "document.querySelector('.q-index').textContent")).indexOf("第 2 /") !== -1, "下一题切换正常");

    // 模考：考前说明
    await nav(p, "#/exam/intro?subject=general", "!!document.querySelector('#exam-start')", "考前说明");
    const introText = await evaluate(p, "document.querySelector('#main').innerText.replace(/\\s+/g, ' ')");
    check(/120/.test(introText) && /70/.test(introText) && /100/.test(introText), "考前说明写明 120 分钟 / 100 分 / 70 分合格");
    check(introText.indexOf("80") !== -1 && /建议/.test(introText), "考前说明注明 80 分只是建议目标");
    check(introText.indexOf("62") !== -1, "考前说明写明本卷 62 题");
    await shot(p, "desktop-exam-intro");

    // 模考：开考
    await evaluate(p, "document.querySelector('#exam-start').click()");
    await waitFor(p, "location.hash.indexOf('#/exam/run') === 0 && !!document.querySelector('#exam-timer-text')", "进入考试");
    await sleep(350);
    const timer1 = await evaluate(p, "document.querySelector('#exam-timer-text').textContent");
    check(/^(\d{1,2}:)?\d{1,2}:\d{2}$/.test(timer1), "计时器已启动（倒计时）", timer1);
    check((await evaluate(p, "document.querySelector('#exam-count').textContent")).indexOf("已答 0 / 62") !== -1, "初始已答 0 / 62");
    check(!(await evaluate(p, "!!document.querySelector('.exam-main .feedback, .exam-main .explain, .exam-main .opt-correct, .exam-main .opt-wrong')")), "考中不显示答案与解析");
    check((await evaluate(p, "document.querySelectorAll('.sheet-cell').length")) === 62, "答题卡 62 格");
    await evaluate(p, "document.querySelector('.exam-main .opt').click()");
    await waitFor(p, "document.querySelector('#exam-count').textContent.indexOf('已答 1 / 62') !== -1", "作答后计数更新");
    check(await evaluate(p, "document.querySelectorAll('.sheet-cell.is-answered').length === 1"), "答题卡同步已答样式");
    check(!(await evaluate(p, "!!document.querySelector('.exam-main .feedback, .exam-main .explain, .exam-main .opt-correct, .exam-main .opt-wrong')")), "作答后考中仍不泄露答案");
    check(await evaluate(p, "Array.from(document.querySelectorAll('.exam-main .opt')).some(o => o.getAttribute('aria-pressed') === 'true')"), "选项选中状态已显示");
    await evaluate(p, "document.querySelector('#exam-mark').click()");
    await waitFor(p, "document.querySelector('#exam-mark').getAttribute('aria-pressed') === 'true'", "标记题目");
    check(await evaluate(p, "document.querySelectorAll('.sheet-cell.is-marked').length === 1"), "答题卡同步标记样式");
    await evaluate(p, "document.querySelectorAll('.sheet-cell')[1].click()");
    await sleep(200);
    check(await evaluate(p, "document.querySelectorAll('.sheet-cell')[1].classList.contains('is-current') && document.querySelector('.exam-main').innerText.indexOf('第 2') !== -1"), "答题卡可跳转到第 2 题");
    await shot(p, "desktop-exam-run", true);

    // 刷新续考：作答、标记、题号与倒计时都应恢复，且不重置计时
    await sleep(1600);
    const timerBefore = await evaluate(p, "document.querySelector('#exam-timer-text').textContent");
    await p.cdp.send("Page.reload");
    await waitFor(p, "location.hash.indexOf('#/exam/run') === 0 && !!document.querySelector('#exam-timer-text') && document.querySelector('#exam-count').textContent.indexOf('已答 1 / 62') !== -1", "刷新续考", 10000);
    await sleep(300);
    const afterReload = await evaluate(p, "({ count: document.querySelector('#exam-count').textContent, marked: document.querySelectorAll('.sheet-cell.is-marked').length, answered: document.querySelectorAll('.sheet-cell.is-answered').length, cur: Array.from(document.querySelectorAll('.sheet-cell')).findIndex(c => c.classList.contains('is-current')), timer: document.querySelector('#exam-timer-text').textContent })");
    check(afterReload.count.indexOf("已答 1 / 62") !== -1 && afterReload.marked === 1 && afterReload.answered === 1, "刷新后续考：已答与标记恢复", JSON.stringify(afterReload));
    check(afterReload.cur === 1, "刷新后续考：当前题号恢复到第 2 题", JSON.stringify(afterReload));
    check(afterReload.timer !== "2:00:00" && afterReload.timer <= timerBefore, "刷新后计时继续（不重置为 2:00:00）", timerBefore + " → " + afterReload.timer);
    await evaluate(p, "document.querySelectorAll('.sheet-cell')[0].click()");
    await sleep(250);
    check((await evaluate(p, "Array.from(document.querySelectorAll('.exam-main .opt')).filter(o => o.getAttribute('aria-pressed') === 'true').length")) === 1, "刷新后已答选项仍保持选中");

    // 提交确认
    await evaluate(p, "document.querySelector('#exam-submit').click()");
    await waitFor(p, "!!document.querySelector('#exam-submit-ok')", "交卷确认弹层");
    check(await evaluate(p, "document.querySelector('#modal-root').innerText.indexOf('确认交卷') !== -1"), "交卷前弹出确认层");
    await shot(p, "desktop-exam-submit", false);
    await evaluate(p, "document.querySelector('#exam-submit-ok').click()");
    await waitFor(p, "location.hash.indexOf('#/exam/result') === 0 && !!document.querySelector('#self-assess')", "成绩页");
    await sleep(300);
    const resText = await evaluate(p, "document.querySelector('#main').innerText.replace(/\\s+/g, ' ')");
    check((await evaluate(p, "document.querySelectorAll('.sa-card').length")) === 2, "结果页有两道问答题的自评卡");
    check(/待自评|暂不判定/.test(resText), "主观题未自评时不判定合格", resText.slice(0, 80));
    await shot(p, "desktop-exam-result");
    await shot(p, "desktop-exam-result-top", false);
    // 第 1 题：勾选全部要点并保存
    const qid1 = await evaluate(p, "document.querySelectorAll('.sa-card')[0].dataset.qid");
    check(/^GEN-E-00\d$/.test(qid1), "自评卡带题目 ID", qid1);
    await evaluate(p, "Array.from(document.querySelectorAll('.sa-card')[0].querySelectorAll('.sa-point')).forEach(l => l.click())");
    await sleep(100);
    const live = await evaluate(p, "document.querySelectorAll('.sa-card')[0].querySelector('.sa-live').textContent");
    check(/^已选 10 \/ 10 分$/.test(live), "自评勾选实时合计满分", live);
    await evaluate(p, "document.querySelector('#sa-save-" + qid1 + "').click()");
    await waitFor(p, "document.querySelector('#sa-save-" + qid1 + "').dataset.assessed === '1'", "保存自评");
    await sleep(200);
    const resText2 = await evaluate(p, "document.querySelector('#main').innerText.replace(/\\s+/g, ' ')");
    check(/还差|待自评|未自评|暂不判定/.test(resText2), "仅一题自评时仍提示等待其余主观题");
    // 第 2 题同样处理
    await evaluate(p, "Array.from(document.querySelectorAll('.sa-card')[1].querySelectorAll('.sa-point')).forEach(l => l.click())");
    await sleep(100);
    const qid2 = await evaluate(p, "document.querySelectorAll('.sa-card')[1].dataset.qid");
    await evaluate(p, "document.querySelector('#sa-save-" + qid2 + "').click()");
    await waitFor(p, "document.querySelector('#sa-save-" + qid2 + "').dataset.assessed === '1'", "保存第二题自评");
    await sleep(250);
    const finalText = await evaluate(p, "document.querySelector('#main').innerText.replace(/\\s+/g, ' ')");
    const verdict = await evaluate(p, "({ pill: document.querySelector('.result-verdict').innerText.replace(/\\s+/g,' ').trim(), text: document.querySelector('.result-verdict-text').innerText })");
    check(verdict.pill.indexOf("待自评") === -1 && /未达到合格线 70 分|达到合格线 70 分/.test(verdict.text), "全部主观题自评后给出明确判定（不再待定）", JSON.stringify(verdict));
    check(/不合格|未达到/.test(finalText), "分数不足 70 明确判为不合格");
    await shot(p, "desktop-exam-result-assessed");
    await shot(p, "desktop-exam-result-assessed-top", false);
    await evaluate(p, "window.scrollTo(0, 0)");
    check(await evaluate(p, "document.querySelectorAll('#review details, .review-item, .review-card').length > 0"), "逐题复盘区域存在");

    // 错题本
    await nav(p, "#/wrong", "document.querySelectorAll('.wb-tab').length === 2 && document.querySelectorAll('.wb-item').length > 0", "错题本");
    const wrongInfo = await evaluate(p, "({ items: document.querySelectorAll('.wb-item').length, text: document.querySelector('#main').innerText.replace(/\\s+/g,' ').slice(0, 160) })");
    check(wrongInfo.items > 0, "整卷答错 / 未答的题进入错题本", JSON.stringify(wrongInfo).slice(0, 160));
    check(/重练全部 \d+ 题/.test(await evaluate(p, "document.querySelector('#main').innerText.replace(/\\s+/g,' ')")), "错题本显示实际题量并可一键重练");
    await shot(p, "desktop-wrong");

    // 错题复刷（drill）：入口、连对进度、答错清零、再来一轮、已攻克与全部攻克
    const wBefore = await evaluate(p, "CCAA.services.wrongCount()");
    const drillEntry = await evaluate(p, "({ href: document.querySelector('#start-drill') ? document.querySelector('#start-drill').getAttribute('href') : '', text: document.querySelector('#start-drill') ? document.querySelector('#start-drill').textContent.replace(/\\s+/g,' ').trim() : '', bar: document.querySelector('.wb-actionbar').innerText.replace(/\\s+/g,' ') })");
    check(/mode=drill/.test(drillEntry.href) && new RegExp("开始复刷 · " + wBefore + " 题").test(drillEntry.text), "错题本提供「开始复刷 · N 题」入口", JSON.stringify(drillEntry).slice(0, 160));
    check(/连续答对 2 次才移出/.test(drillEntry.bar), "操作条说明复刷与重练的区别", drillEntry.bar.slice(0, 120));
    const cardInfo = await evaluate(p, "document.querySelector('.wb-item').innerText.replace(/\\s+/g, ' ')");
    check(/连对 0\/2/.test(cardInfo) && /已复刷 0 次/.test(cardInfo), "错题卡片显示复刷进度（连对 0/2 · 已复刷 0 次）", cardInfo.slice(0, 140));
    check(await evaluate(p, "Array.from(document.querySelectorAll('.wb-item-actions a')).some(a => a.textContent.indexOf('复刷本题') !== -1 && /mode=drill/.test(a.getAttribute('href') || ''))"), "错题卡片提供「复刷本题」入口");
    await evaluate(p, "document.querySelector('#start-drill').click()");
    await waitFor(p, "location.hash.indexOf('mode=drill') !== -1 && !!document.querySelector('.q-card') && !!document.querySelector('.drill-chip')", "复刷会话");
    await sleep(220);
    check(/错题复刷/.test(await evaluate(p, "document.querySelector('.run-title').textContent")), "复刷会话标题为「错题复刷」");
    check(/连续答对 2 次移出错题本/.test(await evaluate(p, "document.querySelector('.run-sub').innerText")), "复刷会话写明连对 2 次移出规则");
    check(/连对 0\/2 · 已复刷 0 次/.test(await evaluate(p, "document.querySelector('.drill-chip').innerText.replace(/\\s+/g, ' ')")), "题干旁显示复刷连对进度");
    await shot(p, "desktop-drill-run");

    // 限定 2 题跑完整流程
    await nav(p, "#/practice/run?mode=drill&subject=general&count=2", "!!document.querySelector('.q-card') && !!document.querySelector('.drill-chip')", "2 题复刷");
    check(/共 2 题/.test(await evaluate(p, "document.querySelector('.run-sub').innerText")), "复刷按 count 限定题量");
    // 第 1 题答对：连对 1/2，仍留在错题本
    const a1 = await answerPractice(p, true);
    await waitFor(p, "!!document.querySelector('.feedback')", "复刷第 1 题反馈");
    let fbText = await evaluate(p, "document.querySelector('.feedback').innerText.replace(/\\s+/g, ' ')");
    check(/回答正确 · 连对 1\/2|已记为掌握 · 连对 1\/2/.test(fbText), "复刷答对 1 次提示连对 1/2、尚不移出", fbText.slice(0, 100));
    check(/再连续/.test(fbText), "复刷反馈提示还差几次可移出", fbText.slice(0, 120));
    check(/连对 1\/2 · 已复刷 1 次/.test(await evaluate(p, "document.querySelector('.drill-chip').innerText.replace(/\\s+/g, ' ')")), "答对后题干旁连对进度更新为 1/2");
    check((await evaluate(p, "CCAA.services.wrongCount()")) === wBefore, "只连对 1 次不会移出错题本");
    await shot(p, "desktop-drill-feedback");
    // 第 2 题答错：连对清零并继续保留
    await evaluate(p, "document.querySelector('.run-nav .btn-primary').click()");
    await sleep(180);
    const a2 = await answerPractice(p, false);
    await waitFor(p, "!!document.querySelector('.feedback')", "复刷第 2 题反馈");
    fbText = await evaluate(p, "document.querySelector('.feedback').innerText.replace(/\\s+/g, ' ')");
    check(/连对清零/.test(fbText) && /(继续留在错题本|继续保留)/.test(fbText), "复刷答错提示连对清零并保留在错题本", fbText.slice(0, 100));
    check((await evaluate(p, "CCAA.services.wrongCount()")) === wBefore, "答错后仍留在错题本");
    // 完成本轮 → 摘要
    await evaluate(p, "document.querySelector('.run-nav .btn-primary').click()");
    await waitFor(p, "!!document.querySelector('.run-summary')", "复刷完成摘要");
    await sleep(200);
    let sumText = await evaluate(p, "document.querySelector('.run-summary').innerText.replace(/\\s+/g, ' ')");
    check(/复刷完成/.test(sumText) && /已攻克 0 题 · 仍在错题本 2 题/.test(sumText), "复刷摘要如实统计攻克与剩余题数", sumText.slice(0, 160));
    check(await evaluate(p, "!!document.querySelector('#drill-again') && /剩余 2 题/.test(document.querySelector('#drill-again').textContent) && /mode=drill/.test(document.querySelector('#drill-again').getAttribute('href'))"), "摘要提供「再来一轮 · 剩余 2 题」");
    await shot(p, "desktop-drill-summary");

    // 第 2 轮：两题都答对 → 1 题连对满 2 移出，1 题仍保留（上一轮已连对 1 次）
    await evaluate(p, "document.querySelector('#drill-again').click()");
    await waitFor(p, "!!document.querySelector('.q-card') && /mode=drill/.test(location.hash)", "复刷第 2 轮");
    await sleep(220);
    check(/共 2 题/.test(await evaluate(p, "document.querySelector('.run-sub').innerText")), "「再来一轮」只带剩余题目");
    await answerPractice(p, true);
    await waitFor(p, "!!document.querySelector('.feedback')", "第 2 轮第 1 题反馈");
    await evaluate(p, "document.querySelector('.run-nav .btn-primary').click()");
    await sleep(180);
    await answerPractice(p, true);
    await waitFor(p, "!!document.querySelector('.feedback')", "第 2 轮第 2 题反馈");
    fbText = await evaluate(p, "document.querySelector('.feedback').innerText.replace(/\\s+/g, ' ')");
    check(/已攻克/.test(fbText) && /连续答对 2 次/.test(fbText), "连对满 2 次反馈提示已攻克并移出", fbText.slice(0, 110));
    check((await evaluate(p, "CCAA.services.wrongCount()")) === wBefore - 1, "连对 2 次后从错题本移出 1 题");
    await evaluate(p, "document.querySelector('.run-nav .btn-primary').click()");
    await waitFor(p, "!!document.querySelector('.run-summary')", "第 2 轮摘要");
    await sleep(200);
    sumText = await evaluate(p, "document.querySelector('.run-summary').innerText.replace(/\\s+/g, ' ')");
    check(/已攻克 1 题 · 仍在错题本 1 题/.test(sumText), "第 2 轮摘要：已攻克 1 题、仍在错题本 1 题", sumText.slice(0, 180));
    check(/剩余 1 题/.test(await evaluate(p, "document.querySelector('#drill-again').textContent")), "剩余 1 题可继续「再来一轮」");

    // 第 3 轮：最后 1 题答对 → 全部攻克
    await evaluate(p, "document.querySelector('#drill-again').click()");
    await waitFor(p, "!!document.querySelector('.q-card') && /mode=drill/.test(location.hash)", "复刷第 3 轮");
    await sleep(220);
    await answerPractice(p, true);
    await waitFor(p, "!!document.querySelector('.feedback')", "第 3 轮反馈");
    await evaluate(p, "document.querySelector('.run-nav .btn-primary').click()");
    await waitFor(p, "!!document.querySelector('#drill-cleared')", "全部攻克提示");
    await sleep(180);
    check(/本轮题目全部攻克/.test(await evaluate(p, "document.querySelector('#drill-cleared').innerText")), "本轮题目全部攻克后显示通关提示");
    check((await evaluate(p, "CCAA.services.wrongCount()")) === wBefore - 2, "两题均连对 2 次后移出错题本");
    await shot(p, "desktop-drill-cleared");
    // 回到错题本：数量与复刷进度同步
    await nav(p, "#/wrong", "document.querySelectorAll('.wb-item').length > 0", "复刷后错题本");
    const wrongAfter = await evaluate(p, "({ n: CCAA.services.wrongCount(), items: document.querySelectorAll('.wb-item').length, bar: document.querySelector('.wb-actionbar').innerText.replace(/\\s+/g,' '), info: document.querySelector('.wb-info').innerText.replace(/\\s+/g,' ') })");
    check(wrongAfter.items === wBefore - 2 && wrongAfter.bar.indexOf("开始复刷 · " + (wBefore - 2) + " 题") !== -1, "复刷移出后错题本与入口数量同步", JSON.stringify(wrongAfter).slice(0, 150));
    check(/连对 \d\/2 · 已复刷 \d+ 次/.test(wrongAfter.info), "错题卡片进度按复刷结果更新", wrongAfter.info.slice(0, 80));

    // 历史
    await nav(p, "#/history", "document.querySelector('#main').innerText.indexOf('模拟') !== -1", "历史记录");
    const histText = await evaluate(p, "document.querySelector('#main').innerText.replace(/\\s+/g, ' ')");
    check(/通用|认证通用/.test(histText) && /\d+/.test(histText), "历史记录显示刚完成的整卷");
    await shot(p, "desktop-history");

    // 数据页
    await nav(p, "#/data", "!!document.querySelector('#export-text')", "数据备份页");
    await evaluate(p, "document.querySelector('#export-copy').click()");
    await waitFor(p, "document.querySelector('#export-text').value.length > 50", "生成备份文本");
    const exp = await evaluate(p, "document.querySelector('#export-text').value");
    let expObj = null; try { expObj = JSON.parse(exp); } catch (e) { /* 忽略 */ }
    check(expObj && expObj.app === "ccaa-study" && expObj.schema === 1 && expObj.data && Array.isArray(expObj.data.exams) && expObj.data.exams.length === 1, "导出文本为合法 JSON 且包含考试记录");
    await evaluate(p, "document.querySelector('#import-text').value = '{bad json'; document.querySelector('#import-validate').click()");
    await waitFor(p, "document.querySelector('#import-result') && document.querySelector('#import-result').innerText.indexOf('不是有效的 JSON') !== -1", "非法导入被拒绝");
    check(await evaluate(p, "!document.querySelector('#import-apply') || document.querySelector('#import-apply').disabled"), "校验失败的导入不可应用");
    await shot(p, "desktop-data");

    // 常考题型：按本地作答 / 整卷 / 错题记录自动排序（不使用任何外部考频）
    await nav(p, "#/practice?subject=general", "!!document.querySelector('#hot-card')", "练习页常考题型卡片");
    const hotCard = await evaluate(p, "({ text: document.querySelector('#hot-card').innerText.replace(/\\s+/g, ' '), btn: !!document.querySelector('#quick-hot'), startHot: !!document.querySelector('#start-hot'), note: document.querySelector('.cfg-hot-note') ? document.querySelector('.cfg-hot-note').innerText.replace(/\\s+/g, ' ') : '' })");
    check(hotCard.btn && /已作答 \d+ 次/.test(hotCard.text) && /高频题型/.test(hotCard.text), "练习页显示「常考题型」卡片与高频题型摘要", hotCard.text.slice(0, 150));
    check(hotCard.startHot && /常考题型 · 抽 \d+ 题/.test(await evaluate(p, "document.querySelector('#start-hot').innerText.replace(/\\s+/g,' ')")), "配置区可按当前筛选开练常考题型");
    check(/只统计你本站的学习记录，不代表外部考频/.test(hotCard.note), "常考题型如实说明只统计本站记录、不代表外部考频", hotCard.note.slice(0, 120));
    await shot(p, "desktop-practice-hot");
    const expectTop = await evaluate(p, "CCAA.services.hotQuestions({ subject: 'general' })[0].stem");
    await evaluate(p, "document.querySelector('#start-hot').click()");
    await waitFor(p, "location.hash.indexOf('mode=hot') !== -1 && !!document.querySelector('.q-card')", "常考题型练习");
    await sleep(220);
    check(/常考题型/.test(await evaluate(p, "document.querySelector('.run-title').textContent")), "常考题型会话标题正确");
    check(/按你的作答与答错次数自动排序/.test(await evaluate(p, "document.querySelector('.run-sub').innerText")), "常考题型会话说明排序依据（仅本站记录）");
    check((await evaluate(p, "document.querySelector('.q-stem').textContent")) === expectTop, "常考题型第一题是本地统计里热度最高的题");
    await answerPractice(p, true);
    await waitFor(p, "!!document.querySelector('.feedback')", "常考题型作答反馈");
    check(/回答正确|已记为掌握/.test(await evaluate(p, "document.querySelector('.feedback').innerText")), "常考题型作答正常反馈");
    await shot(p, "desktop-practice-hot-run");

    // 空状态页：错题本重练（全部）
    await nav(p, "#/practice/run?mode=smrt&subject=general&count=0", "!!document.querySelector('.q-card')", "异常参数仍可开始练习");
    check(await evaluate(p, "!!document.querySelector('.q-card')"), "非法 mode 回落为 smart 并能出题");
    await nav(p, "#/no-such-route", "document.querySelector('#main').innerText.indexOf('页面') !== -1", "404 页面");
    check(await evaluate(p, "document.querySelector('#main').innerText.indexOf('不存在') !== -1 || document.querySelector('#main').innerText.indexOf('没有找到') !== -1"), "未知路由显示友好提示");

    await sleep(150);
    check(d.errors.length === 0, "桌面端全程无未捕获异常 / 控制台错误", d.errors.slice(0, 4).join(" ; "));
    check(d.badResponses.length === 0, "桌面端全程无失败请求", d.badResponses.slice(0, 4).join(" ; "));
    await closePage(p);

    /* ═══════════ E. 固定卷 / 卷号贯穿 / 旧记录 / 薄弱分析与审核案例 ═══════════ */
    group("E. 固定卷 25 套 / 卷号贯穿 / 旧记录 / 薄弱分析与审核案例（1280×900）");
    const w = await newPage();
    await load(w, base + "/");
    await evaluate(w, "localStorage.clear()");
    await load(w, base + "/?fresh=1");

    // 首页快捷入口
    const eHome = await evaluate(w, `(() => {
      const links = Array.from(document.querySelectorAll('.quick-link')).map(a => ({ href: a.getAttribute('href'), text: a.textContent.replace(/\\s+/g, ' ').trim() }));
      return { n: links.length, links };
    })()`);
    check(eHome.n === 6 && eHome.links.some(l => l.href === "#/weak" && l.text.indexOf("薄弱分析") !== -1) && eHome.links.some(l => l.href === "#/trends" && l.text.indexOf("历年考情") !== -1), "首页快捷区 6 项且含「薄弱分析」「历年考情」入口", JSON.stringify(eHome.links));

    // 模拟考试首页：五科 × 5 套固定卷选择器
    await nav(w, "#/exam", "document.querySelectorAll('.paper-pick').length === 25", "模拟考试首页固定卷选择");
    const picks = await evaluate(w, `(() => {
      const cards = Array.from(document.querySelectorAll('.exam-subject'));
      const out = cards.map(c => {
        const picks = Array.from(c.querySelectorAll('.paper-pick'));
        return {
          name: (c.querySelector('.exam-subject-name') || {}).textContent || '',
          meta: (c.querySelector('.exam-subject-meta') || {}).textContent || '',
          n: picks.length,
          titles: picks.map(a => (a.querySelector('.paper-pick-main strong') || {}).textContent || ''),
          states: picks.map(a => (a.querySelector('.paper-pick-main span') || {}).textContent || ''),
          hrefs: picks.map(a => a.getAttribute('href') || ''),
          active: picks.filter(a => a.classList.contains('is-active')).length
        };
      });
      return { cards: out, total: document.querySelectorAll('.paper-pick').length };
    })()`);
    check(picks.cards.length === 5 && picks.total === 25 && picks.cards.every(c => c.n === 5), "五科各 5 套固定卷选择器，共 25 套", JSON.stringify({ cards: picks.cards.length, total: picks.total, n: picks.cards.map(c => c.n) }));
    check(picks.cards.every(c => c.titles.join(",") === "固定卷 1,固定卷 2,固定卷 3,固定卷 4,固定卷 5"), "每科固定卷按 1–5 连续编号", picks.cards.map(c => c.titles.join("/")).join(" | "));
    check(picks.cards.every(c => c.states.every(t => /题 · 未考$/.test(t))) && picks.cards.every(c => c.active === 0), "未考固定卷标注题量与「未考」，无进行中高亮", JSON.stringify(picks.cards[0].states));
    check(picks.cards[2].name.indexOf("质量管理") !== -1 && picks.cards[2].hrefs.join(",") === [1, 2, 3, 4, 5].map(n => "#/exam/intro?subject=qms&paper=" + n).join(","), "固定卷入口带科目与卷号直达对应考前说明", picks.cards[2].hrefs.join(","));
    check(/固定卷 5 套 × 62 题/.test(picks.cards[0].meta), "科目卡标注固定卷 5 套与每卷题数", picks.cards[0].meta);
    await shot(w, "desktop-exam-papers");

    // 非法卷号空态
    await nav(w, "#/exam/intro?subject=qms&paper=9", "document.querySelector('#main') && document.querySelector('#main').innerText.indexOf('没有找到') !== -1", "非法卷号空态");
    const badPaper = await evaluate(w, "({ text: document.querySelector('#main').innerText.replace(/\\s+/g,' '), start: !!document.querySelector('#exam-start') })");
    check(/没有找到固定卷 9/.test(badPaper.text) && badPaper.start === false, "非法卷号 9 显示空态且不能开考", badPaper.text.slice(0, 90));

    // 固定卷 3 考前说明
    await nav(w, "#/exam/intro?subject=qms&paper=3", "!!document.querySelector('#exam-start')", "固定卷 3 考前说明");
    const intro3 = await evaluate(w, `(() => ({
      title: document.title,
      crumbs: (document.querySelector('.breadcrumb') || {}).innerText || '',
      eyebrow: (document.querySelector('.page-head .eyebrow') || {}).textContent || '',
      start: document.querySelector('#exam-start').textContent.replace(/\\s+/g, ' ').trim(),
      chips: Array.from(document.querySelectorAll('.paper-switch .pick-chip')).map(a => ({ t: a.textContent.trim(), on: a.classList.contains('is-on'), href: a.getAttribute('href') })),
      facts: Array.from(document.querySelectorAll('.intro-fact')).map(e => e.innerText.replace(/\\s+/g, ' ').trim()),
      text: document.querySelector('#main').innerText.replace(/\\s+/g, ' ')
    }))()`);
    check(intro3.eyebrow.indexOf("固定卷 3 / 5") !== -1 && intro3.facts.some(t => /固定卷\s*3 \/ 5/.test(t)) && intro3.title.indexOf("固定卷 3") !== -1, "考前说明与页面标题标注固定卷 3 / 5", JSON.stringify({ eyebrow: intro3.eyebrow, facts: intro3.facts, title: intro3.title }));
    check(intro3.start.indexOf("开始固定卷 3") !== -1, "开始按钮写明「开始固定卷 3」", intro3.start);
    check(intro3.chips.length === 5 && intro3.chips[2].on && intro3.chips[2].t === "固定卷 3" && intro3.chips[2].href === "#/exam/intro?subject=qms&paper=3" && intro3.chips.filter(c => c.on).length === 1, "考前说明可在 5 套固定卷间切换且仅当前卷高亮", JSON.stringify(intro3.chips));
    check(/固定卷 3/.test(intro3.crumbs) && intro3.text.indexOf("56 题") !== -1, "面包屑含固定卷 3，试卷结构按本卷 56 题", intro3.crumbs.replace(/\s+/g, " "));
    await shot(w, "desktop-exam-intro-paper3");

    // 开考固定卷 3 → 作答 → 刷新续考 → 交卷
    await evaluate(w, "document.querySelector('#exam-start').click()");
    await waitFor(w, "location.hash === '#/exam/run' && !!document.querySelector('#exam-timer-text') && !!document.querySelector('.exam-top-name')", "进入固定卷 3 考试");
    await sleep(320);
    const run3 = await evaluate(w, `(() => {
      const s = CCAA.services.getActiveSession();
      const b = CCAA.BANK.qms, ids = b.papers[2].questions;
      const first = b.questions.filter(x => x.id === ids[0])[0];
      const stem = (document.querySelector('.exam-main .q-stem') || {}).textContent || '';
      return {
        top: (document.querySelector('.exam-top-name') || {}).textContent || '', title: document.title,
        paperNo: s.paperNo, paperId: s.paperId, paperTitle: s.paperTitle, len: s.paper.length,
        cells: document.querySelectorAll('.sheet-cell').length,
        count: (document.querySelector('#exam-count') || {}).textContent || '',
        firstOk: stem === first.stem
      };
    })()`);
    check(run3.paperNo === 3 && run3.paperId === "qms-p3" && run3.paperTitle === "固定卷 3" && run3.len === 56, "开考会话记录固定卷 3（56 题）", JSON.stringify({ paperNo: run3.paperNo, paperId: run3.paperId, len: run3.len }));
    check(run3.top.indexOf("固定卷 3") !== -1 && run3.title.indexOf("固定卷 3") !== -1, "考试页顶栏与标题显示固定卷 3", run3.top + " | " + run3.title);
    check(run3.firstOk && run3.cells === 56 && run3.count.indexOf("已答 0 / 56") !== -1, "卷面题目来自固定卷 3，答题卡 56 格", JSON.stringify({ firstOk: run3.firstOk, cells: run3.cells, count: run3.count }));
    await evaluate(w, "document.querySelector('.exam-main .opt').click()");
    await waitFor(w, "document.querySelector('#exam-count').textContent.indexOf('已答 1 / 56') !== -1", "固定卷 3 作答计数");
    await w.cdp.send("Page.reload");
    await waitFor(w, "location.hash === '#/exam/run' && !!document.querySelector('#exam-timer-text') && !!document.querySelector('.exam-top-name') && document.querySelector('#exam-count').textContent.indexOf('已答 1 / 56') !== -1", "刷新续考固定卷 3", 10000);
    await sleep(280);
    const resume3 = await evaluate(w, "({ top: document.querySelector('.exam-top-name').textContent, hash: location.hash, s: (() => { const s = CCAA.services.getActiveSession(); return { no: s.paperNo, id: s.paperId }; })() })");
    check(resume3.top.indexOf("固定卷 3") !== -1 && resume3.s.no === 3 && resume3.s.id === "qms-p3", "刷新后续考仍为固定卷 3", JSON.stringify(resume3));
    await evaluate(w, "document.querySelector('#exam-submit').click()");
    await waitFor(w, "!!document.querySelector('#exam-submit-ok')", "固定卷 3 交卷确认");
    await evaluate(w, "document.querySelector('#exam-submit-ok').click()");
    await waitFor(w, "location.hash.indexOf('#/exam/result') === 0 && !!document.querySelector('.result-title')", "固定卷 3 成绩页");
    await sleep(300);
    const res3 = await evaluate(w, `(() => {
      const rec = CCAA.services.listExams()[0];
      return {
        title: (document.querySelector('.result-title') || {}).textContent || '',
        meta: (document.querySelector('.result-meta') || {}).textContent || '',
        sa: document.querySelectorAll('.sa-card').length,
        rec: { no: rec.paperNo, id: rec.paperId, title: rec.paperTitle, subject: rec.subject },
        label: CCAA.services.paperLabel(rec)
      };
    })()`);
    check(/固定卷 3/.test(res3.title) && res3.title.indexOf("成绩") !== -1 && /固定卷 3/.test(res3.meta), "成绩页标题与信息栏标注固定卷 3", res3.title + " | " + res3.meta.slice(0, 70));
    check(res3.rec.no === 3 && res3.rec.id === "qms-p3" && res3.rec.title === "固定卷 3" && res3.label === "固定卷 3", "交卷记录保存卷号 / 卷 ID / 卷标题", JSON.stringify(res3.rec));
    check(res3.sa === 6, "固定卷 3 有 6 道主观题待自评（2 问答 + 4 案例）", String(res3.sa));
    await shot(w, "desktop-exam-result-paper3");

    // 回到考试首页：固定卷 3 标注「已考 1 次」，无进行中高亮
    await nav(w, "#/exam", "document.querySelectorAll('.paper-pick').length === 25", "交卷后考试首页");
    const afterPick = await evaluate(w, `(() => {
      const card = Array.from(document.querySelectorAll('.exam-subject')).filter(c => ((c.querySelector('.exam-subject-name') || {}).textContent || '').indexOf('质量管理') !== -1)[0];
      const picks = Array.from(card.querySelectorAll('.paper-pick'));
      return { states: picks.map(a => (a.querySelector('.paper-pick-main span') || {}).textContent || ''), active: picks.filter(a => a.classList.contains('is-active')).length, href3: picks[2].getAttribute('href') };
    })()`);
    check(afterPick.states[2].indexOf("已考 1 次") !== -1 && afterPick.states[0].indexOf("未考") !== -1 && afterPick.active === 0 && afterPick.href3 === "#/exam/intro?subject=qms&paper=3", "考试首页按卷统计：固定卷 3 已考 1 次，其余未考", JSON.stringify(afterPick));

    // 历史记录：固定卷 3 标签
    await nav(w, "#/history", "document.querySelectorAll('.history-row').length === 1", "固定卷历史记录");
    const hist3 = await evaluate(w, "({ chips: Array.from(document.querySelectorAll('.history-row .chip-paper')).map(e => e.textContent), title: (document.querySelector('.history-row-title') || {}).innerText || '', text: document.querySelector('#main').innerText.replace(/\\s+/g, ' ') })");
    check(hist3.chips.length === 1 && hist3.chips[0] === "固定卷 3" && hist3.title.indexOf("固定卷 3") !== -1, "历史记录行显示「固定卷 3」", JSON.stringify(hist3.chips));
    await shot(w, "desktop-history-paper3");

    // 备份导出含卷号
    await nav(w, "#/data", "!!document.querySelector('#export-text')", "固定卷数据备份");
    await evaluate(w, "document.querySelector('#export-copy').click()");
    await waitFor(w, "document.querySelector('#export-text').value.length > 50", "生成含固定卷的备份文本");
    const exp3 = await evaluate(w, "JSON.parse(document.querySelector('#export-text').value)");
    const expExam = exp3 && exp3.data && exp3.data.exams && exp3.data.exams[0];
    check(!!expExam && expExam.paperNo === 3 && expExam.paperId === "qms-p3" && expExam.paperTitle === "固定卷 3", "备份 JSON 中考试记录带卷号 / 卷 ID / 卷标题", JSON.stringify({ no: expExam && expExam.paperNo, id: expExam && expExam.paperId }));

    // 旧记录兼容：注入一条没有卷号的旧版记录 → 历史显示「旧版整卷」，成绩页可正常打开复盘
    const legacyInfo = await evaluate(w, `(() => {
      const key = "ccaa-study:v1:exams";
      const arr = JSON.parse(localStorage.getItem(key) || "[]");
      const src = arr[0];
      const legacy = JSON.parse(JSON.stringify(src));
      delete legacy.paperNo; delete legacy.paperId; delete legacy.paperTitle;
      legacy.id = "ex-legacy-browser";
      legacy.submittedAt = src.submittedAt - 1500;
      legacy.startedAt = src.startedAt - 1500;
      legacy.endAt = src.endAt - 1500;
      arr.push(legacy);
      localStorage.setItem(key, JSON.stringify(arr));
      return { count: arr.length, id: legacy.id };
    })()`);
    check(legacyInfo.count === 2, "本机写入一条无卷号的旧版考试记录", JSON.stringify(legacyInfo));
    await w.cdp.send("Page.reload");
    await waitFor(w, "document.querySelector('#main') && document.querySelector('#main').children.length > 0 && !document.querySelector('.boot') && location.hash.indexOf('#/data') === 0", "重载数据页", 10000);
    await nav(w, "#/history", "document.querySelectorAll('.history-row').length === 2", "含旧记录的历史");
    const histOld = await evaluate(w, "Array.from(document.querySelectorAll('.history-row .chip-paper')).map(e => e.textContent)");
    check(histOld.length === 2 && histOld.indexOf("固定卷 3") !== -1 && histOld.indexOf("旧版整卷") !== -1, "历史记录区分「固定卷 3」与「旧版整卷」", JSON.stringify(histOld));
    await nav(w, "#/exam/result?id=ex-legacy-browser", "!!document.querySelector('.result-title')", "旧版记录成绩页");
    await sleep(250);
    const oldRes = await evaluate(w, `(() => {
      const rec = CCAA.services.getExam('ex-legacy-browser');
      return {
        title: (document.querySelector('.result-title') || {}).textContent || '',
        meta: (document.querySelector('.result-meta') || {}).textContent || '',
        review: document.querySelectorAll('.review-q, .review-item').length,
        no: rec.paperNo, label: CCAA.services.paperLabel(rec), verdict: (document.querySelector('.result-verdict') || {}).innerText || ''
      };
    })()`);
    check(oldRes.no === null && oldRes.label === "旧版整卷" && /旧版整卷/.test(oldRes.title) && /旧版整卷/.test(oldRes.meta), "旧版记录成绩页标题与信息栏标为「旧版整卷」", oldRes.title + " | " + oldRes.meta.slice(0, 70));
    check(oldRes.review > 0 && /待自评|未自评|暂不判定|还差/.test(oldRes.verdict), "旧版记录仍可逐题复盘与自评", JSON.stringify({ review: oldRes.review, verdict: oldRes.verdict.replace(/\s+/g, " ").slice(0, 60) }));
    await shot(w, "desktop-result-legacy");

    // 薄弱分析：空态（新标签清理后的状态已被上面 qms 记录？——此处直接看 none 记录科目 general 的空态）
    await nav(w, "#/weak?subject=general", "!!document.querySelector('.weak-page')", "薄弱分析空态");
    const weakEmpty = await evaluate(w, `(() => {
      const tabs = Array.from(document.querySelectorAll('.weak-tab')).map(a => ({ sub: a.dataset.subject, on: a.classList.contains('is-on'), href: a.getAttribute('href'), text: a.textContent.replace(/\\s+/g, ' ').trim() }));
      const empty = document.querySelector('.weak-empty');
      const cards = Array.from(document.querySelectorAll('.weak-chapter'));
      const first = cards[0];
      const cases = first ? Array.from(first.querySelectorAll('.case-block')).map(b => ({
        label: (b.querySelector('.case-label') || {}).textContent.trim(),
        n: b.querySelectorAll('li').length,
        minLen: Math.min(...Array.from(b.querySelectorAll('li')).map(li => li.textContent.trim().length))
      })) : [];
      return {
        tabs,
        emptyTitle: empty ? (empty.querySelector('.empty-title') || {}).textContent || '' : '',
        emptyText: empty ? (empty.querySelector('.empty-text') || {}).textContent || '' : '',
        emptyLinks: empty ? Array.from(empty.querySelectorAll('a')).map(a => a.getAttribute('href')) : [],
        count: cards.length,
        statuses: cards.map(c => c.dataset.status),
        first: first ? {
          ch: first.dataset.chapter,
          statusText: (first.querySelector('.weak-status') || {}).textContent.trim(),
          metrics: Array.from(first.querySelectorAll('.wm-val')).map(e => e.textContent),
          practice: (first.querySelector('.weak-practice') || {}).getAttribute ? first.querySelector('.weak-practice').getAttribute('href') : '',
          learn: first.querySelector('.weak-learn') ? first.querySelector('.weak-learn').getAttribute('href') : '',
          wrong: !!first.querySelector('.weak-wrong'),
          caseOpen: first.querySelector('.weak-case') ? first.querySelector('.weak-case').open : false,
          caseTitle: first.querySelector('.weak-case-title') ? first.querySelector('.weak-case-title').textContent : '',
          scene: first.querySelector('.case-scene') ? first.querySelector('.case-scene').textContent.trim() : '',
          cases
        } : null
      };
    })()`);
    check(weakEmpty.tabs.length === 5 && weakEmpty.tabs[0].on && weakEmpty.tabs.every(t => t.href === "#/weak?subject=" + t.sub), "薄弱分析提供五科切换标签", JSON.stringify(weakEmpty.tabs.map(t => t.sub)));
    check(/还没有可分析的作答记录/.test(weakEmpty.emptyTitle) && /练习|固定卷/.test(weakEmpty.emptyText) && weakEmpty.emptyLinks.indexOf("#/practice?subject=general") !== -1 && weakEmpty.emptyLinks.indexOf("#/exam/intro?subject=general&paper=1") !== -1, "无记录时显示空态说明与练习 / 固定卷入口", weakEmpty.emptyTitle + " | " + weakEmpty.emptyLinks.join(","));
    check(weakEmpty.count === 8 && weakEmpty.statuses.every(x => x === "empty"), "空态下 8 章均为「尚无记录」", JSON.stringify(weakEmpty.statuses));
    check(weakEmpty.first.ch === "g1" && weakEmpty.first.statusText === "尚无记录" && weakEmpty.first.metrics[0] === "0 次" && weakEmpty.first.metrics[1] === "—" && /^0 \/ \d+$/.test(weakEmpty.first.metrics[2]) && weakEmpty.first.metrics[3] === "0 题" && weakEmpty.first.wrong === false, "空态章节如实显示 0 次 / — / 0 覆盖 / 0 错题", JSON.stringify(weakEmpty.first.metrics));
    check(weakEmpty.first.practice === "#/practice/run?subject=general&chapters=g1&count=10&order=smart" && weakEmpty.first.learn === "#/learn/general/g1", "每章提供针对练习与回读讲义入口", weakEmpty.first.practice + " | " + weakEmpty.first.learn);
    check(weakEmpty.first.caseOpen && weakEmpty.first.caseTitle.length >= 4 && weakEmpty.first.scene.length >= 20 && weakEmpty.first.cases.map(c => c.label).join(",") === "事实,证据,判断,追查" && weakEmpty.first.cases.every(c => c.n >= 2 && c.n <= 4 && c.minLen >= 8), "每章默认展开模拟审核案例：标题、场景、事实 / 证据 / 判断 / 追查", JSON.stringify({ title: weakEmpty.first.caseTitle, scene: weakEmpty.first.scene.length, cases: weakEmpty.first.cases }));
    await shot(w, "desktop-weak-empty");

    // 针对练习链接跳转：本科本章 10 题
    await evaluate(w, "document.querySelector('.weak-chapter[data-chapter=\"g1\"] .weak-practice').click()");
    await waitFor(w, "location.hash.indexOf('#/practice/run') === 0 && !!document.querySelector('.q-card')", "薄弱章节针对练习");
    await sleep(220);
    const weakRun = await evaluate(w, "({ hash: location.hash, sub: document.querySelector('.run-sub').innerText.replace(/\\s+/g, ' '), title: (document.querySelector('.run-title') || {}).textContent || '' })");
    check(/subject=general/.test(weakRun.hash) && /chapters=g1/.test(weakRun.hash) && /count=10/.test(weakRun.hash) && /共 10 题/.test(weakRun.sub), "针对练习按科目 + 章节 + 10 题真实抽题", weakRun.hash + " | " + weakRun.sub);

    // 隔离上一步固定卷 3 交白卷产生的 exam 类错题，让薄弱分析测试只面对下面的练习记录
    const isolated = await evaluate(w, `(() => {
      const svc = CCAA.services;
      const w = svc.getWrong();
      let removed = 0;
      Object.keys(w).forEach(id => { if (String(w[id].reason || '').indexOf('exam') === 0) { svc.removeWrong(id); removed += 1; } });
      return { removed, left: Object.keys(svc.getWrong()).length };
    })()`);
    check(isolated.removed > 0 && isolated.left === 0, "薄弱分析测试前隔离固定卷 3 交白卷产生的错题", JSON.stringify(isolated));

    // 制造真实记录：qms 第一章 8 次作答（4 对 4 错，50% → 薄弱）
    const sim = await evaluate(w, `(() => {
      const svc = CCAA.services;
      const qs = CCAA.BANK.qms.questions.filter(q => q.chapter === 'q1' && ['single', 'multi', 'judge'].indexOf(q.type) !== -1);
      for (let i = 0; i < 4; i++) svc.recordPracticeResult(qs[i], false, 1000 + i);
      for (let i = 4; i < 8; i++) svc.recordPracticeResult(qs[i], true, 1000 + i);
      const a = svc.chapterAnalysis('qms');
      const r = a.chapters.filter(c => c.id === 'q1')[0];
      return { obj: qs.length, attempts: r.attempts, acc: r.accuracy, status: r.status, wrong: r.wrong, ids: r.wrongIds.length };
    })()`);
    check(sim.attempts === 8 && sim.acc === 50 && sim.status === "weak" && sim.wrong === 4 && sim.ids === 4, "真实作答 8 次（4 对 4 错）后 q1 判为薄弱", JSON.stringify(sim));

    await nav(w, "#/weak?subject=qms", "!!document.querySelector('.weak-summary') && document.querySelectorAll('.weak-chapter').length === 7", "薄弱分析 qms 有记录");
    const weakQ = await evaluate(w, `(() => {
      const sum = document.querySelector('.weak-summary');
      const cards = Array.from(document.querySelectorAll('.weak-chapter'));
      const q1 = cards.filter(c => c.dataset.chapter === 'q1')[0];
      const others = cards.filter(c => c.dataset.chapter !== 'q1');
      const tabQ = Array.from(document.querySelectorAll('.weak-tab')).filter(a => a.dataset.subject === 'qms')[0];
      const allBtn = sum.querySelector('.weak-practice-all');
      const drillBtn = sum.querySelector('a[href*="mode=drill"]');
      return {
        stats: Array.from(sum.querySelectorAll('.weak-stats .wm-val')).map(e => e.textContent),
        dist: sum.querySelector('.weak-dist').textContent.replace(/\\s+/g, ' '),
        flag: !!sum.querySelector('.weak-flag'),
        allBtn: allBtn ? { text: allBtn.textContent.replace(/\\s+/g, ' ').trim(), href: allBtn.getAttribute('href') } : null,
        drillBtn: drillBtn ? { text: drillBtn.textContent.replace(/\\s+/g, ' ').trim(), href: drillBtn.getAttribute('href') } : null,
        tabQ: { on: tabQ.classList.contains('is-on'), text: tabQ.textContent.replace(/\\s+/g, ' ').trim() },
        q1: {
          status: q1.dataset.status,
          statusText: (q1.querySelector('.weak-status') || {}).textContent.trim(),
          metrics: Array.from(q1.querySelectorAll('.wm-val')).map(e => e.textContent),
          note: (q1.querySelector('.weak-note') || {}).textContent || '',
          practice: q1.querySelector('.weak-practice').getAttribute('href'),
          wrong: q1.querySelector('.weak-wrong') ? { text: q1.querySelector('.weak-wrong').textContent.replace(/\\s+/g, ' ').trim(), href: q1.querySelector('.weak-wrong').getAttribute('href') } : null,
          learn: q1.querySelector('.weak-learn').getAttribute('href'),
          barClass: (q1.querySelector('.progress') || {}).className || ''
        },
        otherStatuses: others.map(c => c.dataset.status)
      };
    })()`);
    check(weakQ.tabQ.on && weakQ.tabQ.text.indexOf("薄弱 1") !== -1, "科目标签显示已练与薄弱章节数", weakQ.tabQ.text);
    check(weakQ.stats[0] === "8 次" && weakQ.stats[1] === "50%" && /^8 \/ \d+$/.test(weakQ.stats[2]) && weakQ.stats[3] === "4 题", "总览汇总样本量、正确率、覆盖与错题", JSON.stringify(weakQ.stats));
    check(/薄弱 1 章/.test(weakQ.dist) && /尚无记录 6 章/.test(weakQ.dist) && weakQ.flag === false, "状态分布：薄弱 1 章、尚无记录 6 章；样本足够不提示不足", weakQ.dist);
    check(weakQ.q1.status === "weak" && weakQ.q1.statusText === "薄弱" && weakQ.q1.metrics[0] === "8 次" && weakQ.q1.metrics[1] === "50%" && /^8 \/ \d+$/.test(weakQ.q1.metrics[2]) && weakQ.q1.metrics[3] === "4 题" && /低于 60%/.test(weakQ.q1.note) && /progress-red/.test(weakQ.q1.barClass), "薄弱章节卡：状态、样本量、正确率、覆盖、错题与说明齐全", JSON.stringify(weakQ.q1));
    check(weakQ.q1.practice.indexOf("chapters=q1") !== -1 && weakQ.q1.learn === "#/learn/qms/q1" && !!weakQ.q1.wrong && weakQ.q1.wrong.text === "重练本章错题 · 4 题" && /mode=ids&ids=/.test(weakQ.q1.wrong.href) && decodeURIComponent(weakQ.q1.wrong.href.split("ids=")[1] || "").split(",").length === 4, "薄弱章节提供针对练习、错题重练与回读讲义", JSON.stringify(weakQ.q1.wrong));
    check(weakQ.otherStatuses.length === 6 && weakQ.otherStatuses.every(x => x === "empty"), "其余 6 章仍为尚无记录", JSON.stringify(weakQ.otherStatuses));
    check(!!weakQ.allBtn && /薄弱章节连练 · 1 章 15 题/.test(weakQ.allBtn.text) && /chapters=q1/.test(weakQ.allBtn.href) && /count=15/.test(weakQ.allBtn.href), "总览提供薄弱章节连练入口", JSON.stringify(weakQ.allBtn));
    check(!!weakQ.drillBtn && /错题复刷 · 4 题/.test(weakQ.drillBtn.text) && /mode=drill/.test(weakQ.drillBtn.href), "总览提供本科错题复刷入口", JSON.stringify(weakQ.drillBtn));
    await shot(w, "desktop-weak-state");

    // 错题重练链接：只练本章 4 道错题
    await evaluate(w, "document.querySelector('.weak-chapter[data-chapter=\"q1\"] .weak-wrong').click()");
    await waitFor(w, "location.hash.indexOf('#/practice/run') === 0 && /mode=ids/.test(location.hash) && !!document.querySelector('.q-card')", "薄弱章节错题重练");
    await sleep(220);
    const weakWrong = await evaluate(w, "({ hash: location.hash, sub: document.querySelector('.run-sub').innerText.replace(/\\s+/g, ' '), title: (document.querySelector('.run-title') || {}).textContent || '' })");
    check(/mode=ids/.test(weakWrong.hash) && /共 4 题/.test(weakWrong.sub) && /单题重练/.test(weakWrong.title) && decodeURIComponent(weakWrong.hash.split("ids=")[1] || "").split(",").length === 4, "错题重练链接只带本章 4 道错题", weakWrong.hash + " | " + weakWrong.sub);

    // 回读讲义链接
    await nav(w, "#/weak?subject=qms", "document.querySelectorAll('.weak-chapter').length === 7", "返回 qms 薄弱分析");
    await evaluate(w, "document.querySelector('.weak-chapter[data-chapter=\"q1\"] .weak-learn').click()");
    await waitFor(w, "location.hash === '#/learn/qms/q1' && document.querySelectorAll('.learn-article section').length >= 4", "薄弱分析回读讲义");
    check(true, "「回读讲义」跳到对应章节讲义页");

    // 单章聚焦
    await nav(w, "#/weak?subject=qms&chapter=q1", "document.querySelectorAll('.weak-chapter').length === 1", "薄弱分析单章聚焦");
    const focusInfo = await evaluate(w, "({ ch: document.querySelector('.weak-chapter').dataset.chapter, focus: document.querySelector('.weak-chapter').classList.contains('is-focus'), back: document.querySelector('.weak-focus-back') ? document.querySelector('.weak-focus-back').getAttribute('href') : '', head: (document.querySelector('.weak-list-head .section-title') || {}).textContent || '' })");
    check(focusInfo.ch === "q1" && focusInfo.focus && focusInfo.back === "#/weak?subject=qms" && /本章/.test(focusInfo.head), "按章节定位时只显示该章并高亮，可返回全科", JSON.stringify(focusInfo));
    await nav(w, "#/weak?subject=qms&chapter=zzz", "document.querySelectorAll('.weak-chapter').length === 7", "无效章节参数回退全科");

    // 样本不足状态：isms 第一章 3 次全错 → low + 顶部提示
    await evaluate(w, `(() => { const svc = CCAA.services; const qs = CCAA.BANK.isms.questions.filter(q => q.chapter === 's1' && q.type === 'single'); for (let i = 0; i < 3; i++) svc.recordPracticeResult(qs[i], false, 2000 + i); })()`);
    await nav(w, "#/weak?subject=isms", "!!document.querySelector('.weak-summary')", "薄弱分析样本不足");
    const weakLow = await evaluate(w, `(() => {
      const sum = document.querySelector('.weak-summary');
      const s1 = document.querySelector('.weak-chapter[data-chapter="s1"]');
      return {
        stats: Array.from(sum.querySelectorAll('.weak-stats .wm-val')).map(e => e.textContent),
        flag: sum.querySelector('.weak-flag') ? sum.querySelector('.weak-flag').textContent : '',
        status: s1.dataset.status,
        statusText: (s1.querySelector('.weak-status') || {}).textContent.trim(),
        metrics: Array.from(s1.querySelectorAll('.wm-val')).map(e => e.textContent),
        note: (s1.querySelector('.weak-note') || {}).textContent || '',
        allBtn: !!sum.querySelector('.weak-practice-all')
      };
    })()`);
    check(weakLow.status === "low" && weakLow.statusText === "样本不足" && weakLow.metrics[0] === "3 次" && weakLow.metrics[1] === "0%" && /样本未满 8 次/.test(weakLow.note) && weakLow.allBtn === false, "样本 3 次全错标为「样本不足」而非薄弱，不提供薄弱连练", JSON.stringify(weakLow));
    check(/样本不足 8 次/.test(weakLow.flag) && weakLow.stats[0] === "3 次", "总览提示本科样本不足 8 次、暂不判定", weakLow.flag + " | " + weakLow.stats[0]);
    await shot(w, "desktop-weak-low");

    // 脆弱/空态页无异常与失败请求
    check(w.errors.length === 0, "固定卷 / 薄弱分析 / 旧记录全程无未捕获异常或控制台错误", w.errors.slice(0, 4).join(" ; "));
    check(w.badResponses.length === 0, "固定卷 / 薄弱分析 / 旧记录全程无失败请求", w.badResponses.slice(0, 4).join(" ; "));
    check(await evaluate(w, "typeof CCAA.views.weak === 'function' && typeof CCAA.services.chapterAnalysis === 'function' && typeof CCAA.services.papersOf === 'function'"), "薄弱分析与固定卷视图 / 服务已挂到全局命名空间");
    await closePage(w);

    /* ═══════════ F. 历年考情分析 #/trends ═══════════ */
    group("F. 历年考情分析 #/trends：筛选统计 / 来源与跳转 / 原创变式（1280×900）");
    const t = await newPage();
    await load(t, base + "/");

    // 首页快捷入口 + 页脚入口
    const tHome = await evaluate(t, `(() => {
      const a = document.querySelector('.quick-link[href="#/trends"]');
      const f = document.querySelector('.site-footer a[href="#/trends"]');
      return { quick: !!a, text: a ? a.textContent.replace(/\\s+/g, ' ').trim() : '', foot: f ? f.textContent.trim() : '' };
    })()`);
    check(tHome.quick && tHome.text.indexOf("历年考情") !== -1 && tHome.foot === "历年考情", "首页快捷区与页脚均有「历年考情」入口", JSON.stringify(tHome));

    // 专项练习页入口
    await nav(t, "#/practice?subject=qms", "!!document.querySelector('#trends-card')", "练习页历年考情入口");
    const tPractice = await evaluate(t, `(() => {
      const c = document.querySelector('#trends-card');
      const a = c ? c.querySelector('#quick-trends') : null;
      return { title: c ? (c.querySelector('.quick-title') || {}).textContent : '', href: a ? a.getAttribute('href') : '', text: a ? a.textContent.trim() : '' };
    })()`);
    check(tPractice.title === "历年考情分析" && tPractice.href === "#/trends" && /查看考情分析/.test(tPractice.text), "专项练习页提供「历年考情分析」入口", JSON.stringify(tPractice));
    await shot(t, "desktop-practice-trends-card");

    // 从练习页点击进入 → 默认通用基础 / 全部年份
    await evaluate(t, "document.querySelector('#quick-trends').click()");
    await waitFor(t, "location.hash === '#/trends' && !!document.querySelector('.trends-page') && document.querySelectorAll('.trend-theme').length === 5", "练习页跳转历年考情");
    await sleep(220);
    const tDef = await evaluate(t, `(() => {
      const q = sel => document.querySelector(sel);
      const summary = q('.trend-summary');
      const themes = Array.from(document.querySelectorAll('.trend-theme'));
      const first = themes[0];
      const srcs = first ? Array.from(first.querySelectorAll('.trend-src')).map(a => ({ href: a.href, target: a.target, rel: a.rel, title: a.title, text: a.textContent.replace(/\\s+/g, ' ').trim(), page: a.dataset.page, seq: a.dataset.seq })) : [];
      const pages = Array.from(document.querySelectorAll('.trend-page')).map(p => ({ id: p.dataset.page, date: p.dataset.date, n: p.querySelectorAll('.trend-seq-item').length, seqs: Array.from(p.querySelectorAll('.trend-seq-item')).map(li => ({ seq: li.dataset.seq, theme: li.dataset.theme, flag: !!li.querySelector('.trend-seq-flag') })) }));
      const variants = Array.from(document.querySelectorAll('.trend-variant')).map(v => ({ id: v.dataset.variant, theme: v.dataset.theme, opts: v.querySelectorAll('.trend-opt').length, submitDisabled: v.querySelector('.trend-vsubmit') ? v.querySelector('.trend-vsubmit').disabled : null, state: v.dataset.state }));
      return {
        hash: location.hash,
        docTitle: document.title,
        subject: summary ? summary.dataset.subject : '',
        year: summary ? summary.dataset.year : '',
        subtitle: summary ? (summary.querySelector('.trend-summary-title .section-title') || {}).textContent : '',
        stats: summary ? Array.from(summary.querySelectorAll('.trend-stats .wm-val')).map(e => e.textContent) : [],
        themeN: themes.length,
        themeData: themes.map(a => ({ theme: a.dataset.theme, count: a.dataset.count, pages: a.dataset.pages, name: (a.querySelector('.trend-theme-name') || {}).textContent || '', meta: (a.querySelector('.trend-theme-meta') || {}).textContent || '', learn: a.querySelector('.trend-learn') ? a.querySelector('.trend-learn').getAttribute('href') : '', practice: a.querySelector('.trend-practice') ? a.querySelector('.trend-practice').getAttribute('href') : '', practiceText: a.querySelector('.trend-practice') ? a.querySelector('.trend-practice').textContent.replace(/\\s+/g, ' ').trim() : '' })),
        srcs,
        pages,
        variants,
        spec: (() => {
          const box = document.querySelector('#trend-exam-spec');
          if (!box) return null;
          const link = box.querySelector('.trend-spec-link');
          return {
            subject: box.dataset.subject,
            title: (box.querySelector('.section-title') || {}).textContent || '',
            rows: Array.from(box.querySelectorAll('.trend-spec-table tbody tr')).map(tr => Array.from(tr.children).map(c => c.textContent.replace(/\\s+/g, ' ').trim()).join('/')),
            foot: Array.from(box.querySelectorAll('.trend-spec-table tfoot tr > *')).map(c => c.textContent.replace(/\\s+/g, ' ').trim()).join('/'),
            tip: (box.querySelector('.trend-spec-tip') || {}).textContent || '',
            link: link ? { href: link.getAttribute('href'), target: link.getAttribute('target'), rel: link.getAttribute('rel'), text: link.textContent.replace(/\\s+/g, ' ').trim() } : null
          };
        })(),
        outline: {
          chips: Array.from(document.querySelectorAll('.trend-outline-chips .trend-outline-chip')).map(e => e.textContent.replace(/\\s+/g, ' ').trim()),
          notes: Array.from(document.querySelectorAll('.trend-outline .trend-notes:not(.is-common) li')).map(li => li.textContent),
          common: document.querySelectorAll('.trend-outline .trend-notes.is-common li').length,
          src: (document.querySelector('.trend-outline-src') || {}).textContent || '',
          link: (() => { const a = document.querySelector('.trend-outline .trend-outline-link'); return a ? { href: a.getAttribute('href'), target: a.getAttribute('target'), rel: a.getAttribute('rel'), text: a.textContent.replace(/\\s+/g, ' ').trim() } : null; })()
        },
        mainText: document.querySelector('#main').innerText,
        notices: Array.from(document.querySelectorAll('.trend-notice-list li')).map(li => li.textContent),
        legend: Array.from(document.querySelectorAll('.trend-legend-item')).map(e => e.textContent.replace(/\\s+/g, ' ').trim()),
        catalog: { items: document.querySelectorAll('.trend-cat-item').length, analyzed: document.querySelectorAll('.trend-cat-item[data-analyzed="true"]').length, un: document.querySelectorAll('.trend-cat-item[data-analyzed="false"]').length, sum: (document.querySelector('#trend-catalog .trend-details-summary') || {}).textContent || '' },
        yearChips: Array.from(document.querySelectorAll('.trend-year')).map(e => e.dataset.year),
        tabs: Array.from(document.querySelectorAll('.trend-tab')).map(e => e.dataset.subject)
      };
    })()`);
    check(tDef.hash === "#/trends" && tDef.docTitle.indexOf("通用基础 · 历年考情分析") !== -1, "从练习页进入 #/trends 默认通用基础，标题为「通用基础 · 历年考情分析」", tDef.docTitle);
    check(tDef.subject === "general" && tDef.year === "all" && tDef.subtitle === "通用基础 · 全部年份" && tDef.stats.join("|") === "30 题|3 / 8 页|23 个|5 个", "默认统计：30 条样本 / 覆盖 3 / 8 页 / 23 个主题 / 5 个重复主题", JSON.stringify({ stats: tDef.stats, sub: tDef.subtitle }));
    check(tDef.tabs.join(",") === "general,itsms,qms,mgmt,isms" && tDef.yearChips.join(",") === "all,2024,2023", "科目筛选 5 项、年份筛选只列出该科已分析页出现的年份", JSON.stringify({ tabs: tDef.tabs, years: tDef.yearChips }));
    const fTheme = tDef.themeData[0] || {};
    check(tDef.themeN === 5 && fTheme.theme === "gen-fa-detect" && fTheme.name === "功能法·确定（评价技术）" && fTheme.count === "3" && fTheme.pages === "3" && /讲义 g4/.test(fTheme.meta), "重复主题按次数排序：功能法·确定（评价技术）出现 3 次、覆盖 3 页并标注讲义章节", JSON.stringify(fTheme));
    check(tDef.themeData.map(x => x.theme).join(",") === "gen-fa-detect,gen-toolbox,gen-fa-four,gen-qual,gen-law-metro", "通用基础 5 个重复主题与出现次数一致", tDef.themeData.map(x => x.theme + ":" + x.count + "/" + x.pages).join(" | "));
    check(tDef.srcs.length === 3 && tDef.srcs.map(x => x.href).join("|") === "https://www.ccaaiso.cn/exam/2755.html|https://www.ccaaiso.cn/exam/1950.html|https://www.ccaaiso.cn/exam/1491.html" && tDef.srcs.map(x => x.text).join("|") === "2024 年 08 月 · 第 1 题|2023 年 10 月 · 第 7 题|2023 年 05 月 · 第 1 题" && tDef.srcs.map(x => x.page + "#" + x.seq).join(",") === "2755#1,1950#7,1491#1" && tDef.srcs.every(x => x.target === "_blank" && x.rel === "noopener noreferrer" && x.title.indexOf("资料编号 " + x.page) !== -1) && tDef.srcs.every(x => x.text.indexOf("页") === -1 && x.text.indexOf(".txt") === -1 && x.text.indexOf("work/") === -1), "重复考点来源显示为「YYYY 年 MM 月 · 第 N 题」，title 附资料编号，外链新窗口打开且不出现「页 · 第」", JSON.stringify(tDef.srcs.map(x => x.text + " / " + x.title)));
    check(fTheme.learn === "#/learn/general/g4" && /^#\/practice\/run\?/.test(fTheme.practice) && /mode=ids/.test(fTheme.practice) && decodeURIComponent(fTheme.practice.split("ids=")[1] || "").split(",").join(",") === "GEN-S-088,GEN-S-032" && fTheme.practiceText === "相关章节原创练习 · 2 题", "重复考点链接对应讲义章节与相关章节原创练习（按钮标作「相关章节原创练习 · 2 题」，mode=ids）", fTheme.learn + " | " + fTheme.practice + " | " + fTheme.practiceText);
    check(tDef.pages.length === 3 && tDef.pages.map(p => p.id + "@" + p.date).join(",") === "2755@2024-08,1950@2023-10,1491@2023-05" && tDef.pages.every(p => p.n === 10) && tDef.pages[0].seqs.map(x => x.seq).join(",") === "1,2,3,4,5,6,7,8,9,10", "来源页列表：3 页按新到旧排列，每页 10 条预览题序（1–10）", JSON.stringify(tDef.pages.map(p => p.id + ":" + p.n)));
    check(tDef.pages[0].seqs.filter(x => x.flag).map(x => x.seq).join(",") === "1,2,7,9,10" && tDef.pages[0].seqs[0].theme === "gen-fa-detect", "来源页题序标注主题，重复主题在题序里带「重复」标记", JSON.stringify(tDef.pages[0].seqs.map(x => x.seq + ":" + x.flag)));
    const oHead = tDef.outline.chips.join("|");
    const oLink = tDef.outline.link || {};
    check(tDef.outline.chips.length === 4 && /CCAA-TR-101-02:2025/.test(oHead) && /第 2 版/.test(oHead) && /2025-03-04/.test(oHead) && /2025-06-01/.test(oHead) && oLink.href === "https://www.ccaa.org.cn/#/ksdg" && oLink.target === "_blank" && oLink.rel === "noopener noreferrer" && /中国认证认可协会/.test(oLink.text) && /考试大纲/.test(oLink.text) && /大纲原文/.test(tDef.outline.src) && !/work\/|\.txt|sy1/.test(tDef.outline.src), "大纲提醒卡展示编号、版次、发布日期与实施日期，大纲原文外链指向中国认证认可协会考试大纲页（新窗口 noopener noreferrer）", oHead + " | " + JSON.stringify(oLink));
    check(!/work\/|\.txt|sy[1-5]\.txt|页 · 第|精选原创题/.test(tDef.mainText) && /2024 年 08 月 · 第 1 题/.test(tDef.mainText) && /相关章节原创练习/.test(tDef.mainText), "考情页公开文本不含 work/sy*.txt 本地路径、「页 · 第 N 题」或「精选原创题」写法，来源显示年月 + 题序、练习标作相关章节原创练习", tDef.mainText.replace(/\s+/g, ' ').slice(0, 260));
    check(tDef.outline.notes.length === 4 && tDef.outline.notes.join(" ").indexOf("2025-06-01") !== -1 && tDef.outline.common === 3, "给出本科旧题注意事项与五科共通考试规则", JSON.stringify({ notes: tDef.outline.notes.length, common: tDef.outline.common }));
    check(tDef.legend.length === 3 && /第三方来源/.test(tDef.legend[0]) && /本站原创/.test(tDef.legend[1]) && /不做预测/.test(tDef.legend[2]), "页面用图例区分第三方来源、本站原创与不做预测", JSON.stringify(tDef.legend));
    const nText = tDef.notices.join(" ");
    check(tDef.notices.length === 6 && /未核实/.test(nText) && /预览/.test(nText) && /不等于官方考频/.test(nText) && /不做押题/.test(nText) && /不参与统计/.test(nText) && /不是第三方原题/.test(nText), "声明覆盖：第三方未核实、预览偏差、不等于官方频率或预测、不押题、未分析不参与统计", "共 " + tDef.notices.length + " 条");
    check(tDef.catalog.items === 65 && tDef.catalog.analyzed === 16 && tDef.catalog.un === 49 && /65 条/.test(tDef.catalog.sum) && /已分析 16 条/.test(tDef.catalog.sum) && /未分析 49 条/.test(tDef.catalog.sum), "资料目录 65 条：已分析 16 条参与统计、未分析 49 条不参与统计", JSON.stringify(tDef.catalog));
    check(tDef.variants.length === 2 && tDef.variants.map(v => v.id).join(",") === "tv-gen-1,tv-gen-2" && tDef.variants.every(v => v.opts === 4 && v.submitDisabled === true && v.state === "open"), "每科 2 道原创变式随堂卡，初始未作答、提交按钮禁用", JSON.stringify(tDef.variants));
    const gSpec = tDef.spec || {};
    check(gSpec.subject === "general" && gSpec.title === "现行考试题型与分值" && gSpec.rows.join("|") === "单项选择题/30 题/1 分/30 分|多项选择题/20 题/2 分/40 分|判断题/10 题/1 分/10 分|问答题/2 题/10 分/20 分" && gSpec.foot === "合计/62 题/—/100 分" && /40 分/.test(gSpec.tip) && gSpec.link && gSpec.link.href === "https://www.ccaa.org.cn/sa-admin-api/upload/public/cms/20250304/cb117603df9f7506c14d038ba1e4e37f.pdf" && gSpec.link.target === "_blank" && gSpec.link.rel === "noopener noreferrer" && /CCAA-TR-101-02:2025/.test(gSpec.link.text), "通用基础展示官方大纲题型与分值（单选 30×1、多选 20×2=40、判断 10×1、问答 2×10，合计 100 分），附本科官方大纲 PDF 外链", JSON.stringify(gSpec));
    await shot(t, "desktop-trends-general");

    // 科目筛选：IT 服务
    await evaluate(t, "document.querySelector('.trend-tab[data-subject=\"itsms\"]').click()");
    await waitFor(t, "location.hash === '#/trends?subject=itsms' && !!document.querySelector('.trend-summary') && document.querySelector('.trend-summary').dataset.subject === 'itsms'", "切换到 IT 服务");
    await sleep(180);
    const tIts = await evaluate(t, "({ hash: location.hash, title: document.title, stats: Array.from(document.querySelectorAll('.trend-stats .wm-val')).map(e => e.textContent), themes: document.querySelectorAll('.trend-theme').length, pages: Array.from(document.querySelectorAll('.trend-page')).map(p => p.dataset.page).join(','), years: Array.from(document.querySelectorAll('.trend-year')).map(e => e.dataset.year).join(','), on: Array.from(document.querySelectorAll('.trend-tab.is-on')).map(e => e.dataset.subject).join(',') })");
    check(tIts.stats.join("|") === "40 题|4 / 12 页|32 个|7 个" && tIts.themes === 7 && tIts.pages === "3770,2761,2358,2554" && tIts.years === "all,2025,2024,2023" && tIts.on === "itsms" && tIts.title.indexOf("IT 服务 · 历年考情分析") !== -1, "切换 IT 服务：40 条样本 / 4 / 12 页 / 32 个主题 / 7 个重复主题", JSON.stringify(tIts));
    const itsSpec = await evaluate(t, "({ subject: document.querySelector('#trend-exam-spec').dataset.subject, rows: Array.from(document.querySelectorAll('#trend-exam-spec .trend-spec-table tbody tr')).map(tr => Array.from(tr.children).map(c => c.textContent.replace(/\\s+/g, ' ').trim()).join('/')), foot: Array.from(document.querySelectorAll('#trend-exam-spec .trend-spec-table tfoot tr > *')).map(c => c.textContent.trim()).join('/'), pdf: document.querySelector('#trend-exam-spec .trend-spec-link').getAttribute('href') })");
    check(itsSpec.subject === "itsms" && itsSpec.rows.length === 5 && itsSpec.rows.indexOf("案例题/4 题/5 分/20 分") !== -1 && itsSpec.foot === "合计/56 题/—/100 分" && /1eabe7bc283a534018f691000496e5bc\.pdf$/.test(itsSpec.pdf), "切换 IT 服务时题型分值同步更新（单选 30、多选 10、判断 10、问答 2、案例 4，合计 100 分）", JSON.stringify(itsSpec));

    // 年份筛选：IT 服务 2025（仅 3770 一页，无重复主题）
    await evaluate(t, "document.querySelector('.trend-year[data-year=\"2025\"]').click()");
    await waitFor(t, "location.hash === '#/trends?subject=itsms&year=2025' && document.querySelector('.trend-summary').dataset.year === '2025' && !!document.querySelector('.trend-none')", "IT 服务 2025 年");
    await sleep(160);
    const tIts25 = await evaluate(t, "({ hash: location.hash, stats: Array.from(document.querySelectorAll('.trend-stats .wm-val')).map(e => e.textContent), themes: document.querySelectorAll('.trend-theme').length, noneText: (document.querySelector('.trend-none') || {}).innerText ? document.querySelector('.trend-none').innerText.replace(/\\s+/g, ' ').trim() : '', pages: Array.from(document.querySelectorAll('.trend-page')).map(p => p.dataset.page).join(','), seqs: document.querySelectorAll('.trend-page .trend-seq-item').length })");
    check(tIts25.stats.join("|") === "10 题|1 / 12 页|10 个|0 个" && tIts25.themes === 0 && /没有重复主题/.test(tIts25.noneText) && tIts25.pages === "3770" && tIts25.seqs === 10, "IT 服务 2025 年：10 条样本 / 1 / 12 页 / 0 个重复主题，显示空态并保留来源题序", JSON.stringify(tIts25));
    await shot(t, "desktop-trends-itsms-2025");

    // 回全部年份 → 切质量基础
    await evaluate(t, "document.querySelector('.trend-year[data-year=\"all\"]').click()");
    await waitFor(t, "document.querySelector('.trend-summary').dataset.year === 'all' && document.querySelectorAll('.trend-theme').length === 7", "IT 服务回到全部年份");
    await evaluate(t, "document.querySelector('.trend-tab[data-subject=\"qms\"]').click()");
    await waitFor(t, "document.querySelector('.trend-summary').dataset.subject === 'qms' && document.querySelector('.trend-summary').dataset.year === 'all' && document.querySelectorAll('.trend-theme').length === 6", "切换到质量基础");
    await sleep(160);
    const tQms = await evaluate(t, "({ hash: location.hash, title: document.title, stats: Array.from(document.querySelectorAll('.trend-stats .wm-val')).map(e => e.textContent), themes: document.querySelectorAll('.trend-theme').length, years: Array.from(document.querySelectorAll('.trend-year')).map(e => e.dataset.year).join(',') })");
    check(tQms.stats.join("|") === "30 题|3 / 20 页|24 个|6 个" && tQms.themes === 6 && tQms.years === "all,2024,2023" && tQms.hash === "#/trends?subject=qms" && tQms.title.indexOf("质量基础 · 历年考情分析") !== -1, "切换质量基础（换科目后年份重置为全部）：30 条样本 / 3 / 20 页 / 24 个主题 / 6 个重复主题", JSON.stringify(tQms));

    // 质量基础 2024（仅 2274 一页，无重复主题）
    await evaluate(t, "document.querySelector('.trend-year[data-year=\"2024\"]').click()");
    await waitFor(t, "location.hash === '#/trends?subject=qms&year=2024' && document.querySelector('.trend-summary').dataset.year === '2024' && !!document.querySelector('.trend-none')", "质量基础 2024 年");
    await sleep(160);
    const tQms24 = await evaluate(t, "({ stats: Array.from(document.querySelectorAll('.trend-stats .wm-val')).map(e => e.textContent), themes: document.querySelectorAll('.trend-theme').length, none: !!document.querySelector('.trend-none'), pages: Array.from(document.querySelectorAll('.trend-page')).map(p => p.dataset.page).join(','), seqs: document.querySelectorAll('.trend-page .trend-seq-item').length })");
    check(tQms24.stats.join("|") === "10 题|1 / 20 页|10 个|0 个" && tQms24.themes === 0 && tQms24.none && tQms24.pages === "2274" && tQms24.seqs === 10, "质量基础 2024 年：10 条样本 / 1 / 20 页 / 0 个重复主题", JSON.stringify(tQms24));

    // 质量基础 2023：20 条样本、2 页、17 个主题、3 个重复主题
    await evaluate(t, "document.querySelector('.trend-year[data-year=\"2023\"]').click()");
    await waitFor(t, "location.hash === '#/trends?subject=qms&year=2023' && document.querySelector('.trend-summary').dataset.year === '2023' && document.querySelectorAll('.trend-theme').length === 3", "质量基础 2023 年");
    await sleep(160);
    const tQms23 = await evaluate(t, `(() => {
      const first = document.querySelector('.trend-theme');
      return {
        stats: Array.from(document.querySelectorAll('.trend-stats .wm-val')).map(e => e.textContent),
        themes: Array.from(document.querySelectorAll('.trend-theme')).map(a => a.dataset.theme + ":" + a.dataset.count + "/" + a.dataset.pages).join(" | "),
        pages: Array.from(document.querySelectorAll('.trend-page')).map(p => p.dataset.page).join(','),
        firstName: first ? (first.querySelector('.trend-theme-name') || {}).textContent : '',
        firstSrcs: first ? Array.from(first.querySelectorAll('.trend-src')).map(a => a.textContent.replace(/\\s+/g, ' ').trim() + "->" + a.getAttribute("href")).join(" | ") : '',
        firstPractice: first && first.querySelector('.trend-practice') ? first.querySelector('.trend-practice').getAttribute('href') : '',
        firstPracticeText: first && first.querySelector('.trend-practice') ? first.querySelector('.trend-practice').textContent.replace(/\\s+/g, ' ').trim() : '',
        firstLearn: first && first.querySelector('.trend-learn') ? first.querySelector('.trend-learn').getAttribute('href') : ''
      };
    })()`);
    check(tQms23.stats.join("|") === "20 题|2 / 20 页|17 个|3 个" && tQms23.themes === "qms-process:2/2 | qms-19004:2/2 | qms-control-chart:2/2" && tQms23.pages === "1952,1617", "质量基础 2023 年：20 条样本 / 2 / 20 页 / 17 个主题 / 3 个跨页重复主题", JSON.stringify({ stats: tQms23.stats, themes: tQms23.themes }));
    check(tQms23.firstName === "过程方法" && tQms23.firstSrcs === "2023 年 10 月 · 第 1 题->https://www.ccaaiso.cn/exam/1952.html | 2023 年 05 月 · 第 6 题->https://www.ccaaiso.cn/exam/1617.html" && tQms23.firstLearn === "#/learn/qms/q2" && decodeURIComponent(tQms23.firstPractice.split("ids=")[1] || "").split(",").join(",") === "QMS-S-009,QMS-S-065" && tQms23.firstPracticeText === "相关章节原创练习 · 2 题", "重复主题「过程方法」列出两页来源（年月 + 预览题序），并链接讲义 q2 与相关章节原创练习 QMS-S-009 / QMS-S-065", tQms23.firstSrcs + " | " + tQms23.firstPracticeText);
    await shot(t, "desktop-trends-qms-2023");

    // 从重复主题跳到 mode=ids 原创题练习
    await evaluate(t, "document.querySelector('.trend-theme[data-theme=\"qms-process\"] .trend-practice').click()");
    await waitFor(t, "location.hash.indexOf('#/practice/run') === 0 && !!document.querySelector('.q-card')", "trends 跳转相关章节原创练习");
    await sleep(200);
    const tRun = await evaluate(t, "({ hash: location.hash, title: (document.querySelector('.run-title') || {}).textContent || '', sub: (document.querySelector('.run-sub') || {}).innerText.replace(/\\s+/g, ' '), qCards: document.querySelectorAll('.q-card').length })");
    check(/mode=ids/.test(tRun.hash) && /subject=qms/.test(tRun.hash) && decodeURIComponent(tRun.hash.split("ids=")[1] || "").split(",").join(",") === "QMS-S-009,QMS-S-065" && /单题重练/.test(tRun.title) && /共 2 题/.test(tRun.sub) && tRun.qCards === 1, "点击「相关章节原创练习」跳到本站 mode=ids 练习，只抽该主题相关章节 2 道原创题", tRun.hash + " | " + tRun.title + " | " + tRun.sub);

    // 返回后从重复主题跳到对应讲义
    await nav(t, "#/trends?subject=qms&year=2023", "document.querySelector('.trend-summary') && document.querySelector('.trend-summary').dataset.subject === 'qms' && document.querySelector('.trend-summary').dataset.year === '2023' && document.querySelectorAll('.trend-theme').length === 3", "返回 qms 2023 考情");
    await evaluate(t, "document.querySelector('.trend-theme[data-theme=\"qms-process\"] .trend-learn').click()");
    await waitFor(t, "location.hash === '#/learn/qms/q2' && document.querySelectorAll('.learn-article section').length >= 4", "trends 跳转对应讲义");
    check(true, "点击「回读对应讲义」跳到 #/learn/qms/q2");

    // 原创变式随堂卡：交互判分、解析与重做
    await nav(t, "#/trends?subject=general", "!!document.querySelector('.trend-summary') && document.querySelector('.trend-summary').dataset.subject === 'general' && document.querySelectorAll('.trend-variant').length === 2", "回到通用基础变式卡");
    const storeBefore = await evaluate(t, "JSON.stringify(localStorage)");
    await evaluate(t, "document.querySelector('#variant-tv-gen-1 .trend-opt[data-idx=\"1\"]').click()");
    await sleep(100);
    const v1Pick = await evaluate(t, "({ state: document.querySelector('#variant-tv-gen-1').dataset.state, picked: document.querySelector('#variant-tv-gen-1 .trend-opt[data-idx=\"1\"]').classList.contains('is-picked'), pressed: document.querySelector('#variant-tv-gen-1 .trend-opt[data-idx=\"1\"]').getAttribute('aria-pressed'), submitDisabled: document.querySelector('#variant-tv-gen-1 .trend-vsubmit').disabled, fb: !!document.querySelector('#variant-tv-gen-1 .trend-vresult') })");
    check(v1Pick.state === "open" && v1Pick.picked && v1Pick.pressed === "true" && !v1Pick.submitDisabled && !v1Pick.fb, "变式卡点选选项后高亮、提交按钮可用、提交前不显示解析", JSON.stringify(v1Pick));
    await evaluate(t, "document.querySelector('#variant-tv-gen-1 .trend-vsubmit').click()");
    await sleep(150);
    const v1Res = await evaluate(t, `(() => { const c = document.querySelector('#variant-tv-gen-1'); const fb = c.querySelector('.trend-vresult'); return { state: c.dataset.state, text: fb ? fb.innerText.replace(/\\s+/g, ' ').trim() : '', correctOpts: c.querySelectorAll('.trend-opt.is-correct').length, wrongOpts: c.querySelectorAll('.trend-opt.is-wrong').length, disabledAll: Array.from(c.querySelectorAll('.trend-opt')).every(b => b.disabled), redo: !!c.querySelector('.trend-vredo'), learn: c.querySelector('.trend-vlearn') ? c.querySelector('.trend-vlearn').getAttribute('href') : '' }; })()`);
    check(v1Res.state === "correct" && /回答正确/.test(v1Res.text) && /正确答案：B/.test(v1Res.text) && /解析：/.test(v1Res.text) && /不是第三方原题/.test(v1Res.text) && v1Res.correctOpts === 1 && v1Res.wrongOpts === 0 && v1Res.disabledAll && v1Res.redo && v1Res.learn === "#/learn/general/g4", "第 1 道原创变式（单选）提交后判对并显示答案、解析与原创声明", v1Res.text.slice(0, 120));

    // 第 2 题多选：先选 A、C 两项，再取消 C，只留 A → 少选判错，正确项高亮 3 个
    await evaluate(t, "document.querySelector('#variant-tv-gen-2 .trend-opt[data-idx=\"0\"]').click()");
    await sleep(90);
    await evaluate(t, "document.querySelector('#variant-tv-gen-2 .trend-opt[data-idx=\"2\"]').click()");
    await sleep(90);
    const v2Both = await evaluate(t, "({ s0: document.querySelector('#variant-tv-gen-2 .trend-opt[data-idx=\"0\"]').classList.contains('is-picked'), s2: document.querySelector('#variant-tv-gen-2 .trend-opt[data-idx=\"2\"]').classList.contains('is-picked'), pressed: Array.from(document.querySelectorAll('#variant-tv-gen-2 .trend-opt')).filter(b => b.getAttribute('aria-pressed') === 'true').length, disabled: document.querySelector('#variant-tv-gen-2 .trend-vsubmit').disabled })");
    check(v2Both.s0 && v2Both.s2 && v2Both.pressed === 2 && !v2Both.disabled, "多选题可同时选中多项，全部高亮且可提交", JSON.stringify(v2Both));
    await evaluate(t, "document.querySelector('#variant-tv-gen-2 .trend-opt[data-idx=\"2\"]').click()");
    await sleep(90);
    const v2Pick = await evaluate(t, "({ s0: document.querySelector('#variant-tv-gen-2 .trend-opt[data-idx=\"0\"]').classList.contains('is-picked'), s2: document.querySelector('#variant-tv-gen-2 .trend-opt[data-idx=\"2\"]').classList.contains('is-picked'), disabled: document.querySelector('#variant-tv-gen-2 .trend-vsubmit').disabled })");
    check(v2Pick.s0 && !v2Pick.s2 && !v2Pick.disabled, "多选题再次点击可取消选中，至少选中 1 项才可提交", JSON.stringify(v2Pick));
    await evaluate(t, "document.querySelector('#variant-tv-gen-2 .trend-vsubmit').click()");
    await sleep(150);
    const v2Res = await evaluate(t, `(() => { const c = document.querySelector('#variant-tv-gen-2'); const fb = c.querySelector('.trend-vresult'); return { state: c.dataset.state, text: fb ? fb.innerText.replace(/\\s+/g, ' ').trim() : '', correctOpts: c.querySelectorAll('.trend-opt.is-correct').length, wrongOpts: c.querySelectorAll('.trend-opt.is-wrong').length }; })()`);
    check(v2Res.state === "wrong" && /回答错误/.test(v2Res.text) && /正确答案：A、B、D/.test(v2Res.text) && /你的选择：A(?!、)/.test(v2Res.text) && /解析：/.test(v2Res.text) && v2Res.correctOpts === 3 && v2Res.wrongOpts === 0, "第 2 道原创变式（多选）少选判错：标出 3 个正确项并说明你的选择与解析", v2Res.text.slice(0, 130));
    await shot(t, "desktop-trends-variants");
    await evaluate(t, "document.querySelector('#variant-tv-gen-2 .trend-vredo').click()");
    await sleep(120);
    const v2Redo = await evaluate(t, "({ state: document.querySelector('#variant-tv-gen-2').dataset.state, fb: !!document.querySelector('#variant-tv-gen-2 .trend-vresult'), pressed: Array.from(document.querySelectorAll('#variant-tv-gen-2 .trend-opt')).filter(b => b.getAttribute('aria-pressed') === 'true').length, disabled: document.querySelector('#variant-tv-gen-2 .trend-vsubmit').disabled })");
    check(v2Redo.state === "open" && !v2Redo.fb && v2Redo.pressed === 0 && v2Redo.disabled, "点「重做本题」清空选择并恢复可作答状态", JSON.stringify(v2Redo));
    const storeAfter = await evaluate(t, "JSON.stringify(localStorage)");
    check(storeAfter === storeBefore, "随堂卡作答与重做只保存在本页内存，不写入 localStorage", storeAfter === storeBefore ? "ok" : ("before=" + storeBefore.length + " after=" + storeAfter.length));

    // 来源页外链与目录细节
    const tLinks = await evaluate(t, `(() => {
      const pageLink = document.querySelector('.trend-page .trend-page-link');
      const firstOpt = Array.from(document.querySelectorAll('#trend-catalog .trend-cat-item')).map(li => ({ page: li.dataset.page, analyzed: li.dataset.analyzed, badge: (li.querySelector('.trend-cat-badge') || {}).textContent || '', href: (li.querySelector('.trend-cat-link') || {}).getAttribute('href') || '' }));
      return {
        pageHref: pageLink ? pageLink.href : '', pageTarget: pageLink ? pageLink.target : '', pageRel: pageLink ? pageLink.rel : '',
        cat: firstOpt,
        catOpen: (() => { const d = document.querySelector('#trend-catalog'); if (!d) return null; d.querySelector('summary').click(); return d.open; })(),
        catVisible: (() => { const d = document.querySelector('#trend-catalog'); const li = d ? d.querySelector('.trend-cat-item') : null; return !!(li && li.getBoundingClientRect().height > 0); })()
      };
    })()`);
    check(tLinks.pageHref === "https://www.ccaaiso.cn/exam/2755.html" && tLinks.pageTarget === "_blank" && tLinks.pageRel === "noopener noreferrer", "来源页标题外链到第三方原页并新窗口打开", JSON.stringify({ href: tLinks.pageHref, target: tLinks.pageTarget }));
    const tPageHeads = await evaluate(t, "Array.from(document.querySelectorAll('.trend-page')).map(p => ({ id: p.dataset.page, link: (p.querySelector('.trend-page-link') || {}).textContent.replace(/\\s+/g, ' ').trim() || '', date: (p.querySelector('.trend-page-date') || {}).textContent.replace(/\\s+/g, ' ').trim() || '', items: Array.from(p.querySelectorAll('.trend-seq-item .trend-seq-src, .trend-seq-item')).length }))");
    check(tPageHeads.map(p => p.link).join("|") === "2024 年 08 月|2023 年 10 月|2023 年 05 月" && tPageHeads.map(p => p.date).join("|") === "资料编号 2755|资料编号 1950|资料编号 1491", "来源页卡以年月为外链标题、资料编号为侧标，不把资料编号写成页码或页", JSON.stringify(tPageHeads));
    check(tLinks.cat.length === 65 && tLinks.cat.filter(x => x.analyzed === "true" && x.badge === "已分析").length === 16 && tLinks.cat.filter(x => x.analyzed === "false" && x.badge === "未分析 · 不参与统计").length === 49 && tLinks.cat.every(x => x.href === "https://www.ccaaiso.cn/exam/" + x.page + ".html"), "资料目录列出 65 条外链并标注已分析 / 未分析（不参与统计）", JSON.stringify({ n: tLinks.cat.length, sample: tLinks.cat.filter(x => x.analyzed === "false")[0] }));
    check(tLinks.catOpen === true && tLinks.catVisible, "资料目录可展开查看条目", JSON.stringify({ open: tLinks.catOpen, visible: tLinks.catVisible }));

    check(t.errors.length === 0, "历年考情分析全程无未捕获异常或控制台错误", t.errors.slice(0, 4).join(" ; "));
    check(t.badResponses.length === 0, "历年考情分析全程无失败请求", t.badResponses.slice(0, 4).join(" ; "));
    await closePage(t);

    /* ═══════════ G. 历史考点校准卷 ═══════════ */
    group("G. 历史考点校准卷：入口 / 样本与逐题归类 / 对照与算法 / 开考续考交卷 / 记录备份（1280×900）");
    const g = await newPage();
    await load(g, base + "/");
    await evaluate(g, "localStorage.clear()");
    await load(g, base + "/?fresh=1");

    // 模考首页：25 套固定卷选择器不变，通用基础 / IT 服务各有一个历史考点校准卷入口
    await nav(g, "#/exam", "document.querySelectorAll('.paper-pick').length === 25", "模考首页校准卷入口");
    const gExam = await evaluate(g, `(() => {
      const entries = Array.from(document.querySelectorAll('.calib-entry')).map(e => ({
        subject: e.dataset.subject,
        tag: (e.querySelector('.calib-entry-tag') || {}).textContent.replace(/\\s+/g, ' ').trim() || '',
        title: (e.querySelector('.calib-entry-title') || {}).textContent || '',
        meta: (e.querySelector('.calib-entry-meta') || {}).textContent || '',
        start: (e.querySelector('.calib-entry-start') || {}).textContent.replace(/\\s+/g, ' ').trim() || '',
        link: (e.querySelector('.calib-entry-link') || {}).getAttribute('href') || '',
        picks: e.querySelectorAll('.paper-pick').length
      }));
      const cards = Array.from(document.querySelectorAll('.exam-subject'));
      return { total: document.querySelectorAll('.paper-pick').length, cards: cards.length, perCard: cards.map(c => c.querySelectorAll('.paper-pick').length), entries };
    })()`);
    check(gExam.total === 25 && gExam.cards === 5 && gExam.perCard.every(n => n === 5), "加入校准卷入口后模考首页仍为五科 × 5 套固定卷（25 个选择器）", JSON.stringify({ total: gExam.total, cards: gExam.cards, perCard: gExam.perCard }));
    check(gExam.entries.length === 2 && gExam.entries.map(e => e.subject).join(",") === "general,itsms" && gExam.entries.every(e => e.picks === 0), "仅通用基础与 IT 服务各有一个独立校准卷入口，不占固定卷选择器", JSON.stringify(gExam.entries.map(e => e.subject)));
    check(gExam.entries[0].title === "历史校准卷（2024-08）" && gExam.entries[1].title === "历史校准卷（2024-03）" && /62 题 · 2024 年 08 月/.test(gExam.entries[0].meta) && /56 题 · 2024 年 03 月/.test(gExam.entries[1].meta), "校准卷入口标注卷名、题量与历史样本年月", gExam.entries.map(e => e.title + " | " + e.meta).join(" || "));
    check(gExam.entries.every(e => /历史考点校准卷/.test(e.tag) && /不计入 25 套固定卷/.test(e.tag) && !/独立校准卷|独立注册卷/.test(e.tag)) && gExam.entries.every(e => /复用原题库/.test(e.meta) && /可能与固定卷重合/.test(e.meta) && /未考/.test(e.meta)), "入口标明历史考点校准卷、不计入固定卷、复用原题库可能与固定卷重合", gExam.entries[0].tag + " | " + gExam.entries[0].meta);
    check(gExam.entries.every(e => e.start.indexOf("开始历史校准卷") !== -1) && gExam.entries[0].link === "#/calibration?subject=general" && gExam.entries[1].link === "#/calibration?subject=itsms", "入口提供开始考试按钮与校准说明链接", JSON.stringify(gExam.entries.map(e => [e.start, e.link])));
    await shot(g, "desktop-exam-calibration-entries");

    // 考情页：历史考点校准卷入口，单独统计、不与 160 条叠加
    await nav(g, "#/trends?subject=general", "!!document.querySelector('.trends-page') && !!document.querySelector('#trend-calibration')", "考情页校准卷入口");
    const gTrend = await evaluate(g, `(() => {
      const sec = document.querySelector('#trend-calibration');
      const links = Array.from(sec.querySelectorAll('.calib-cross-link')).map(a => ({ subject: a.dataset.subject, href: a.getAttribute('href'), on: a.classList.contains('is-on'), text: a.textContent.replace(/\\s+/g, ' ').trim() }));
      const statNums = Array.from(document.querySelectorAll('.trend-stats .wm-val')).map(e => e.textContent);
      const headActions = Array.from(document.querySelectorAll('.page-head-actions a')).map(a => ({ href: a.getAttribute('href'), text: a.textContent.replace(/\\s+/g, ' ').trim() }));
      return { eyebrow: (sec.querySelector('.eyebrow') || {}).textContent || '', text: sec.textContent.replace(/\\s+/g, ' ').trim(), links, statNums, headActions };
    })()`);
    check(gTrend.links.length === 2 && gTrend.links[0].href === "#/calibration?subject=general" && gTrend.links[1].href === "#/calibration?subject=itsms" && gTrend.links[0].on && !gTrend.links[1].on, "考情页（通用基础）提供通用基础 / IT 服务两个校准卷入口，当前科高亮", JSON.stringify(gTrend.links.map(l => [l.subject, l.on])));
    check(gTrend.links[0].text.indexOf("通用基础 · 历史校准卷（2024-08）") !== -1 && gTrend.links[0].text.indexOf("样本 62 条 · 可用客观 49 条 · 新卷 62 题") !== -1 && gTrend.links[1].text.indexOf("IT 服务 · 历史校准卷（2024-03）") !== -1 && gTrend.links[1].text.indexOf("样本 65 条 · 可用客观 65 条 · 新卷 56 题") !== -1, "考情页入口如实标注两科样本 / 可用客观 / 新卷题数", gTrend.links.map(l => l.text).join(" || "));
    check(gTrend.eyebrow.indexOf("独立样本线") === -1 && gTrend.eyebrow.indexOf("另一组历史样本") !== -1 && gTrend.eyebrow.indexOf("不与本页 160 条叠加") !== -1 && /不.*合并|不.*相加/.test(gTrend.text), "考情页入口声明历史样本单独统计，不与本页 160 条叠加", gTrend.eyebrow);
    check(gTrend.headActions.some(a => a.href === "#/calibration?subject=general" && a.text.indexOf("历史考点校准卷") !== -1), "考情页头部提供「历史考点校准卷」按钮", JSON.stringify(gTrend.headActions));
    await shot(g, "desktop-trends-calibration-entry");

    // 校准页（通用基础）
    await nav(g, "#/calibration?subject=general", "!!document.querySelector('.calib-page') && !!document.querySelector('#cal-start')", "历史校准卷页（通用基础）");
    const gPage = await evaluate(g, `(() => {
      const C = CCAA.CALIBRATION, S = C.subjects.general;
      const hero = document.querySelector('#calib-hero');
      const startEl = document.querySelector('#cal-start');
      const r = startEl.getBoundingClientRect();
      const tabs = Array.from(document.querySelectorAll('.calib-tab')).map(a => ({ sub: a.dataset.subject, href: a.getAttribute('href'), on: a.classList.contains('is-on'), text: a.textContent.replace(/\\s+/g, ' ').trim() }));
      const stats = Array.from(document.querySelectorAll('#calib-sample .calib-stat')).map(e => ({ k: (e.querySelector('.calib-stat-val') || {}).textContent || '', l: (e.querySelector('.calib-stat-lab') || {}).textContent || '', cls: e.className }));
      const sources = Array.from(document.querySelectorAll('#calib-sample .calib-source')).map(e => ({ role: e.dataset.role, href: (e.querySelector('.calib-source-link') || {}).getAttribute('href') || '', target: (e.querySelector('.calib-source-link') || {}).target || '', rel: (e.querySelector('.calib-source-link') || {}).rel || '', note: (e.querySelector('.calib-source-note') || {}).textContent || '', roleText: (e.querySelector('.calib-source-role') || {}).textContent || '' }));
      const outline = document.querySelector('.calib-outline-link');
      return {
        title: document.title,
        headTitle: (document.querySelector('.page-head .page-title') || {}).textContent || '',
        heroSubject: hero.dataset.subject, heroPaper: hero.dataset.paper,
        heroTitle: (hero.querySelector('.calib-hero-title') || {}).textContent || '',
        heroEyebrow: (hero.querySelector('.calib-hero-eyebrow') || {}).textContent.replace(/\\s+/g, ' ').trim(),
        facts: Array.from(hero.querySelectorAll('.calib-fact')).map(e => e.textContent.replace(/\\s+/g, ' ').trim()),
        start: { text: startEl.textContent.replace(/\\s+/g, ' ').trim(), tag: startEl.tagName, w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), visible: !!(startEl.offsetParent) && r.top < 900 && r.bottom > 0 },
        descShown: !!(hero.querySelector('.calib-hero-desc') && hero.querySelector('.calib-hero-desc').offsetParent),
        tabs, stats, sources,
        outline: outline ? { href: outline.getAttribute('href'), target: outline.target, rel: outline.rel, text: outline.textContent.trim() } : null,
        diffs: Array.from(document.querySelectorAll('.calib-diff-list li')).map(li => li.textContent.trim()),
        pageText: document.querySelector('#main').innerText.replace(/\\s+/g, ' '),
        dataCount: { total: S.sample.total, usable: S.sample.usableObjective, diffs: S.sample.differences.length }
      };
    })()`);
    check(gPage.title.indexOf("通用基础") !== -1 && gPage.title.indexOf("历史考点校准卷") !== -1 && gPage.headTitle.indexOf("历史考点校准卷") !== -1, "校准页标题标注科目与历史考点校准卷", gPage.title + " | " + gPage.headTitle);
    check(gPage.heroSubject === "general" && gPage.heroPaper === "cal-general" && gPage.heroTitle === "历史校准卷（2024-08）" && gPage.heroEyebrow.indexOf("独立注册卷") === -1 && gPage.heroEyebrow.indexOf("不计入 25 套固定卷") !== -1 && gPage.descShown, "开始考试主卡标明不计入 25 套固定卷，突出开始考试", gPage.heroEyebrow);
    check(gPage.start.tag === "BUTTON" && gPage.start.text === "开始历史校准卷 · 开始计时" && gPage.start.visible && gPage.start.w >= 160 && gPage.start.h >= 40, "首屏可见「开始历史校准卷 · 开始计时」主按钮", JSON.stringify(gPage.start));
    check(gPage.facts.length === 4 && gPage.facts.join(" | ").indexOf("62 题 · 满分 100 分") !== -1 && gPage.facts.join(" | ").indexOf("30 单选 · 20 多选 · 10 判断 · 2 问答") !== -1 && gPage.facts.join(" | ").indexOf("120 分钟 · 70 分合格") !== -1 && gPage.facts.join(" | ").indexOf("62 条（可用客观 49 条）") !== -1, "主卡事实行写明新卷题量 / 题型 / 计时与合格 / 样本数", gPage.facts.join(" | "));
    check(gPage.tabs.length === 2 && gPage.tabs[0].href === "#/calibration?subject=general" && gPage.tabs[1].href === "#/calibration?subject=itsms" && gPage.tabs[0].on && !gPage.tabs[1].on && gPage.tabs[0].text.indexOf("样本 62 条 · 新卷 62 题") !== -1 && gPage.tabs[1].text.indexOf("样本 65 条 · 新卷 56 题") !== -1, "两科校准卷标签可切换，当前科高亮", JSON.stringify(gPage.tabs));
    check(gPage.stats.length === 5 && gPage.stats.map(s => s.k).join("|") === "62 条|49 条|3 条|8 条|2 条" && gPage.stats[1].cls.indexOf("is-mint") !== -1, "通用样本口径：62 条 / 可用客观 49 / 缺选项 3 / 缺失 8 / 问答 2", gPage.stats.map(s => s.k).join("|"));
    check(gPage.sources.length === 1 && gPage.sources[0].role === "主要来源" && gPage.sources[0].roleText === "主要来源" && gPage.sources[0].href === "https://m.163.com/dy/article/JA77LKQS0518VDS4.html" && gPage.sources[0].target === "_blank" && gPage.sources[0].rel === "noopener noreferrer" && /第三方/.test(gPage.sources[0].note), "通用来源链接指向真实网易号页面，新窗口 + noopener noreferrer 并注明第三方未核实", JSON.stringify(gPage.sources[0]));
    check(!!gPage.outline && gPage.outline.href === "https://www.ccaa.org.cn/#/ksdg" && gPage.outline.target === "_blank" && gPage.outline.rel === "noopener noreferrer" && gPage.outline.text.indexOf("中国认证认可协会 · 考试大纲") !== -1, "大纲外链指向中国认证认可协会考试大纲页，不出现本地路径", JSON.stringify(gPage.outline));
    check(gPage.diffs.length === gPage.dataCount.diffs && gPage.diffs.length >= 3 && /旧版|现行大纲/.test(gPage.diffs.join(" ")) && /不复制|不保存/.test(gPage.diffs.join(" ")), "展示旧版差异与使用提醒（" + gPage.diffs.length + " 条）", gPage.diffs[0].slice(0, 60));
    check(!/work\/|sy[1-5]\.txt|\.txt/.test(gPage.pageText), "校准页不出现本地文件路径", (gPage.pageText.match(/work\/|\.txt/) || [""])[0]);
    check(!/CCAA\.BANK|独立样本线|独立注册卷|独立校准卷|未标注|不推测|卷 ID|生成种子/.test(gPage.pageText), "校准页不出现 CCAA.BANK / 独立样本线 / 独立注册卷 / 未标注等面向用户的技术措辞", (gPage.pageText.match(/CCAA\.BANK|独立样本线|独立注册卷|独立校准卷|未标注|不推测|卷 ID|生成种子/) || [""])[0]);
    await shot(g, "desktop-calibration-general");

    // 逐题考点：62 条、筛选、折叠与跳转
    const gItems = await evaluate(g, `(() => {
      const S = CCAA.CALIBRATION.subjects.general;
      const els = Array.from(document.querySelectorAll('#calib-item-list .calib-item'));
      const byStatus = {};
      S.items.forEach(it => { byStatus[it.status] = (byStatus[it.status] || 0) + 1; });
      const pick = n => { const e = els[n - 1]; return { seq: e.dataset.seq, status: e.dataset.status, chapter: e.dataset.chapter, type: e.dataset.type, typeClass: (e.querySelector('.calib-type') || {}).className || '', seqText: (e.querySelector('.calib-seq') || {}).textContent || '', typeText: (e.querySelector('.calib-type') || {}).textContent || '', theme: (e.querySelector('.calib-theme') || {}).textContent || '', sub: (e.querySelector('.calib-item-sub') || {}).textContent || '', statusText: (e.querySelector('.calib-status') || {}).textContent || '', note: (e.querySelector('.calib-item-note') || {}).textContent.replace(/\\s+/g, ' ').trim() || '', rows: Array.from(e.querySelectorAll('.calib-kv-row')).map(r => r.querySelector('dt').textContent + '：' + r.querySelector('dd').textContent.replace(/\\s+/g, ' ').trim()) }; };
      return {
        n: els.length,
        count: (document.querySelector('#calib-items-count') || {}).textContent || '',
        legend: Array.from(document.querySelectorAll('#calib-items .calib-legend .calib-basis-kind')).map(e => e.textContent.trim()),
        byStatus, dataStatus: byStatus,
        seqs: els.map(e => e.dataset.seq).join(","),
        types: els.map(e => e.dataset.type),
        typeBadText: els.filter(e => /未标注|不推测|objective|unknown/.test(e.textContent + ' ' + e.dataset.type + ' ' + ((e.querySelector('.calib-type') || {}).className || ''))).length,
        first: pick(1), noOpt: pick(20), missing: pick(26), miss50: pick(50), miss59: pick(59), miss60: pick(60), multi1: pick(31), judge1: pick(51), essay: pick(61), last: pick(62),
        filterChapters: Array.from(document.querySelectorAll('.calib-filter')).map(b => ({ ch: b.dataset.chapter, text: b.textContent.replace(/\\s+/g, ' ').trim() })),
        filterStatuses: Array.from(document.querySelectorAll('.calib-sfilter')).map(b => ({ st: b.dataset.status, text: b.textContent.replace(/\\s+/g, ' ').trim() })),
        g1Data: S.items.filter(it => it.chapterId === 'g1').length,
        missingData: S.items.filter(it => it.status === 'missing').length,
        g1MissingData: S.items.filter(it => it.chapterId === 'g1' && it.status === 'missing').length
      };
    })()`);
    check(gItems.n === 62 && gItems.count === "显示 62 / 62 条" && gItems.seqs === Array.from({ length: 62 }, (_, i) => String(i + 1)).join(","), "逐题考点列出 62 条（题序 1–62 连续）并显示计数", gItems.count);
    check(gItems.legend.length === 4 && gItems.legend[0] === "标准条款" && gItems.legend[1].indexOf("标准") === 0 && gItems.legend[1].indexOf("只列标准名") !== -1 && gItems.legend[2] === "大纲" && gItems.legend[3].indexOf("法规") === 0 && gItems.legend[3].indexOf("现行有效") !== -1, "依据图例区分标准条款 / 标准（只列标准名）/ 大纲 / 法规（现行有效版本为准）", gItems.legend.join("|"));
    check(JSON.stringify(gItems.byStatus) === JSON.stringify({ usable: 49, "no-options": 3, missing: 8, essay: 2 }), "页面条目状态分布与数据一致：可用 49 / 缺选项 3 / 缺失 8 / 问答 2", JSON.stringify(gItems.byStatus));
    check(gItems.first.seqText === "01" && gItems.first.theme === "工具箱层次" && gItems.first.status === "usable" && gItems.first.sub.indexOf("第 3 章") !== -1 && gItems.first.rows.length === 7 && gItems.first.rows[0].indexOf("第 1 题（原页题号）") !== -1 && gItems.first.rows[1] === "题型：单选（原卷第 1–30 题分段）" && gItems.first.type === "single" && gItems.first.typeText === "单选" && gItems.first.typeClass.indexOf("type-single") !== -1 && gItems.first.note.indexOf("原卷第 1–30 题分段") !== -1 && gItems.first.note.indexOf("单选") !== -1, "第 1 条：题序 01、主题「工具箱层次」、具体题型单选（原卷第 1–30 题分段）、7 个字段", JSON.stringify(gItems.first.rows.slice(0, 4)));
    check(gItems.types.length === 62 && gItems.types.slice(0, 30).every(t => t === "single") && gItems.types.slice(30, 50).every(t => t === "multi") && gItems.types.slice(50, 60).every(t => t === "judge") && gItems.types.slice(60).every(t => t === "essay") && gItems.typeBadText === 0, "62 条逐题按题号分段标具体题型：1–30 单选 / 31–50 多选 / 51–60 判断 / 61–62 问答（无未标注 / objective / unknown）", JSON.stringify(gItems.types.slice(0, 3)));
    check(gItems.multi1.type === "multi" && gItems.multi1.typeText === "多选" && gItems.multi1.typeClass.indexOf("type-multi") !== -1 && gItems.judge1.type === "judge" && gItems.judge1.typeText === "判断" && gItems.judge1.typeClass.indexOf("type-judge") !== -1, "第 31 题标多选、第 51 题标判断，条目徽标样式对应具体题型", [gItems.multi1.typeText, gItems.judge1.typeText].join("|"));
    check(gItems.noOpt.status === "no-options" && gItems.noOpt.chapter === "g5" && gItems.noOpt.type === "single" && gItems.noOpt.rows.some(r => r === "题型：单选（原卷第 1–30 题分段）") && gItems.missing.status === "missing" && gItems.missing.chapter === "none" && gItems.missing.theme === "整题缺失" && gItems.missing.rows.some(r => r === "依据：—") && gItems.missing.sub.indexOf("未归类") !== -1 && gItems.missing.type === "single" && gItems.missing.typeText === "单选" && gItems.missing.typeClass.indexOf("type-single") !== -1 && gItems.missing.rows.some(r => r === "题型：单选（原卷第 1–30 题分段）") && gItems.missing.note.indexOf("整题缺失") !== -1 && gItems.missing.note.indexOf("原卷第 1–30 题分段") !== -1 && gItems.missing.note.indexOf("单选") !== -1, "缺选项题（第 20 题）与整题缺失题（第 26 题）按原样标注，缺失题无章节 / 依据但仍按分段标单选", JSON.stringify({ noOpt: gItems.noOpt.status, missing: gItems.missing.rows }));
    check(gItems.miss50.type === "multi" && gItems.miss50.typeText === "多选" && gItems.miss50.rows.some(r => r === "题型：多选（原卷第 31–50 题分段）") && gItems.miss59.type === "judge" && gItems.miss60.type === "judge" && gItems.miss59.rows.some(r => r === "题型：判断（原卷第 51–60 题分段）") && gItems.miss59.status === "missing" && gItems.miss60.status === "missing", "缺失的第 50 题标多选、第 59 / 60 题标判断（按所在题号分段）", [gItems.miss50.type, gItems.miss59.type, gItems.miss60.type].join("|"));
    check(gItems.essay.status === "essay" && gItems.essay.type === "essay" && gItems.essay.typeText === "问答" && gItems.essay.typeClass.indexOf("type-essay") !== -1 && gItems.essay.chapter === "g7" && gItems.last.status === "essay" && gItems.last.chapter === "g4" && gItems.last.rows[0].indexOf("第 62 题") !== -1 && gItems.last.rows[1] === "题型：问答（原卷第 61–62 题分段）", "第 61、62 题为问答（原卷第 61–62 题分段），独立展示并归入第 7 / 第 4 章", JSON.stringify([gItems.essay.chapter, gItems.last.chapter]));
    check(gItems.filterChapters.length === 9 && gItems.filterChapters[0].ch === "all" && gItems.filterChapters[1].text.indexOf("第 1 章") !== -1 && gItems.filterStatuses.length === 5, "筛选器含全部 + 8 章，以及全部状态 + 4 种状态", JSON.stringify(gItems.filterChapters.map(b => b.text)));

    // 展开第 1 条：依据 + 讲义 + 练习
    await evaluate(g, "document.querySelector('#calib-item-list .calib-item[data-seq=\"1\"] summary').click()");
    await sleep(120);
    const gFirst = await evaluate(g, `(() => {
      const e = document.querySelector('#calib-item-list .calib-item[data-seq="1"]');
      const learn = e.querySelector('.calib-learn'), practice = e.querySelector('.calib-practice');
      return {
        open: e.open,
        basisKind: (e.querySelector('.calib-basis-kind') || {}).textContent || '',
        basisClass: (e.querySelector('.calib-basis-kind') || {}).className || '',
        basisText: (e.querySelector('.calib-basis-text') || {}).textContent || '',
        learnHref: learn ? learn.getAttribute('href') : '', learnText: learn ? learn.textContent.trim() : '',
        practiceHref: practice ? practice.getAttribute('href') : '', practiceText: practice ? practice.textContent.trim() : '',
        note: (e.querySelector('.calib-item-note') || {}).textContent.replace(/\\s+/g, ' ').trim() || '',
        typeRow: (Array.from(e.querySelectorAll('.calib-kv-row')).find(r => (r.querySelector('dt') || {}).textContent === '题型') || {}).textContent || ''
      };
    })()`);
    check(gFirst.open && gFirst.basisKind === "大纲" && gFirst.basisClass.indexOf("is-outline") !== -1 && gFirst.basisText.indexOf("CCAA-TR-101-02:2025") !== -1, "点开条目显示依据并标明类型（第 1 条为大纲）", gFirst.basisKind + " | " + gFirst.basisText.slice(0, 40));
    check(gFirst.learnHref === "#/learn/general/g3" && gFirst.practiceHref === "#/practice/run?subject=general&chapters=g3&count=5&order=smart" && gFirst.practiceText === "相关章节原创练习 · 5 题" && gFirst.note.length > 10 && gFirst.note.indexOf("原卷第 1–30 题分段") !== -1 && gFirst.note.indexOf("单选") !== -1 && !/未标注|不推测/.test(gFirst.note + gFirst.typeRow) && gFirst.typeRow === "题型单选（原卷第 1–30 题分段）", "每条可直达对应章节讲义与该章相关章节原创练习（5 题）；展开后题型与说明按分段标具体题型", gFirst.learnHref + " | " + gFirst.practiceHref + " | " + gFirst.typeRow);
    await shot(g, "desktop-calibration-items-open");

    // 筛选：章节 → 状态 → 组合
    await evaluate(g, "document.querySelector('.calib-filter[data-chapter=\"g1\"]').click()");
    await sleep(140);
    const f1 = await evaluate(g, "({ visible: Array.from(document.querySelectorAll('#calib-item-list .calib-item')).filter(e => !e.hidden).length, count: document.querySelector('#calib-items-count').textContent, note: document.querySelector('#calib-filter-note').textContent, on: document.querySelector('.calib-filter[data-chapter=\"g1\"]').classList.contains('is-on') && document.querySelector('.calib-filter[data-chapter=\"g1\"]').getAttribute('aria-pressed') === 'true' })");
    check(f1.visible === gItems.g1Data && f1.count === "显示 " + gItems.g1Data + " / 62 条" && f1.on && f1.note.indexOf("第 1 章") !== -1, "按第 1 章筛选：只显示 " + gItems.g1Data + " 条并更新计数与说明", JSON.stringify(f1));
    await evaluate(g, "document.querySelector('.calib-filter[data-chapter=\"all\"]').click(); document.querySelector('.calib-sfilter[data-status=\"missing\"]').click()");
    await sleep(140);
    const f2 = await evaluate(g, "({ visible: Array.from(document.querySelectorAll('#calib-item-list .calib-item')).filter(e => !e.hidden).length, count: document.querySelector('#calib-items-count').textContent, note: document.querySelector('#calib-filter-note').textContent })");
    check(f2.visible === gItems.missingData && f2.visible === 8 && f2.count === "显示 8 / 62 条" && f2.note.indexOf("缺失") !== -1, "按状态筛选「缺失」：显示 8 条整题缺失条目", JSON.stringify(f2));
    await evaluate(g, "document.querySelector('.calib-filter[data-chapter=\"g1\"]').click()");
    await sleep(140);
    const f3 = await evaluate(g, "({ visible: Array.from(document.querySelectorAll('#calib-item-list .calib-item')).filter(e => !e.hidden).length, count: document.querySelector('#calib-items-count').textContent, note: document.querySelector('#calib-filter-note').textContent })");
    check(f3.visible === gItems.g1MissingData && f3.visible === 0 && f3.count === "显示 0 / 62 条" && f3.note.indexOf("第 1 章") !== -1 && f3.note.indexOf("缺失") !== -1, "章节 + 状态组合筛选（第 1 章 × 缺失 = 0 条）", JSON.stringify(f3));
    await evaluate(g, "document.querySelector('.calib-filter[data-chapter=\"all\"]').click(); document.querySelector('.calib-sfilter[data-status=\"all\"]').click()");
    await sleep(140);
    const f4 = await evaluate(g, "({ visible: Array.from(document.querySelectorAll('#calib-item-list .calib-item')).filter(e => !e.hidden).length, count: document.querySelector('#calib-items-count').textContent })");
    check(f4.visible === 62 && f4.count === "显示 62 / 62 条", "重置筛选后恢复 62 条", JSON.stringify(f4));

    // 全部展开 / 收起
    await evaluate(g, "document.querySelector('#calib-toggle-all').click()");
    await sleep(140);
    const t1 = await evaluate(g, "({ open: Array.from(document.querySelectorAll('#calib-item-list .calib-item')).filter(e => e.open).length, text: document.querySelector('#calib-toggle-all').textContent.trim(), pressed: document.querySelector('#calib-toggle-all').getAttribute('aria-pressed') })");
    check(t1.open === 62 && t1.text === "收起全部归类" && t1.pressed === "true", "「展开全部归类」可一次展开 62 条", JSON.stringify(t1));
    await shot(g, "desktop-calibration-items-filter");
    await evaluate(g, "document.querySelector('#calib-toggle-all').click()");
    await sleep(140);
    const t2 = await evaluate(g, "({ open: Array.from(document.querySelectorAll('#calib-item-list .calib-item')).filter(e => e.open).length, text: document.querySelector('#calib-toggle-all').textContent.trim(), pressed: document.querySelector('#calib-toggle-all').getAttribute('aria-pressed') })");
    check(t2.open === 0 && t2.text === "展开全部归类" && t2.pressed === "false", "再次点击折叠全部归类", JSON.stringify(t2));

    // 各章客观题数量对照表
    const gCmp = await evaluate(g, `(() => {
      const rows = Array.from(document.querySelectorAll('#calib-compare .calib-compare-table tbody tr')).map(tr => Array.from(tr.querySelectorAll('th,td')).map(c => c.textContent.replace(/\\s+/g, ' ').trim()));
      const foot = Array.from(document.querySelectorAll('#calib-compare .calib-compare-table tfoot tr > *')).map(c => c.textContent.replace(/\\s+/g, ' ').trim());
      const heads = Array.from(document.querySelectorAll('#calib-compare .calib-compare-table thead th')).map(c => c.textContent.trim());
      const data = CCAA.CALIBRATION.subjects.general.compare;
      return { rows, foot, heads, data: data.rows.map(r => [r.paper1, r.fixedAvg, r.sample, r.newPaper]), totals: data.totals };
    })()`);
    check(gCmp.rows.length === 8 && gCmp.rows[0][0].indexOf("1") === 0 && gCmp.rows[0][0].indexOf("合格评定基本概念与术语") !== -1 && gCmp.rows[0].slice(1).join("|") === "9|7.80|5|7", "对照表第 1 行：原卷 1 为 9、五套平均 7.80、样本可用 5、新卷 7", gCmp.rows[0].join(" | "));
    check(gCmp.rows.map(r => r.slice(1)).every((r, i) => r.join("|") === gCmp.data[i][0] + "|" + Number(gCmp.data[i][1]).toFixed(2) + "|" + gCmp.data[i][2] + "|" + gCmp.data[i][3]), "8 行对照数字与独立复算数据一致", JSON.stringify(gCmp.rows.map(r => r.slice(1))));
    check(gCmp.rows.map(r => r[4]).join(",") === "7,6,8,11,7,5,10,6" && gCmp.rows.map(r => r[3]).join(",") === "5,3,6,12,6,3,10,4" && gCmp.foot.join("|") === "合计（客观题）|60|60|49|60", "新卷各章 7/6/8/11/7/5/10/6 合计 60；样本合计 49；表尾合计正确", gCmp.foot.join(" | "));
    check(/原卷 1/.test(gCmp.heads[1]) && /五套固定卷平均/.test(gCmp.heads[2]) && /历史样本可用客观题/.test(gCmp.heads[3]) && /新校准卷/.test(gCmp.heads[4]), "对照表表头明确四列口径", gCmp.heads.join(" | "));

    // 算法说明、混合明细与口径声明
    const gAlgo = await evaluate(g, `(() => {
      const rows = Array.from(document.querySelectorAll('#calib-algo .calib-algo-row')).map(r => r.textContent.replace(/\\s+/g, ' ').trim());
      const cmd = (document.querySelector('#calib-algo .calib-cmd') || {}).textContent || '';
      const d = document.querySelector('#calib-mix-detail');
      if (d) d.querySelector('summary').click();
      const mixRows = Array.from(document.querySelectorAll('#calib-mix-detail .calib-mix-table tbody tr')).map(tr => Array.from(tr.querySelectorAll('td')).map(c => c.textContent.trim()));
      const mixFoot = Array.from(document.querySelectorAll('#calib-mix-detail .calib-mix-table tfoot td')).map(c => c.textContent.trim());
      const subj = Array.from(document.querySelectorAll('.calib-subj-item')).map(li => ({ qid: li.dataset.qid, type: li.dataset.type, meta: (li.querySelector('.calib-subj-meta') || {}).textContent || '', reason: (li.querySelector('.calib-subj-reason') || {}).textContent || '' }));
      const bp = Array.from(document.querySelectorAll('.calib-bp-table tbody tr')).map(tr => Array.from(tr.querySelectorAll('td')).map(c => c.textContent.trim()));
      const bpFoot = Array.from(document.querySelectorAll('.calib-bp-table tfoot td')).map(c => c.textContent.trim());
      const meta = Array.from(document.querySelectorAll('.calib-paper-meta .chip')).map(c => c.textContent.trim());
      return {
        rows, cmd, mixOpen: d ? d.open : false, mixRows, mixFoot, subj, bp, bpFoot, meta,
        notices: Array.from(document.querySelectorAll('#calib-notices .calib-notice-list li')).map(li => li.textContent.trim()),
        foot: (document.querySelector('.calib-footnote') || {}).textContent.replace(/\\s+/g, ' ').trim() || '',
        dataNotices: CCAA.CALIBRATION.notices.length,
        reuseNote: Array.from(document.querySelectorAll('.calib-struct .calib-inline-note')).map(e => e.textContent.replace(/\\s+/g, ' ').trim()).join(' ')
      };
    })()`);
    check(gAlgo.rows.length === 8 && gAlgo.rows[0].indexOf("50 / 50 混合口径") !== -1 && gAlgo.rows.join(" ").indexOf("教学选择") !== -1 && gAlgo.rows.join(" ").indexOf("最大余数") !== -1 && gAlgo.cmd === "node tools/build-calibration.mjs --check", "算法说明含 50/50 混合口径、教学选择声明、最大余数与离线校验命令", gAlgo.cmd);
    check(gAlgo.mixOpen && gAlgo.mixRows.length === 8 && gAlgo.mixRows[0].join("|") === "第 1 章|5|10.2%|7.80|13.0%|6.9612|6 + 0.9612|7" && gAlgo.mixFoot.join("|") === "合计|49|100.0%|60|100.0%|59.9999|—|60", "混合明细表 8 行可展开，第 1 章原值 6.9612 → 6 + 0.9612 → 7，合计 60", gAlgo.mixRows[0].join(" | "));
    check(gAlgo.subj.length === 2 && gAlgo.subj.map(s => s.qid).join(",") === "GEN-E-001,GEN-E-006" && gAlgo.subj[0].meta === "第 7 章 · 10 分" && gAlgo.subj[1].meta === "第 4 章 · 10 分" && gAlgo.subj[0].reason.indexOf("优先") !== -1, "通用主观题为 2 道问答：GEN-E-001（第 7 章）/ GEN-E-006（第 4 章），各 10 分", JSON.stringify(gAlgo.subj.map(s => s.qid + " " + s.meta)));
    check(gAlgo.bp.length === 4 && gAlgo.bp.map(r => r[0] + ":" + r[1]).join(",") === "单项选择题:30 题,多项选择题:20 题,判断题:10 题,问答题:2 题" && gAlgo.bpFoot.join("|") === "合计|62 题|—|100 分" && gAlgo.meta.length === 3 && gAlgo.meta[0] === "新校准卷 · 62 题" && gAlgo.meta[1] === "卷内不重复" && gAlgo.meta[2] === "固定种子可复现", "新卷结构表：30 单选 / 20 多选 / 10 判断 / 2 问答，共 62 题 100 分；标识为用户可读文案", JSON.stringify(gAlgo.bp));
    check(gAlgo.notices.length === 7 && gAlgo.notices.length === gAlgo.dataNotices && gAlgo.notices.join(" ").indexOf("不与历年考情分析的 160 条") !== -1 && gAlgo.notices.join(" ").indexOf("独立样本线") === -1 && gAlgo.foot.indexOf("不并入历年考情分析的 160 条") !== -1 && gAlgo.foot.indexOf("独立样本线") === -1, "口径与声明 7 条，明确历史样本单独统计、不并入 160 条", String(gAlgo.notices.length));
    check(/全部复用本站原题库原题号/.test(gAlgo.reuseNote) && !/CCAA\.BANK/.test(gAlgo.reuseNote) && /重合题数：固定卷 1 9 题 · 固定卷 2 12 题/.test(gAlgo.reuseNote) && /固定卷 5 13 题/.test(gAlgo.reuseNote) && /可能与固定卷或练习中的题目重合/.test(gAlgo.reuseNote), "复用说明：全部复用本站原题库原题号（不出现 CCAA.BANK），标明与固定卷 1–5 的重合题数", gAlgo.reuseNote.slice(0, 120));

    // 开始历史校准卷 → 作答 → 刷新续考 → 交卷 → 自评卡 → 结果页
    await evaluate(g, "window.scrollTo(0, 0); document.querySelector('#cal-start').click()");
    await waitFor(g, "location.hash === '#/exam/run' && !!document.querySelector('#exam-timer-text') && !!document.querySelector('.exam-top-name') && document.querySelector('#exam-count').textContent.indexOf('已答 0 / 62') !== -1", "开始通用校准卷");
    await sleep(320);
    const gRun = await evaluate(g, `(() => {
      const s = CCAA.services.getActiveSession();
      const b = CCAA.BANK.general;
      const first = b.questions.filter(x => x.id === s.paper[0])[0];
      return {
        paperKind: s.paperKind, paperNo: s.paperNo, paperId: s.paperId, paperTitle: s.paperTitle, len: s.paper.length,
        top: (document.querySelector('.exam-top-name') || {}).textContent || '', title: document.title,
        cells: document.querySelectorAll('.sheet-cell').length, count: document.querySelector('#exam-count').textContent,
        timer: (document.querySelector('#exam-timer-text') || {}).textContent || '',
        stemOk: ((document.querySelector('.exam-main .q-stem') || {}).textContent || '') === first.stem,
        firstId: s.paper[0]
      };
    })()`);
    check(gRun.paperKind === "calibration" && gRun.paperNo === null && gRun.paperId === "cal-general" && gRun.paperTitle === "历史校准卷（2024-08）" && gRun.len === 62, "开考后会话记为独立校准卷：paperKind=calibration、paperNo=null、paperId=cal-general、62 题", JSON.stringify({ kind: gRun.paperKind, no: gRun.paperNo, id: gRun.paperId, len: gRun.len }));
    check(gRun.top.indexOf("历史校准卷（2024-08）") !== -1 && gRun.title.indexOf("历史校准卷（2024-08）") !== -1 && gRun.cells === 62 && gRun.count.indexOf("已答 0 / 62") !== -1 && /^\d{1,2}:\d{2}:\d{2}$/.test(gRun.timer), "考试页顶栏 / 标题显示校准卷名，答题卡 62 格且计时启动", gRun.top + " | " + gRun.timer);
    check(gRun.stemOk && gRun.firstId === "GEN-S-035", "卷面首题复用原题库题号 GEN-S-035，题干未改", gRun.firstId);
    await shot(g, "desktop-calibration-exam-run");

    await evaluate(g, "document.querySelector('.exam-main .opt').click()");
    await waitFor(g, "document.querySelector('#exam-count').textContent.indexOf('已答 1 / 62') !== -1", "校准卷作答计数");
    await sleep(200);
    await g.cdp.send("Page.reload");
    await waitFor(g, "location.hash === '#/exam/run' && !!document.querySelector('#exam-timer-text') && !!document.querySelector('.exam-top-name') && document.querySelector('#exam-count').textContent.indexOf('已答 1 / 62') !== -1", "刷新续考校准卷", 10000);
    await sleep(300);
    const gResume = await evaluate(g, "({ top: document.querySelector('.exam-top-name').textContent, count: document.querySelector('#exam-count').textContent, s: (() => { const s = CCAA.services.getActiveSession(); return { kind: s.paperKind, no: s.paperNo, id: s.paperId, title: s.paperTitle }; })(), pressed: Array.from(document.querySelectorAll('.exam-main .opt')).filter(o => o.getAttribute('aria-pressed') === 'true').length, cells: document.querySelectorAll('.sheet-cell').length })");
    check(gResume.top.indexOf("历史校准卷（2024-08）") !== -1 && gResume.count.indexOf("已答 1 / 62") !== -1 && gResume.s.kind === "calibration" && gResume.s.no === null && gResume.s.id === "cal-general" && gResume.pressed === 1 && gResume.cells === 62, "刷新后续考仍为通用校准卷，已答与选中状态恢复", JSON.stringify(gResume));

    await evaluate(g, "document.querySelector('#exam-submit').click()");
    await waitFor(g, "!!document.querySelector('#exam-submit-ok')", "校准卷交卷确认");
    await evaluate(g, "document.querySelector('#exam-submit-ok').click()");
    await waitFor(g, "location.hash.indexOf('#/exam/result') === 0 && !!document.querySelector('.result-title') && !!document.querySelector('#self-assess')", "校准卷成绩页");
    await sleep(320);
    const gResult = await evaluate(g, `(() => {
      const rec = CCAA.services.listExams()[0];
      const redo = document.querySelector('.result-actions a[data-redo]');
      return {
        title: (document.querySelector('.result-title') || {}).textContent || '',
        meta: (document.querySelector('.result-meta') || {}).textContent || '',
        sa: document.querySelectorAll('.sa-card').length,
        saIds: Array.from(document.querySelectorAll('.sa-card')).map(c => c.dataset.qid),
        verdict: (document.querySelector('.result-verdict') || {}).innerText.replace(/\\s+/g, ' ').trim(),
        rec: { kind: rec.paperKind, no: rec.paperNo, id: rec.paperId, title: rec.paperTitle, label: CCAA.services.paperLabel(rec) },
        redo: redo ? { href: redo.getAttribute('href'), text: redo.textContent.replace(/\\s+/g, ' ').trim(), dataset: redo.dataset.redo } : null,
        review: document.querySelectorAll('.review-q, .review-item, .review-card').length
      };
    })()`);
    check(gResult.title.indexOf("历史校准卷（2024-08）") !== -1 && gResult.title.indexOf("成绩") !== -1 && gResult.meta.indexOf("历史校准卷（2024-08）") !== -1 && gResult.meta.indexOf("62 题") !== -1, "成绩页标题与信息栏标注「历史校准卷（2024-08）」与 62 题", gResult.title + " | " + gResult.meta.slice(0, 70));
    check(gResult.rec.kind === "calibration" && gResult.rec.no === null && gResult.rec.id === "cal-general" && gResult.rec.label === "历史校准卷（2024-08）", "交卷记录保留校准卷字段（不改写成固定卷号）", JSON.stringify(gResult.rec));
    check(gResult.sa === 2 && gResult.saIds.join(",") === "GEN-E-001,GEN-E-006" && /待自评/.test(gResult.verdict) && gResult.review > 0, "通用校准卷结果页有 2 道问答题自评卡（GEN-E-001 / GEN-E-006），未自评不判合格", JSON.stringify({ sa: gResult.saIds, verdict: gResult.verdict.slice(0, 50) }));
    check(!!gResult.redo && gResult.redo.dataset === "calibration" && gResult.redo.href === "#/calibration?subject=general" && gResult.redo.text.indexOf("再做一次历史校准卷") !== -1, "「再做一次」指向 #/calibration?subject=general 而非固定卷", JSON.stringify(gResult.redo));
    await shot(g, "desktop-calibration-result");

    // 历史记录：校准卷标签；备份导出字段；旧记录仍为「旧版整卷」
    await nav(g, "#/history", "document.querySelectorAll('.history-row').length >= 1", "校准卷历史记录");
    const gHist = await evaluate(g, "({ chips: Array.from(document.querySelectorAll('.history-row .chip-paper')).map(e => e.textContent.trim()), titles: Array.from(document.querySelectorAll('.history-row-title')).map(e => e.innerText.replace(/\\s+/g, ' ').trim()) })");
    check(gHist.chips.length === 1 && gHist.chips[0] === "历史校准卷（2024-08）" && gHist.titles[0].indexOf("历史校准卷（2024-08）") !== -1, "历史记录以「历史校准卷（2024-08）」标签显示，不写成固定卷", JSON.stringify(gHist.chips));
    await nav(g, "#/data", "!!document.querySelector('#export-text')", "校准卷数据备份");
    await evaluate(g, "document.querySelector('#export-copy').click()");
    await waitFor(g, "document.querySelector('#export-text').value.length > 50", "生成含校准卷的备份文本");
    const gExp = await evaluate(g, "JSON.parse(document.querySelector('#export-text').value)");
    const gExpExam = gExp && gExp.data && gExp.data.exams && gExp.data.exams[0];
    check(!!gExpExam && gExpExam.paperKind === "calibration" && gExpExam.paperNo === null && gExpExam.paperId === "cal-general" && gExpExam.paperTitle === "历史校准卷（2024-08）", "备份 JSON 中校准卷记录带 paperKind=calibration / paperNo=null / paperId=cal-general", JSON.stringify({ kind: gExpExam && gExpExam.paperKind, no: gExpExam && gExpExam.paperNo, id: gExpExam && gExpExam.paperId }));

    // 注入一条无卷号 / 无 paperKind 的旧版记录 → 历史同时显示校准卷与旧版整卷
    const gLegacy = await evaluate(g, `(() => {
      const key = "ccaa-study:v1:exams";
      const arr = JSON.parse(localStorage.getItem(key) || "[]");
      const legacy = JSON.parse(JSON.stringify(arr[0]));
      delete legacy.paperKind; delete legacy.paperNo; delete legacy.paperId; delete legacy.paperTitle;
      legacy.id = "ex-legacy-cal-browser";
      legacy.submittedAt = arr[0].submittedAt - 1500; legacy.startedAt = arr[0].startedAt - 1500; legacy.endAt = arr[0].endAt - 1500;
      arr.push(legacy);
      localStorage.setItem(key, JSON.stringify(arr));
      return { count: arr.length };
    })()`);
    check(gLegacy.count === 2, "本机写入一条旧版记录（无 paperKind / 卷号）", JSON.stringify(gLegacy));
    await g.cdp.send("Page.reload");
    await waitFor(g, "document.querySelector('#main') && document.querySelector('#main').children.length > 0 && !document.querySelector('.boot') && location.hash.indexOf('#/data') === 0", "重载数据页", 10000);
    await nav(g, "#/history", "document.querySelectorAll('.history-row').length === 2", "校准卷 + 旧记录历史");
    const gHist2 = await evaluate(g, "({ chips: Array.from(document.querySelectorAll('.history-row .chip-paper')).map(e => e.textContent.trim()), texts: Array.from(document.querySelectorAll('.history-row')).map(r => r.innerText.replace(/\\s+/g, ' ').trim()) })");
    check(gHist2.chips.length === 2 && gHist2.chips.indexOf("历史校准卷（2024-08）") !== -1 && gHist2.chips.indexOf("旧版整卷") !== -1 && gHist2.texts.some(t => t.indexOf("旧版整卷") !== -1), "历史记录区分「历史校准卷（2024-08）」与「旧版整卷」，旧数据仍兼容", JSON.stringify(gHist2.chips));
    await nav(g, "#/exam/result?id=ex-legacy-cal-browser", "!!document.querySelector('.result-title')", "旧记录成绩页");
    await sleep(220);
    const gOld = await evaluate(g, "({ title: document.querySelector('.result-title').textContent, label: CCAA.services.paperLabel(CCAA.services.getExam('ex-legacy-cal-browser')), no: CCAA.services.getExam('ex-legacy-cal-browser').paperNo })");
    check(gOld.label === "旧版整卷" && gOld.no === null && gOld.title.indexOf("旧版整卷") !== -1, "旧版记录成绩页仍标为「旧版整卷」", gOld.title);
    await shot(g, "desktop-history-calibration");

    // IT 服务校准卷：样本 65 条 / 新卷 56 题 / 2 来源（同月不重复计）/ 2 问答 + 4 案例
    await nav(g, "#/calibration?subject=itsms", "!!document.querySelector('.calib-page') && document.querySelector('.calib-page').dataset.subject === 'itsms' && !!document.querySelector('#cal-start')", "历史校准卷页（IT 服务）");
    const gIt = await evaluate(g, `(() => {
      const S = CCAA.CALIBRATION.subjects.itsms;
      const hero = document.querySelector('#calib-hero');
      const startEl = document.querySelector('#cal-start');
      const r = startEl.getBoundingClientRect();
      const sources = Array.from(document.querySelectorAll('#calib-sample .calib-source')).map(e => ({ role: e.dataset.role, roleText: (e.querySelector('.calib-source-role') || {}).textContent || '', href: (e.querySelector('.calib-source-link') || {}).getAttribute('href') || '', target: (e.querySelector('.calib-source-link') || {}).target || '', rel: (e.querySelector('.calib-source-link') || {}).rel || '', label: (e.querySelector('.calib-source-link') || {}).textContent.replace(/\\s+/g, ' ').trim() || '' }));
      return {
        heroSubject: hero.dataset.subject, heroPaper: hero.dataset.paper, heroTitle: (hero.querySelector('.calib-hero-title') || {}).textContent || '',
        start: { text: startEl.textContent.replace(/\\s+/g, ' ').trim(), visible: !!startEl.offsetParent && r.top < 900 && r.bottom > 0 },
        stats: Array.from(document.querySelectorAll('#calib-sample .calib-stat .calib-stat-val')).map(e => e.textContent),
        sources,
        items: document.querySelectorAll('#calib-item-list .calib-item').length,
        count: document.querySelector('#calib-items-count').textContent,
        compareRows: Array.from(document.querySelectorAll('#calib-compare .calib-compare-table tbody tr')).map(tr => Array.from(tr.querySelectorAll('th,td')).map(c => c.textContent.replace(/\\s+/g, ' ').trim())),
        foot: Array.from(document.querySelectorAll('#calib-compare .calib-compare-table tfoot tr > *')).map(c => c.textContent.replace(/\\s+/g, ' ').trim()),
        subj: Array.from(document.querySelectorAll('.calib-subj-item')).map(li => ({ qid: li.dataset.qid, type: li.dataset.type, meta: (li.querySelector('.calib-subj-meta') || {}).textContent || '' })),
        notices: document.querySelectorAll('#calib-notices .calib-notice-list li').length,
        tabsOn: (document.querySelector('.calib-tab.is-on') || {}).dataset.subject || '',
        diffs: document.querySelectorAll('.calib-diff-list li').length,
        tabTexts: Array.from(document.querySelectorAll('.calib-tab')).map(a => a.textContent.replace(/\\s+/g, ' ').trim())
      };
    })()`);
    check(gIt.heroSubject === "itsms" && gIt.heroPaper === "cal-itsms" && gIt.heroTitle === "历史校准卷（2024-03）" && gIt.start.text === "开始历史校准卷 · 开始计时" && gIt.start.visible && gIt.tabsOn === "itsms", "IT 校准卷主卡：cal-itsms、历史校准卷（2024-03），首屏可见开始按钮", JSON.stringify(gIt.start));
    check(gIt.stats.join("|") === "65 条|65 条" && gIt.items === 65 && gIt.count === "显示 65 / 65 条", "IT 样本 65 条全部可用客观，逐题 65 条", gIt.stats.join(" | "));
    check(gIt.sources.length === 2 && gIt.sources[0].role === "主要来源" && gIt.sources[0].href === "https://zhuanlan.zhihu.com/p/710569703" && gIt.sources[1].role === "交叉参考" && gIt.sources[1].href === "https://zhuanlan.zhihu.com/p/688540048" && gIt.sources.every(s => s.target === "_blank" && s.rel === "noopener noreferrer") && /不重复计/.test(gIt.sources[1].label), "IT 主来源 710569703 + 同月交叉参考 688540048（不重复计），均新窗口 + noopener noreferrer", JSON.stringify(gIt.sources.map(s => [s.role, s.href])));
    check(gIt.compareRows.length === 6 && gIt.compareRows.map(r => r[4]).join(",") === "8,9,10,6,9,8" && gIt.foot.join("|") === "合计（客观题）|50|50|65|50" && gIt.diffs === 5 && gIt.notices === 7, "IT 对照表 6 行：新卷 8/9/10/6/9/8 合计 50，样本合计 65，声明 7 条", gIt.foot.join(" | "));
    check(gIt.subj.length === 6 && gIt.subj.filter(s => s.type === "essay").length === 2 && gIt.subj.filter(s => s.type === "case").length === 4 && gIt.subj[0].qid === "ITS-E-006" && gIt.subj[0].meta === "第 3 章 · 10 分" && gIt.subj[5].qid === "ITS-C-019" && gIt.tabTexts[0].indexOf("样本 62 条 · 新卷 62 题") !== -1 && gIt.tabTexts[1].indexOf("样本 65 条 · 新卷 56 题") !== -1, "IT 主观题 2 问答 + 4 案例（ITS-E-006…ITS-C-019），标签标注两科样本 / 新卷题数", JSON.stringify(gIt.subj));
    await shot(g, "desktop-calibration-itsms");

    await evaluate(g, "window.scrollTo(0, 0); document.querySelector('#cal-start').click()");
    await waitFor(g, "location.hash === '#/exam/run' && !!document.querySelector('#exam-timer-text') && !!document.querySelector('.exam-top-name') && document.querySelector('#exam-count').textContent.indexOf('已答 0 / 56') !== -1", "开始 IT 校准卷");
    await sleep(300);
    const gItRun = await evaluate(g, "({ top: document.querySelector('.exam-top-name').textContent, cells: document.querySelectorAll('.sheet-cell').length, s: (() => { const s = CCAA.services.getActiveSession(); return { kind: s.paperKind, no: s.paperNo, id: s.paperId, title: s.paperTitle, len: s.paper.length }; })() })");
    check(gItRun.s.kind === "calibration" && gItRun.s.no === null && gItRun.s.id === "cal-itsms" && gItRun.s.title === "历史校准卷（2024-03）" && gItRun.s.len === 56 && gItRun.cells === 56 && gItRun.top.indexOf("历史校准卷（2024-03）") !== -1, "IT 校准卷开考：cal-itsms、56 题 56 格，顶栏显示校准卷名", JSON.stringify(gItRun.s));
    await shot(g, "desktop-calibration-itsms-run", false);
    await evaluate(g, "document.querySelector('#exam-submit').click()");
    await waitFor(g, "!!document.querySelector('#exam-submit-ok')", "IT 校准卷交卷确认");
    await evaluate(g, "document.querySelector('#exam-submit-ok').click()");
    await waitFor(g, "location.hash.indexOf('#/exam/result') === 0 && !!document.querySelector('.result-title') && !!document.querySelector('#self-assess')", "IT 校准卷成绩页");
    await sleep(300);
    const gItRes = await evaluate(g, "({ title: document.querySelector('.result-title').textContent, meta: document.querySelector('.result-meta').textContent, sa: document.querySelectorAll('.sa-card').length, saIds: Array.from(document.querySelectorAll('.sa-card')).map(c => c.dataset.qid), redo: (document.querySelector('.result-actions a[data-redo]') || {}).getAttribute('href') || '' })");
    check(gItRes.title.indexOf("历史校准卷（2024-03）") !== -1 && gItRes.meta.indexOf("56 题") !== -1 && gItRes.sa === 6 && gItRes.saIds.join(",") === "ITS-E-006,ITS-E-002,ITS-C-006,ITS-C-010,ITS-C-002,ITS-C-019" && gItRes.redo === "#/calibration?subject=itsms", "IT 校准卷成绩页标注 56 题、6 张自评卡（2 问答 + 4 案例），重做回 IT 校准卷页", JSON.stringify({ title: gItRes.title, sa: gItRes.saIds }));
    await nav(g, "#/history", "document.querySelectorAll('.history-row').length === 3", "两科校准卷 + 旧版历史");
    const gHist3 = await evaluate(g, "Array.from(document.querySelectorAll('.history-row .chip-paper')).map(e => e.textContent.trim())");
    check(gHist3.length === 3 && gHist3.indexOf("历史校准卷（2024-03）") !== -1 && gHist3.indexOf("历史校准卷（2024-08）") !== -1 && gHist3.indexOf("旧版整卷") !== -1, "历史记录同时保留两科校准卷与旧版整卷，互不混淆", JSON.stringify(gHist3));
    await shot(g, "desktop-history-two-calibrations");

    check(g.errors.length === 0, "历史考点校准卷全程无未捕获异常或控制台错误", g.errors.slice(0, 4).join(" ; "));
    check(g.badResponses.length === 0, "历史考点校准卷全程无失败请求", g.badResponses.slice(0, 4).join(" ; "));
    await closePage(g);

    /* ═══════════ B. 手机端 ═══════════ */
    group("B. 手机端（390×844，DPR 3）");
    const m = await newPage({ mobile: true });
    await load(m, base + "/");
    // 汉堡菜单：展开 → 点导航 → 自动收起并高亮
    await evaluate(m, "document.querySelector('#menu-toggle').click()");
    await sleep(120);
    check(await evaluate(m, "document.querySelector('#site-header').classList.contains('menu-open') && document.querySelector('#menu-toggle').getAttribute('aria-expanded') === 'true'"), "手机端导航菜单可展开");
    await evaluate(m, "document.querySelector('#site-nav a[data-nav=\"plan\"]').click()");
    await waitFor(m, "location.hash === '#/plan' && document.querySelectorAll('.week-card').length === 16", "手机菜单跳转学习路线");
    await sleep(200);
    check(await evaluate(m, "!document.querySelector('#site-header').classList.contains('menu-open') && document.querySelector('#site-nav a[data-nav=\"plan\"]').classList.contains('active')"), "手机端点击导航后菜单自动收起并高亮");
    const routes = [
      ["home", "#/", "!!document.querySelector('#hero-cta')"],
      ["plan", "#/plan", "document.querySelectorAll('.week-card').length === 16"],
      ["learn", "#/learn/general/g1", "document.querySelectorAll('article section').length >= 4"],
      ["practice-config", "#/practice?subject=qms", "!!document.querySelector('#start-practice')"],
      ["practice-hot", "#/practice/run?mode=hot&subject=qms&count=3", "!!document.querySelector('.q-card')"],
      ["practice-drill", "#/practice/run?mode=drill&count=2", "!!document.querySelector('.q-card') && !!document.querySelector('.drill-chip')"],
      ["exam", "#/exam", "document.querySelectorAll('.paper-pick').length === 25"],
      ["exam-intro", "#/exam/intro?subject=qms", "!!document.querySelector('#exam-start')"],
      ["wrong", "#/wrong", "document.querySelector('#main').children.length > 0"],
      ["weak", "#/weak?subject=qms", "!!document.querySelector('.weak-page') && document.querySelectorAll('.weak-chapter').length >= 1"],
      ["trends", "#/trends?subject=qms&year=2024", "!!document.querySelector('.trends-page') && !!document.querySelector('.trend-summary') && document.querySelector('.trend-summary').dataset.subject === 'qms' && document.querySelector('.trend-summary').dataset.year === '2024' && document.querySelectorAll('.trend-page').length === 1 && document.querySelectorAll('.trend-variant').length === 2"],
      ["calibration", "#/calibration?subject=general", "!!document.querySelector('.calib-page') && !!document.querySelector('#cal-start') && document.querySelectorAll('#calib-item-list .calib-item').length === 62"],
      ["history", "#/history", "document.querySelector('#main').children.length > 0"],
      ["data", "#/data", "!!document.querySelector('#export-text')"]
    ];
    for (const r of routes) {
      if (r[1]) await nav(m, r[1], r[2], "手机 " + r[0]);
      else await waitFor(m, r[2], "手机 home");
      await sleep(150);
      const o = await overflowReport(m);
      check(o.scrollWidth <= o.vw + 1 && o.bodyScrollWidth <= o.vw + 1 && o.offenders.length === 0, "手机 " + r[0] + " 不横向溢出", "vw=" + o.vw + " scrollWidth=" + o.scrollWidth + " " + o.offenders.join(" ; "));
      if (r[0] === "learn") {
        const mob = await evaluate(m, "({ tocMobile: (() => { const d = document.querySelector('details.learn-toc-mobile'); return !!(d && d.offsetParent !== null); })(), tocAside: (() => { const a = document.querySelector('aside.learn-toc'); return !!(a && a.offsetParent !== null); })(), open: (() => { const d = document.querySelector('details.learn-toc-mobile'); if (!d) return false; d.querySelector('summary').click(); return d.open; })() })");
        check(mob.tocMobile && !mob.tocAside && mob.open, "手机端讲义目录折叠为可展开面板", JSON.stringify(mob));
      }
      await shot(m, "mobile-" + r[0]);
    }
    // 手机端校准卷首屏：精简重复说明，开始按钮靠前且完整可见
    await nav(m, "#/calibration?subject=general", "!!document.querySelector('#cal-start') && document.querySelectorAll('#calib-item-list .calib-item').length === 62", "手机校准卷首屏");
    await sleep(150);
    const mFirst = await evaluate(m, `(() => {
      const start = document.querySelector('#cal-start');
      const r = start.getBoundingClientRect();
      const lead = document.querySelector('.calib-page .page-head .lead');
      const eyebrow = document.querySelector('.calib-page .page-head .eyebrow');
      const desc = document.querySelector('.calib-hero-desc');
      const note = document.querySelector('.calib-start-note');
      const text = document.querySelector('#main').innerText.replace(/\\s+/g, ' ');
      return {
        top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height), w: Math.round(r.width),
        vh: window.innerHeight,
        leadShown: !!(lead && lead.offsetParent && lead.getBoundingClientRect().height > 0),
        eyebrowShown: !!(eyebrow && eyebrow.offsetParent && eyebrow.getBoundingClientRect().height > 0),
        descShown: !!(desc && desc.offsetParent && desc.getBoundingClientRect().height > 0),
        note: (note || {}).textContent || '',
        text
      };
    })()`);
    check(mFirst.leadShown === false && mFirst.descShown === false && mFirst.top <= 420 && mFirst.top >= 0 && mFirst.bottom <= mFirst.vh - 80 && mFirst.h >= 44, "手机首屏隐藏重复说明，开始按钮位于首屏靠前位置", JSON.stringify({ top: mFirst.top, bottom: mFirst.bottom, h: mFirst.h, vh: mFirst.vh, lead: mFirst.leadShown, desc: mFirst.descShown }));
    check(!/CCAA\.BANK|独立样本线|独立注册卷|独立校准卷|未标注|不推测|卷 ID|生成种子/.test(mFirst.text), "手机校准页不出现 CCAA.BANK / 独立样本线 / 独立注册卷 等面向用户的技术措辞", (mFirst.text.match(/CCAA\.BANK|独立样本线|独立注册卷|独立校准卷|未标注|不推测|卷 ID|生成种子/) || [""])[0]);
    await shot(m, "mobile-calibration-first-screen");

    // 手机端校准卷：展开算法明细、筛选逐题后仍不横向溢出
    await nav(m, "#/calibration?subject=general", "!!document.querySelector('#calib-mix-detail') && document.querySelectorAll('#calib-item-list .calib-item').length === 62", "手机校准卷");
    await evaluate(m, "document.querySelector('#calib-mix-detail summary').click(); document.querySelector('.calib-filter[data-chapter=\"g4\"]').click(); window.scrollTo(0, 0)");
    await sleep(200);
    const mCal = await evaluate(m, "({ mixOpen: document.querySelector('#calib-mix-detail').open, mixRows: document.querySelectorAll('#calib-mix-detail .calib-mix-table tbody tr').length, visible: Array.from(document.querySelectorAll('#calib-item-list .calib-item')).filter(e => !e.hidden).length, count: document.querySelector('#calib-items-count').textContent, tableW: Math.round(document.querySelector('.calib-compare-table').getBoundingClientRect().width), mixW: Math.round(document.querySelector('.calib-mix-table').getBoundingClientRect().width) })");
    const mCalO = await overflowReport(m);
    check(mCal.mixOpen && mCal.mixRows === 8 && mCal.visible === 14 && mCal.count === "显示 14 / 62 条" && mCalO.scrollWidth <= mCalO.vw + 1 && mCalO.bodyScrollWidth <= mCalO.vw + 1 && mCalO.offenders.length === 0, "手机端校准卷：展开混合明细（8 行）并筛选第 4 章（14 条）后仍不横向溢出", JSON.stringify({ cal: mCal, offenders: mCalO.offenders }));
    await shot(m, "mobile-calibration-open");
    await nav(m, "#/", "!!document.querySelector('#hero-cta')", "手机校准卷后回首页");

    // 手机端历年考情：筛选计数、溢出与跳转
    await nav(m, "#/trends?subject=isms", "!!document.querySelector('.trends-page') && !!document.querySelector('.trend-summary') && document.querySelector('.trend-summary').dataset.subject === 'isms' && document.querySelectorAll('.trend-theme').length === 6", "手机 trends 信息安全");
    await sleep(150);
    const mTrends = await evaluate(m, "({ stats: Array.from(document.querySelectorAll('.trend-stats .wm-val')).map(e => e.textContent), themes: document.querySelectorAll('.trend-theme').length, pages: document.querySelectorAll('.trend-page').length, variants: document.querySelectorAll('.trend-variant').length, outline: (document.querySelector('.trend-outline-chips') || {}).textContent || '', tabs: Array.from(document.querySelectorAll('.trend-tab')).map(e => e.dataset.subject).join(',') })");
    check(mTrends.stats.join("|") === "30 题|3 / 17 页|23 个|6 个" && mTrends.themes === 6 && mTrends.pages === 3 && mTrends.variants === 2 && /CCAA-TR-110-02:2026/.test(mTrends.outline) && /2026-03-06/.test(mTrends.outline) && mTrends.tabs === "general,itsms,qms,mgmt,isms", "手机端信息安全：30 条样本 / 3 / 17 页 / 23 个主题 / 6 个重复主题，大纲编号与实施日正确", JSON.stringify(mTrends));
    await shot(m, "mobile-trends-isms");

    // 手机点科目 → 管认基础 → 再点 2024 年
    await evaluate(m, "document.querySelector('.trend-tab[data-subject=\"mgmt\"]').click()");
    await waitFor(m, "location.hash === '#/trends?subject=mgmt' && document.querySelector('.trend-summary').dataset.subject === 'mgmt' && document.querySelectorAll('.trend-theme').length === 8", "手机切换管认基础");
    await sleep(160);
    const mMgmt = await evaluate(m, "Array.from(document.querySelectorAll('.trend-stats .wm-val')).map(e => e.textContent).join('|')");
    check(mMgmt === "30 题|3 / 8 页|21 个|8 个", "手机端切换管认基础：30 条样本 / 3 / 8 页 / 21 个主题 / 8 个重复主题", mMgmt);
    const mSpec = await evaluate(m, "({ subject: document.querySelector('#trend-exam-spec').dataset.subject, types: Array.from(document.querySelectorAll('#trend-exam-spec .trend-spec-table tbody tr th')).map(e => e.textContent).join(','), foot: Array.from(document.querySelectorAll('#trend-exam-spec .trend-spec-table tfoot tr > *')).map(e => e.textContent.trim()).join('/') })");
    check(mSpec.subject === "mgmt" && mSpec.types === "单项选择题,多项选择题,问答题,综合应用题" && mSpec.foot === "合计/48 题/—/100 分", "手机端管认基础题型表随科目切换（含综合应用题 1×20，无判断题，合计 100 分）", JSON.stringify(mSpec));
    await evaluate(m, "document.querySelector('.trend-year[data-year=\"2024\"]').click()");
    await waitFor(m, "location.hash === '#/trends?subject=mgmt&year=2024' && document.querySelector('.trend-summary').dataset.year === '2024' && document.querySelectorAll('.trend-theme').length === 1", "手机切到 2024 年");
    await sleep(170);
    const mTrends24 = await evaluate(m, "({ stats: Array.from(document.querySelectorAll('.trend-stats .wm-val')).map(e => e.textContent), name: (document.querySelector('.trend-theme-name') || {}).textContent || '', count: (document.querySelector('.trend-count') || {}).textContent || '', pages: Array.from(document.querySelectorAll('.trend-page')).map(p => p.dataset.page).join(','), srcs: Array.from(document.querySelectorAll('.trend-src')).map(a => a.textContent.replace(/\\s+/g, ' ').trim() + '->' + a.getAttribute('href')).join(' | ') })");
    check(mTrends24.stats.join("|") === "10 题|1 / 8 页|9 个|1 个" && mTrends24.name === "审核方案监视与评审" && mTrends24.count === "出现 2 次 · 覆盖 1 页" && mTrends24.pages === "2271" && mTrends24.srcs === "2024 年 03 月 · 第 3 题->https://www.ccaaiso.cn/exam/2271.html | 2024 年 03 月 · 第 9 题->https://www.ccaaiso.cn/exam/2271.html", "手机端按年份筛选：管认基础 2024 年 10 条样本 / 1 / 8 页 / 1 个重复主题（2271 资料 2024 年 03 月第 3、9 题）", JSON.stringify(mTrends24));
    const mTrendsOverflow = await overflowReport(m);
    check(mTrendsOverflow.scrollWidth <= mTrendsOverflow.vw + 1 && mTrendsOverflow.bodyScrollWidth <= mTrendsOverflow.vw + 1 && mTrendsOverflow.offenders.length === 0, "手机 trends 筛选到 2024 年后不横向溢出", "vw=" + mTrendsOverflow.vw + " scrollWidth=" + mTrendsOverflow.scrollWidth + " " + mTrendsOverflow.offenders.join(" ; "));
    await shot(m, "mobile-trends-mgmt-2024");

    // 手机端变式卡作答后不溢出
    await evaluate(m, "document.querySelector('#variant-tv-mgt-1 .trend-opt[data-idx=\"1\"]').click()");
    await sleep(110);
    await evaluate(m, "document.querySelector('#variant-tv-mgt-1 .trend-vsubmit').click()");
    await sleep(160);
    const mVar = await evaluate(m, "({ state: document.querySelector('#variant-tv-mgt-1').dataset.state, fb: /回答正确/.test((document.querySelector('#variant-tv-mgt-1 .trend-vresult') || {}).innerText || ''), exp: !!(document.querySelector('#variant-tv-mgt-1 .trend-vexp') || {}).textContent })");
    check(mVar.state === "correct" && mVar.fb && mVar.exp, "手机端原创变式可点选、提交并显示解析", JSON.stringify(mVar));
    const mVarOverflow = await overflowReport(m);
    check(mVarOverflow.scrollWidth <= mVarOverflow.vw + 1 && mVarOverflow.bodyScrollWidth <= mVarOverflow.vw + 1 && mVarOverflow.offenders.length === 0, "手机 trends 变式卡提交解析后不横向溢出", "vw=" + mVarOverflow.vw + " scrollWidth=" + mVarOverflow.scrollWidth + " " + mVarOverflow.offenders.join(" ; "));
    await shot(m, "mobile-trends-mgmt-2024-variant");

    // 手机端跳转：对应讲义 + 相关章节原创练习
    await evaluate(m, "document.querySelector('.trend-learn').click()");
    await waitFor(m, "location.hash === '#/learn/mgmt/m6' && document.querySelectorAll('.learn-article section').length >= 4", "手机 trends 讲义跳转");
    check(true, "手机端「回读对应讲义」跳到 #/learn/mgmt/m6");
    await nav(m, "#/trends?subject=mgmt&year=2024", "!!document.querySelector('.trend-summary') && document.querySelector('.trend-summary').dataset.subject === 'mgmt' && document.querySelector('.trend-summary').dataset.year === '2024' && !!document.querySelector('.trend-practice')", "手机返回 trends 2024");
    const mPracticeText = await evaluate(m, "document.querySelector('.trend-practice').textContent.replace(/\\s+/g, ' ').trim()");
    await evaluate(m, "document.querySelector('.trend-practice').click()");
    await waitFor(m, "location.hash.indexOf('#/practice/run') === 0 && !!document.querySelector('.q-card')", "手机 trends 相关章节原创练习跳转");
    await sleep(200);
    const mRun = await evaluate(m, "({ hash: location.hash, sub: (document.querySelector('.run-sub') || {}).innerText.replace(/\\s+/g, ' '), title: (document.querySelector('.run-title') || {}).textContent || '', q: document.querySelectorAll('.q-card').length })");
    check(mPracticeText === "相关章节原创练习 · 2 题" && /mode=ids/.test(mRun.hash) && /subject=mgmt/.test(mRun.hash) && decodeURIComponent(mRun.hash.split("ids=")[1] || "").split(",").join(",") === "MGT-S-108,MGT-M-010" && /单题重练/.test(mRun.title) && /共 2 题/.test(mRun.sub) && mRun.q === 1, "手机端重复考点跳到本站相关章节原创练习（按钮「相关章节原创练习 · 2 题」，MGT-S-108 / MGT-M-010 共 2 题）", mPracticeText + " | " + mRun.hash + " | " + mRun.title + " | " + mRun.sub);

    // 手机模考进行中
    await nav(m, "#/exam/intro?subject=qms", "!!document.querySelector('#exam-start')", "手机考前说明");
    await evaluate(m, "document.querySelector('#exam-start').click()");
    await waitFor(m, "location.hash.indexOf('#/exam/run') === 0 && !!document.querySelector('#exam-timer-text')", "手机进入考试");
    await sleep(400);
    check(await evaluate(m, "!!document.querySelector('.exam-sheet-btn') && !!document.querySelector('.exam-side')"), "手机答题卡以抽屉方式提供");
    const mo = await overflowReport(m);
    check(mo.scrollWidth <= mo.vw + 1, "手机考试页不横向溢出", "vw=" + mo.vw + " scrollWidth=" + mo.scrollWidth + " " + mo.offenders.join(" ; "));
    await shot(m, "mobile-exam-run", false);
    // 退出确认：回到首页再离开
    await nav(m, "#/", "!!document.querySelector('#hero-cta')", "手机回到首页");
    check((await evaluate(m, "document.querySelector('#hero-cta').textContent")).indexOf("继续未完成的考试") !== -1, "首页提示继续未完成的考试");
    // 模拟超时：把本机会话的 endAt 改到过去，刷新后应自动交卷并可在首页看到提示
    const mutated = await evaluate(m, `(() => {
      const key = "ccaa-study:v1:session";
      const s = JSON.parse(localStorage.getItem(key));
      s.endAt = Date.now() - 1500;
      localStorage.setItem(key, JSON.stringify(s));
      return { id: s.id, subject: s.subject };
    })()`);
    check(!!mutated.id, "已把进行中的考试改为超时状态");
    await m.cdp.send("Page.reload");
    await waitFor(m, "document.querySelector('#main') && document.querySelector('#main').innerText.indexOf('超时自动交卷') !== -1", "超时自动交卷提示", 10000);
    const noticeText = await evaluate(m, "document.querySelector('#main').innerText.replace(/\\s+/g, ' ')");
    check(noticeText.indexOf("上一场模拟考试已超时自动交卷") !== -1, "超时后刷新自动交卷并在首页提示");
    check(await evaluate(m, "localStorage.getItem('ccaa-study:v1:session') === null"), "超时自动交卷后清除进行中会话", "");
    await evaluate(m, "document.querySelector('.notice a.btn').click()");
    await waitFor(m, "location.hash.indexOf('#/exam/result?id=') === 0 && !!document.querySelector('.result-meta')", "超时成绩页");
    await sleep(250);
    const autoMeta = await evaluate(m, "({ meta: document.querySelector('.result-meta').innerText, verdict: document.querySelector('.result-verdict').innerText.replace(/\\s+/g,' '), sa: document.querySelectorAll('.sa-card').length, review: document.querySelectorAll('.review-q').length })");
    check(autoMeta.meta.indexOf("超时自动交卷") !== -1, "成绩页标注「超时自动交卷」", autoMeta.meta);
    check(/待自评/.test(autoMeta.verdict), "超时交卷后主观题待自评、不判合格", autoMeta.verdict);
    check(autoMeta.sa > 0 && autoMeta.review > 0, "自动交卷后仍可逐题自评与复盘", JSON.stringify({ sa: autoMeta.sa, review: autoMeta.review }));
    const wrongAuto = await evaluate(m, "JSON.parse(localStorage.getItem('ccaa-study:v1:wrong') || '{}')");
    check(Object.keys(wrongAuto).some(id => wrongAuto[id].reason === "exam-auto"), "超时未答的客观题进入错题本（原因 exam-auto）");
    await shot(m, "mobile-exam-result-auto", false);
    check(m.errors.length === 0, "手机端全程无未捕获异常", m.errors.slice(0, 4).join(" ; "));
    await closePage(m);

    /* ═══════════ B2. 375 窄屏验收 ═══════════ */
    group("B2. 375×812 窄屏验收");
    const n = await newPage({ mobile: true, width: 375, height: 812, dpr: 2 });
    await load(n, base + "/");
    check((await evaluate(n, "window.innerWidth")) === 375, "窄屏验收视口为 375 宽");
    const narrowHome = await evaluate(n, `(() => {
      const tc = document.querySelector('.today-card');
      const art = document.querySelector('.today-card .today-art');
      const cta = document.querySelector('#hero-cta');
      const r = cta ? cta.getBoundingClientRect() : null;
      const courses = document.querySelector('.courses-card');
      const tools = Array.from(document.querySelectorAll('.header-tools a.header-tool')).map(a => { const b = a.getBoundingClientRect(); return { href: a.getAttribute('href'), w: Math.round(b.width), h: Math.round(b.height) }; });
      return {
        artShown: !!(art && art.getBoundingClientRect().height >= 80),
        ctaW: r ? Math.round(r.width) : 0, ctaH: r ? Math.round(r.height) : 0,
        courseTop: courses ? Math.round(courses.getBoundingClientRect().top) : -1,
        courseVisible: !!(courses && courses.getBoundingClientRect().top < 812),
        tools
      };
    })()`);
    check(narrowHome.artShown, "375 宽保留今日卡风景缩景层次", JSON.stringify(narrowHome));
    check(narrowHome.ctaW >= 140 && narrowHome.ctaH >= 40 && narrowHome.ctaH <= 52, "375 宽主按钮尺寸正常未被挤压", JSON.stringify({ w: narrowHome.ctaW, h: narrowHome.ctaH }));
    check(narrowHome.courseVisible, "375 宽首屏可见五科课程清单", "课程卡顶部 y=" + narrowHome.courseTop);
    check(narrowHome.tools.length === 2 && narrowHome.tools.every(t => t.w >= 30 && t.h >= 30), "375 宽顶栏备份与考试记录入口可点", JSON.stringify(narrowHome.tools));
    const nHomeOverflow = await overflowReport(n);
    check(nHomeOverflow.scrollWidth <= nHomeOverflow.vw + 1 && nHomeOverflow.offenders.length === 0, "375 宽首页不横向溢出", JSON.stringify(nHomeOverflow));
    await shot(n, "narrow375-home");
    await nav(n, "#/learn/general/g1", "document.querySelectorAll('article section').length >= 4", "375 讲义页");
    const nLearn = await evaluate(n, "({ details: (() => { const d = document.querySelector('details.learn-toc-mobile'); return !!(d && d.offsetParent !== null); })(), tocW: (() => { const d = document.querySelector('details.learn-toc-mobile'); return d ? Math.round(d.getBoundingClientRect().width) : 0; })(), widest: Math.max(...Array.from(document.querySelectorAll('.learn-body .btn')).map(b => Math.round(b.getBoundingClientRect().width))) })");
    check(nLearn.details && nLearn.tocW > 280 && nLearn.widest <= 375 - 32, "375 宽讲义目录折叠、正文与按钮不挤压", JSON.stringify(nLearn));
    const nLearnOverflow = await overflowReport(n);
    check(nLearnOverflow.scrollWidth <= nLearnOverflow.vw + 1 && nLearnOverflow.offenders.length === 0, "375 宽讲义页不横向溢出", JSON.stringify(nLearnOverflow));
    await shot(n, "narrow375-learn");
    const narrowRoutes = [
      ["plan", "#/plan", "document.querySelectorAll('.week-card').length === 16"],
      ["practice", "#/practice?subject=general", "!!document.querySelector('#start-practice')"],
      ["practice-run", "#/practice/run?mode=smart&subject=general&count=3", "!!document.querySelector('.q-card')"],
      ["exam-intro", "#/exam/intro?subject=general", "!!document.querySelector('#exam-start')"],
      ["exam-papers", "#/exam", "document.querySelectorAll('.paper-pick').length === 25"],
      ["wrong", "#/wrong", "document.querySelector('#main').children.length > 0"],
      ["weak", "#/weak?subject=qms", "!!document.querySelector('.weak-page') && document.querySelectorAll('.weak-chapter').length >= 1"],
      ["weak-focus", "#/weak?subject=qms&chapter=q1", "document.querySelectorAll('.weak-chapter').length === 1 && !!document.querySelector('.weak-case')"],
      ["trends", "#/trends?subject=qms&year=2024", "!!document.querySelector('.trends-page') && !!document.querySelector('.trend-summary') && document.querySelector('.trend-summary').dataset.year === '2024' && !!document.querySelector('.trend-variant')"],
      ["calibration", "#/calibration?subject=general", "!!document.querySelector('.calib-page') && !!document.querySelector('#cal-start') && document.querySelectorAll('#calib-item-list .calib-item').length === 62"],
      ["data", "#/data", "!!document.querySelector('#export-text')"]
    ];
    for (const r of narrowRoutes) {
      await nav(n, r[1], r[2], "375 " + r[0]);
      await sleep(140);
      const o = await overflowReport(n);
      check(o.scrollWidth <= o.vw + 1 && o.bodyScrollWidth <= o.vw + 1 && o.offenders.length === 0, "375 宽 " + r[0] + " 不横向溢出", "vw=" + o.vw + " scrollWidth=" + o.scrollWidth + " " + o.offenders.join(" ; "));
      if (r[0] === "calibration") {
        const nStart = await evaluate(n, "(() => { const q = document.querySelector('#cal-start').getBoundingClientRect(); return { top: Math.round(q.top), bottom: Math.round(q.bottom), h: Math.round(q.height), vh: window.innerHeight }; })()");
        check(nStart.top <= 440 && nStart.top >= 0 && nStart.bottom <= nStart.vh - 80 && nStart.h >= 44, "375 宽校准卷开始按钮位于首屏靠前位置且完整可见", JSON.stringify(nStart));
      }
      await shot(n, "narrow375-" + r[0]);
    }
    check(n.errors.length === 0, "375 窄屏全程无未捕获异常", n.errors.slice(0, 4).join(" ; "));
    await closePage(n);

    /* ═══════════ C. 禁用本地存储 ═══════════ */
    group("C. 存储被禁用（window.localStorage getter 抛错）不白屏");
    const blockScript = `Object.defineProperty(window, "localStorage", { configurable: true, get: function () { throw new Error("SecurityError: localStorage disabled for test"); } });`;
    const c = await newPage({ script: blockScript });
    await load(c, base + "/");
    check(await evaluate(c, "!!document.querySelector('#hero-cta')"), "首页正常渲染（未白屏）");
    check(await evaluate(c, "!!window.CCAA && !!CCAA.store && CCAA.store.isPersistent() === false"), "退回内存存储并标记非持久");
    await waitFor(c, "document.querySelector('#toast-root') && document.querySelector('#toast-root').innerText.indexOf('本地存储') !== -1", "禁用存储提示 toast");
    check(true, "出现“学习记录仅在本次打开期间有效”的提示");
    await evaluate(c, "document.querySelector('#hero-cta').click()");
    await waitFor(c, "location.hash.indexOf('#/learn/') === 0 && document.querySelector('#main').children.length > 0", "禁用存储时仍可进入学习页");
    check(true, "禁用存储时路由与学习页可用");
    // 内存模式下完成一次作答（验证 services 在内存 store 下工作）
    await nav(c, "#/practice/run?mode=smart&subject=general&count=3", "!!document.querySelector('.q-card')", "禁用存储时进入练习");
    await answerPracticeQuestion(c);
    await waitFor(c, "!!document.querySelector('.feedback')", "禁用存储时作答反馈");
    check(true, "内存模式下练习作答正常");
    await nav(c, "#/calibration?subject=general", "!!document.querySelector('#cal-start') && document.querySelectorAll('#calib-item-list .calib-item').length === 62", "禁用存储时校准页");
    check(await evaluate(c, "!!document.querySelector('#cal-start') && !document.querySelector('#cal-start').disabled && document.querySelectorAll('.calib-item').length === 62"), "禁用存储时校准页完整渲染 62 条归类并可开考");
    await evaluate(c, "document.querySelector('#cal-start').click()");
    await waitFor(c, "location.hash === '#/exam/run' && !!document.querySelector('#exam-timer-text') && document.querySelector('#exam-count').textContent.indexOf('已答 0 / 62') !== -1", "禁用存储时开始校准卷");
    check(await evaluate(c, "CCAA.services.getActiveSession().paperKind === 'calibration' && document.querySelectorAll('.sheet-cell').length === 62"), "内存模式下校准卷仍可开考（62 题答题卡）");
    await nav(c, "#/data", "!!document.querySelector('#export-text')", "禁用存储时数据页");
    const cText = await evaluate(c, "document.querySelector('#main').innerText.replace(/\\s+/g, ' ')");
    check(/未启用|不可用|仅.*本次|内存|无法持久/.test(cText), "数据页提示当前无法持久保存", cText.slice(0, 120));
    check(c.errors.length === 0, "禁用存储时无未捕获异常", c.errors.slice(0, 4).join(" ; "));
    await closePage(c);

    /* ═══════════ D. GitHub Pages 子路径 ═══════════ */
    group("D. GitHub Pages 子路径 /ccaa-study/");
    const sp = await newPage();
    await load(sp, base + "/ccaa-study/");
    check(await evaluate(sp, "!!document.querySelector('#hero-cta')"), "子路径下首页正常渲染");
    const cssOk = await evaluate(sp, `(() => {
      const sheets = Array.from(document.styleSheets);
      const s = sheets.filter(x => x.href && x.href.indexOf('/ccaa-study/assets/css/style.css') !== -1)[0];
      let rules = 0; try { rules = s ? s.cssRules.length : 0; } catch (e) { rules = -1; }
      const btn = document.querySelector('#hero-cta');
      const bg = btn ? getComputedStyle(btn).backgroundImage + getComputedStyle(btn).backgroundColor : '';
      return { sheets: sheets.length, rules, bg: bg.slice(0, 80), href: s ? s.href : '' };
    })()`);
    check(cssOk.rules > 100 && /rgb|gradient/.test(cssOk.bg), "子路径下样式表加载并生效", JSON.stringify(cssOk));
    await nav(sp, "#/plan", "document.querySelectorAll('.week-card').length === 16", "子路径学习路线");
    check(true, "子路径下 hash 路由正常");
    await nav(sp, "#/exam", "document.querySelector('#main').innerText.indexOf('模拟') !== -1", "子路径模考页");
    check((await evaluate(sp, "document.querySelectorAll('.subject-card, .exam-subject, #main .card').length >= 5")), "子路径下模考选科卡片完整");
    await nav(sp, "#/calibration?subject=general", "!!document.querySelector('.calib-page') && !!document.querySelector('#cal-start')", "子路径校准页");
    const spCal = await evaluate(sp, "({ n: document.querySelectorAll('#calib-item-list .calib-item').length, hero: (document.querySelector('.calib-hero-title') || {}).textContent || '', href: (document.querySelector('.calib-source-link') || {}).getAttribute('href') || '', learn: (document.querySelector('#calib-item-list .calib-learn') || {}).getAttribute('href') || '' })");
    check(spCal.n === 62 && spCal.hero === "历史校准卷（2024-08）" && spCal.href === "https://m.163.com/dy/article/JA77LKQS0518VDS4.html" && spCal.learn === "#/learn/general/g3", "子路径下校准卷页完整渲染（62 条、来源外链、hash 相对路由）", JSON.stringify(spCal));
    await shot(sp, "subpath-calibration", false);
    check(sp.errors.length === 0, "子路径下无未捕获异常", sp.errors.slice(0, 4).join(" ; "));
    check(sp.badResponses.length === 0, "子路径下无 404 / 失败请求", sp.badResponses.slice(0, 4).join(" ; "));
    await closePage(sp);
  } finally {
    try { chrome.kill("SIGKILL"); } catch (e) { /* 忽略 */ }
    server.close();
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* 忽略 */ }
  }

  const pass = results.filter((r) => r.ok).length;
  const fail = results.length - pass;
  console.log("\n══ 浏览器冒烟验收：" + pass + "/" + results.length + " 通过，" + fail + " 失败 ══");
  console.log("截图目录：" + SHOTS);
  if (fail > 0) {
    console.log("失败项：");
    results.filter((r) => !r.ok).forEach((r) => console.log("  ✗ [" + r.group + "] " + r.label + (r.detail ? " — " + r.detail : "")));
    process.exitCode = 1;
  }
}

main().catch((err) => { console.error("冒烟验收中断：" + (err && err.stack ? err.stack : err)); try { server.close(); } catch (e) { /* 忽略 */ } process.exit(1); });
