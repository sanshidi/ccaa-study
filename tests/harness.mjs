/*
 * 研习室 · CCAA 五科备考站 —— 测试基础工具（零依赖）
 * 提供：脚本沙箱加载、极简断言与用例运行器。
 * 用法：import { loadCCAA, suite } from "./harness.mjs";
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function readText(rel) {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

export function exists(rel) {
  return fs.existsSync(path.join(ROOT, rel));
}

/**
 * 在独立 vm 上下文中按顺序执行项目脚本（普通 <script> 风格，IIFE 挂 globalThis.CCAA）。
 * 每个上下文彼此隔离，不会污染 Node 全局。
 */
export function loadCCAA(files, extraGlobals) {
  const sandbox = Object.assign({ console: console }, extraGlobals || {});
  vm.createContext(sandbox);
  sandbox.window = sandbox;
  for (const rel of files) {
    const code = readText(rel);
    vm.runInContext(code, sandbox, { filename: rel });
  }
  return sandbox;
}

/* ───────────── 断言 ───────────── */
export class AssertionError extends Error {}

export const assert = {
  ok(value, msg) {
    if (!value) throw new AssertionError(msg || "期望为真，实际为假");
  },
  equal(actual, expected, msg) {
    if (actual !== expected) {
      throw new AssertionError((msg ? msg + "：" : "") + "期望 " + JSON.stringify(expected) + "，实际 " + JSON.stringify(actual));
    }
  },
  notEqual(actual, expected, msg) {
    if (actual === expected) {
      throw new AssertionError((msg ? msg + "：" : "") + "期望不等于 " + JSON.stringify(expected));
    }
  },
  deepEqual(actual, expected, msg) {
    const a = JSON.stringify(actual);
    const b = JSON.stringify(expected);
    if (a !== b) throw new AssertionError((msg ? msg + "：" : "") + "期望 " + b + "，实际 " + a);
  },
  includes(haystack, needle, msg) {
    if (String(haystack).indexOf(needle) === -1) {
      throw new AssertionError((msg ? msg + "：" : "") + "期望包含 " + JSON.stringify(needle) + "，实际 " + JSON.stringify(String(haystack).slice(0, 120)));
    }
  },
  throws(fn, re, msg) {
    let err = null;
    try { fn(); } catch (e) { err = e; }
    if (!err) throw new AssertionError((msg ? msg + "：" : "") + "期望抛出错误，但没有抛出");
    if (re && !re.test(String(err.message))) {
      throw new AssertionError((msg ? msg + "：" : "") + "错误信息不匹配 " + re + "，实际 " + err.message);
    }
    return err;
  }
};

/* ───────────── 用例运行器 ───────────── */
export function suite(name) {
  const cases = [];
  return {
    test(title, fn) { cases.push({ title, fn }); return this; },
    run() {
      let pass = 0;
      const failures = [];
      for (const c of cases) {
        try {
          c.fn();
          pass += 1;
        } catch (e) {
          failures.push({ title: c.title, error: e });
        }
      }
      console.log("\n■ " + name + "  " + pass + "/" + cases.length + " 通过");
      for (const f of failures) {
        console.log("  ✗ " + f.title + "\n    " + (f.error && f.error.name === "AssertionError" ? f.error.message : (f.error && f.error.stack ? f.error.stack.split("\n").slice(0, 4).join("\n    ") : String(f.error))));
      }
      return { name, total: cases.length, pass, fail: failures.length, failures };
    }
  };
}

export function finish(results) {
  const total = results.reduce((a, r) => a + r.total, 0);
  const pass = results.reduce((a, r) => a + r.pass, 0);
  const fail = total - pass;
  console.log("\n══ 合计：" + pass + "/" + total + " 通过，" + fail + " 失败 ══");
  if (fail > 0) process.exitCode = 1;
  return fail === 0;
}
