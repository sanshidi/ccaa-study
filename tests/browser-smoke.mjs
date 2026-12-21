#!/usr/bin/env node
/*
 * 研习室 · CCAA 五科备考站 —— 浏览器冒烟验收（零依赖，Node 22+，通过 CDP 驱动本机 Chrome）
 * 运行：node tests/browser-smoke.mjs [--shots <目录>]
 * 需要本机安装 Google Chrome；找不到时打印“跳过”并以 0 退出。
 * 检查内容：
 *   - 桌面端（1280×900）：首页 / 学习路线 / 学习页 / 专项练习 / 模考开考→作答→标记→交卷→自评 / 错题本 / 历史 / 数据页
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
    check(homeNew.quickLinks === 5, "右侧含复盘与快捷操作入口（5 项，含薄弱分析）", String(homeNew.quickLinks));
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

    // 专项练习：开始并作答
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
    check(eHome.n === 5 && eHome.links.some(l => l.href === "#/weak" && l.text.indexOf("薄弱分析") !== -1), "首页快捷区 5 项且含「薄弱分析」入口", JSON.stringify(eHome.links));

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
      ["data", "#/data", "!!document.querySelector('#export-text')"]
    ];
    for (const r of narrowRoutes) {
      await nav(n, r[1], r[2], "375 " + r[0]);
      await sleep(140);
      const o = await overflowReport(n);
      check(o.scrollWidth <= o.vw + 1 && o.bodyScrollWidth <= o.vw + 1 && o.offenders.length === 0, "375 宽 " + r[0] + " 不横向溢出", "vw=" + o.vw + " scrollWidth=" + o.scrollWidth + " " + o.offenders.join(" ; "));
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
    await shot(sp, "subpath-home", false);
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
