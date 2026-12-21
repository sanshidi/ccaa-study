/* 研习室 · 数据备份与恢复（导出 / 校验导入 / 撤销 / 清空） + 404 视图 */
(function () {
  "use strict";
  const CCAA = (globalThis.CCAA = globalThis.CCAA || {});
  const ui = CCAA.ui;
  const h = ui.h;
  const icon = ui.icon;
  const E = CCAA.engine;
  CCAA.views = CCAA.views || {};

  const MAX_BYTES = 2 * 1024 * 1024;

  function exportFileName(now) {
    const d = new Date(now);
    const p = function (n) { return String(n).padStart(2, "0"); };
    return "ccaa-study-backup-" + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes()) + ".json";
  }

  CCAA.views.data = function (ctx) {
    const svc = CCAA.services;
    const backup = svc.backupInfo();
    const stats = svc.getStats();
    const exams = svc.getExams();
    const activity = svc.getActivity();
    const weeksDone = svc.completedWeeks().length;

    const frag = h("div", { class: "page data-page" },
      ui.pageHead({
        eyebrow: "数据备份与恢复",
        title: "你的学习数据，只属于这台设备",
        desc: "没有账号、没有服务器、没有追踪。进度、错题、收藏与考试记录都保存在本机浏览器的 localStorage 中；换设备或清理浏览器前，请先导出 JSON 备份。",
        actions: [ui.linkBtn("#/history", "考试记录", "btn-ghost", "list")]
      })
    );

    /* 当前状态 */
    frag.appendChild(h("section", { class: "card card-pad status-card" },
      h("div", { class: "section-head" },
        h("div", {}, h("p", { class: "eyebrow", text: "本地存储状态" }), h("h2", { class: "section-title", text: svc.isPersistent() ? "本地存储可用" : "本地存储不可用（仅本次会话有效）" })),
        h("span", { class: "pill " + (svc.isPersistent() ? "pill-pass" : "pill-pending") }, icon(svc.isPersistent() ? "check-circle" : "alert", 14), h("span", { text: svc.isPersistent() ? "已持久化" : "临时内存" }))
      ),
      !svc.isPersistent()
        ? h("p", { class: "status-warn" }, icon("alert", 16), h("span", { text: "浏览器禁用了本地存储（或处于无痕模式）。关闭页面后本次学习记录会丢失，请保持页面打开或换用普通窗口。" }))
        : null,
      h("dl", { class: "stat-grid" },
        h("div", {}, h("dt", { text: "已完成周数" }), h("dd", { text: weeksDone + " / 16" })),
        h("div", {}, h("dt", { text: "错题" }), h("dd", { text: svc.wrongCount() + " 题" })),
        h("div", {}, h("dt", { text: "收藏" }), h("dd", { text: svc.favCount() + " 题" })),
        h("div", {}, h("dt", { text: "有作答记录的题" }), h("dd", { text: Object.keys(stats).length + " 题" })),
        h("div", {}, h("dt", { text: "考试记录" }), h("dd", { text: exams.length + " 场" })),
        h("div", {}, h("dt", { text: "练习记录" }), h("dd", { text: activity.length + " 条" }))
      ),
      h("p", { class: "muted-text", text: "命名空间：" + (CCAA.store ? CCAA.store.prefix + "*" : "ccaa-study:v1:*") + " · 数据版本 schema " + (CCAA.store ? CCAA.store.schema : 1) + "。导出不包含进行中的考试状态与导入快照。" })
    ));

    /* 导入前快照（可撤销） */
    if (backup) {
      frag.appendChild(h("div", { class: "notice notice-warn backup-notice" },
        h("span", { class: "notice-icon" }, icon("undo", 20)),
        h("div", { class: "notice-main" },
          h("strong", { text: "有一份导入前的数据快照" }),
          h("span", { text: "记录于 " + E.formatDateTime(backup.at) + "（错题 " + backup.wrong + " · 收藏 " + backup.fav + " · 考试记录 " + backup.exams + "）。如果刚才的导入不是你想要的结果，可以撤销。" })
        ),
        h("button", { type: "button", class: "btn btn-soft btn-sm", onclick: function () {
          ui.confirm({
            title: "撤销导入，恢复导入前的数据？",
            body: h("p", { text: "当前本地数据将被替换为 " + E.formatDateTime(backup.at) + " 的快照，撤销后无法再次恢复当前数据。" }),
            confirmLabel: "撤销导入", cancelLabel: "保留当前数据", danger: true
          }).then(function (yes) {
            if (!yes) return;
            if (svc.undoImport()) { ui.toast("已恢复导入前的数据", "ok"); ctx.rerender(); }
            else ui.toast("没有可用的快照", "warn");
          });
        } }, icon("undo", 15), h("span", { text: "撤销导入" }))
      ));
    }

    /* 导出 */
    const exportArea = h("textarea", { class: "code-area", id: "export-text", readonly: true, rows: 8, spellcheck: false, "aria-label": "导出的备份 JSON", placeholder: "点击「生成备份」后，这里会出现 JSON 文本，可复制或下载。" });
    const exportCard = h("section", { class: "card card-pad data-card" },
      h("div", { class: "section-head" },
        h("div", {}, h("p", { class: "eyebrow", text: "导出备份" }), h("h2", { class: "section-title", text: "把学习记录收进一个 JSON 文件" }))
      ),
      h("p", { class: "muted-text", text: "备份包含：学习进度、错题本、收藏、答题统计、考试记录（含原答案与自评）、练习记录。文件只保存在你选择的下载位置。" }),
      h("div", { class: "data-actions" },
        h("button", { type: "button", class: "btn btn-primary", id: "export-download", onclick: function () {
          try {
            const text = svc.exportText();
            exportArea.value = text;
            const blob = new Blob([text], { type: "application/json;charset=utf-8" });
            const url = URL.createObjectURL(blob);
            const a = h("a", { href: url, download: exportFileName(Date.now()) });
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
            ui.toast("已生成备份文件并开始下载", "ok");
          } catch (err) {
            ui.toast("生成备份失败，请重试", "error");
          }
        } }, icon("download", 17), h("span", { text: "生成并下载备份" })),
        h("button", { type: "button", class: "btn btn-ghost", id: "export-copy", onclick: function () {
          let text;
          try { text = svc.exportText(); exportArea.value = text; } catch (err) { ui.toast("生成备份失败，请重试", "error"); return; }
          const done = function () { ui.toast("备份文本已复制到剪贴板", "ok"); };
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(done, function () { exportArea.select(); ui.toast("已选中文本，请按 Ctrl/⌘ + C 复制", "info"); });
          } else {
            exportArea.focus(); exportArea.select();
            try { document.execCommand("copy"); done(); } catch (err2) { ui.toast("已选中文本，请按 Ctrl/⌘ + C 复制", "info"); }
          }
        } }, icon("copy", 17), h("span", { text: "复制备份文本" }))
      ),
      exportArea
    );
    frag.appendChild(exportCard);

    /* 导入 */
    const fileInput = h("input", { type: "file", id: "import-file", accept: ".json,application/json", class: "visually-hidden" });
    const importArea = h("textarea", { class: "code-area", id: "import-text", rows: 7, spellcheck: false, "aria-label": "粘贴备份 JSON", placeholder: "选择备份文件，或把备份 JSON 粘贴到这里，然后点「校验备份」。" });
    const resultHost = h("div", { class: "import-result", id: "import-result", "aria-live": "polite" });
    const fileLabel = h("label", { class: "btn btn-ghost", for: "import-file" }, icon("upload", 17), h("span", { text: "选择备份文件" }));
    fileInput.addEventListener("change", function () {
      const f = fileInput.files && fileInput.files[0];
      if (!f) return;
      if (f.size > MAX_BYTES) { showError(["文件过大（超过 2MB），已拒绝读取。"]); fileInput.value = ""; return; }
      const reader = new FileReader();
      reader.onload = function () { importArea.value = String(reader.result || ""); validate(); };
      reader.onerror = function () { showError(["读取文件失败，请重试或改用粘贴方式。"]); };
      reader.readAsText(f, "utf-8");
    });

    function showError(errors) {
      ui.clear(resultHost);
      resultHost.appendChild(h("div", { class: "import-error", role: "alert" },
        h("strong", {}, icon("alert", 17), h("span", { text: "校验未通过，尚未改动任何本地数据" })),
        h("ul", {}, errors.map(function (e) { return h("li", { text: e }); }))
      ));
    }

    function showPreview(parsed) {
      ui.clear(resultHost);
      const s = parsed.summary;
      const panel = h("div", { class: "import-preview" },
        h("div", { class: "preview-head" },
          h("span", { class: "preview-ok" }, icon("check-circle", 18), h("span", { text: "备份校验通过，可以导入" })),
          s.exportedAt ? h("span", { class: "muted-text", text: "导出时间：" + s.exportedAt }) : null
        ),
        h("dl", { class: "preview-grid" },
          h("div", {}, h("dt", { text: "学习进度" }), h("dd", { text: "完成 " + s.weeksDone + " / 16 周" })),
          h("div", {}, h("dt", { text: "错题" }), h("dd", { text: s.wrong + " 题" })),
          h("div", {}, h("dt", { text: "收藏" }), h("dd", { text: s.fav + " 题" })),
          h("div", {}, h("dt", { text: "答题统计" }), h("dd", { text: s.stats + " 题" })),
          h("div", {}, h("dt", { text: "考试记录" }), h("dd", { text: s.exams + " 场" })),
          h("div", {}, h("dt", { text: "练习记录" }), h("dd", { text: s.activity + " 条" }))
        ),
        s.hasSession ? h("p", { class: "preview-warn" }, icon("alert", 15), h("span", { text: "备份里包含一场进行中的考试，导入后首页会出现「继续考试」（按原截止时间计时）。" })) : null,
        parsed.warnings && parsed.warnings.length ? h("ul", { class: "preview-warnings" }, parsed.warnings.map(function (w) { return h("li", { text: w }); })) : null,
        h("div", { class: "preview-confirm" },
          (function () {
            const cb = h("input", { type: "checkbox", id: "import-confirm-check" });
            const btn = h("button", { type: "button", class: "btn btn-danger", id: "import-apply", disabled: true }, icon("upload", 17), h("span", { text: "导入并覆盖本地数据" }));
            cb.addEventListener("change", function () { btn.disabled = !cb.checked; });
            btn.addEventListener("click", function () {
              if (!cb.checked) return;
              const r = svc.applyImport(parsed);
              if (!r.ok) { showError([r.error || "导入失败"]); return; }
              ui.toast("导入完成；导入前的数据已保存为快照，可撤销", "ok");
              ctx.rerender();
            });
            return h("div", { class: "confirm-box" },
              h("label", { class: "checkline", for: "import-confirm-check" }, cb, h("span", { text: "我确认用这份备份覆盖当前本地数据。覆盖前会自动保存一份快照，导入后可在本页撤销。" })),
              h("div", { class: "confirm-actions" }, btn)
            );
          })()
        )
      );
      resultHost.appendChild(panel);
    }

    function validate() {
      const text = importArea.value;
      let parsed;
      try { parsed = svc.previewImport(text); } catch (e) { showError(["校验过程出现异常：" + (e && e.message ? e.message : "未知错误")]); return; }
      if (!parsed.ok) { showError(parsed.errors || ["备份内容不符合要求"]); return; }
      showPreview(parsed);
    }

    frag.appendChild(h("section", { class: "card card-pad data-card" },
      h("div", { class: "section-head" },
        h("div", {}, h("p", { class: "eyebrow", text: "导入恢复" }), h("h2", { class: "section-title", text: "先校验，再确认，最后才覆盖" }))
      ),
      h("p", { class: "muted-text", text: "只接受本应用导出的备份（app=ccaa-study、schema=1）。文件不会上传，只在本机解析；不合规的内容会被拒绝或忽略，任何文本都只按纯文本保存，不会被执行。" }),
      h("div", { class: "data-actions" }, fileLabel),
      importArea,
      h("div", { class: "data-actions" },
        h("button", { type: "button", class: "btn btn-primary", id: "import-validate", onclick: validate }, icon("shield", 17), h("span", { text: "校验备份" })),
        h("button", { type: "button", class: "btn btn-ghost", onclick: function () { importArea.value = ""; fileInput.value = ""; ui.clear(resultHost); } }, h("span", { text: "清空输入" }))
      ),
      resultHost
    ));

    /* 隐私与清空 */
    frag.appendChild(h("section", { class: "card card-pad danger-card" },
      h("div", { class: "section-head" },
        h("div", {}, h("p", { class: "eyebrow", text: "安全说明" }), h("h2", { class: "section-title", text: "数据边界与清空" }))
      ),
      h("ul", { class: "rule-list" },
        h("li", {}, icon("shield", 15), h("span", { text: "所有数据仅写入本机 localStorage 的 " + (CCAA.store ? CCAA.store.prefix : "ccaa-study:v1:") + " 命名空间，不发送到任何服务器；页面不加载第三方统计或广告脚本。" })),
        h("li", {}, icon("shield", 15), h("span", { text: "页面渲染题干、笔记、导入内容时一律按纯文本处理，不会把任何文本当作 HTML 执行。" })),
        h("li", {}, icon("shield", 15), h("span", { text: "建议：每周整卷模考后导出一次备份；更换设备或清理浏览器数据前务必先导出。" }))
      ),
      h("div", { class: "danger-zone" },
        h("div", {},
          h("strong", { text: "清空本机全部学习数据" }),
          h("p", { class: "muted-text", text: "会删除进度、错题、收藏、统计、考试与练习记录，以及导入快照；操作不可恢复。" })
        ),
        h("button", { type: "button", class: "btn btn-danger-ghost", id: "reset-all", onclick: function () {
          ui.confirm({
            title: "清空本机全部学习数据？",
            body: h("p", { text: "将删除本应用命名空间下的全部数据：学习进度、错题本、收藏、答题统计、考试记录、练习记录与导入快照。此操作无法恢复。" }),
            confirmLabel: "确认清空", cancelLabel: "取消", danger: true,
            requireCheck: "我确认清空本机全部学习数据，且不需要保留"
          }).then(function (yes) {
            if (!yes) return;
            svc.resetAll();
            ui.toast("已清空本机学习数据", "info");
            ctx.rerender();
          });
        } }, icon("trash", 16), h("span", { text: "清空全部数据" }))
      )
    ));

    return { el: frag };
  };

  CCAA.views.notFound = function () {
    return {
      el: h("div", { class: "page" },
        ui.emptyState({
          icon: "compass",
          title: "这个页面不存在",
          text: "链接可能输入有误，回到首页继续今天的学习吧。",
          action: ui.linkBtn("#/", "回到首页", "btn-primary", "home")
        })
      )
    };
  };
})();
