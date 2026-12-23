/*
 * 研习室 · 历年考情分析（数据层）
 *
 * 证据仅来自第三方审核员考试资料网（www.ccaaiso.cn）公开预览页的每页前 10 题：
 *   通用 1491 / 1950 / 2755；IT 服务 2554 / 2358 / 2761 / 3770；质量 1617 / 1952 / 2274；
 *   管理 1625 / 1951 / 2271；信息安全 1867 / 2302 / 2762。共 16 页、160 条预览题序。
 * 逐页人工判读标题、日期与 10 道预览题，每题只归一个考点主题；本文件只保存
 * 「主题编号 + 预览序号 + 人工归类的主题名 + 对应讲义章节 + 相关章节原创练习 id」，
 * 不保存任何第三方题干、选项、答案或页面 HTML。
 * 第三方页面自称「真题」未经核实，预览只是每个资料页前 10 题的片段；统计不代表官方考频，不用于预测，不做押题。
 * 结构：CCAA.TRENDS = { updated, previewPerPage, examUrlBase, outlineUrl, notices, outlineCommon, outlineSpecs, subjects, catalog }
 *   subjects[sid].pages[i]   : { id 资料页编号, date 页面标题标注的年月, seq 预览序号 1–10 对应的 themes 下标 }
 *   subjects[sid].themes[i]  : { id 主题编号, name 人工归类的主题名, chapter 本站讲义章节, qs 相关章节原创练习的本站原创题 id（2 个） }
 *   subjects[sid].outline    : 大纲编号 / 版次 / 发布与实施日期 / 旧题注意事项（大纲原文统一外链 outlineUrl）
 *   subjects[sid].variants   : 本站原创变式随堂题（含解析，不是第三方题、不是真题）
 *   catalog[sid]             : 资料索引中的全部条目（65 条）；analyzed=false 的条目不参与统计
 *   outlineUrl               : 中国认证认可协会考试大纲页面（新窗口打开，noopener noreferrer）
 *   outlineSpecs[sid]        : 现行官方大纲 2.4 条的题型 / 题量 / 单题分值 / 小计分值，以及本科大纲 PDF 直链（不含任何原题）
 */
(function () {
  "use strict";
  const CCAA = (globalThis.CCAA = globalThis.CCAA || {});

  CCAA.TRENDS = {
    updated: "2026-12-23",
    previewPerPage: 10,
    examUrlBase: "https://www.ccaaiso.cn/exam/",
    outlineUrl: "https://www.ccaa.org.cn/#/ksdg",
    notices: [
      "证据范围：第三方审核员考试资料网（www.ccaaiso.cn）公开预览资料页的前 10 题，共 16 个资料页、160 条预览题序；本站只记录人工判读后的「考点主题 + 预览序号」，不保存第三方题干、选项、答案或页面 HTML。",
      "第三方页面标题自称「真题」，但未查到可逐题比对的协会公开原卷或标准答案，本站未核实其真实性；目录中另有 49 条未分析，只列外链、不参与统计。",
      "第三方仅公开每个资料页前 10 题的预览，更多题目需登录、费用未知；预览序号不等于原卷题号，样本是片段而非整卷，同一主题的比例可能偏高或偏低，也不排除不同资料页之间出现重复题。",
      "考点分类由人工按页面标题、题干与选项判读，每题只归一个主题，存在判断误差；主题名称为本站自拟，不代表官方术语或大纲条目名称。",
      "这里的「出现次数」只说明在所分析预览样本中的重复情况，不等于官方考频，也不用于预测考试内容或通过率；本站不做押题，也不承诺通过。",
      "随堂卡中的原创变式由本站编写，只用于理解考点与自测，不是第三方原题、不是真题，也不是预测题；与讲义、题库一样仅代表本站观点，标准与法规以现行有效版本为准。"
    ],
    outlineCommon: [
      "五科均为闭卷考试，考试试题由 CCAA 统一编制，考试时间 2 小时；满分 100 分，70 分（含）以上为合格。",
      "考试原则上每年组织 2 次，CCAA 在考前 40 天发布报名通知；考试结束后 45 天（遇法定节假日顺延）内发布考试结果。",
      "五份大纲均注明：大纲中的标准和法律法规以现行有效的为准。"
    ],
    outlineSpecs: {
      general: {
        pdf: "https://www.ccaa.org.cn/sa-admin-api/upload/public/cms/20250304/cb117603df9f7506c14d038ba1e4e37f.pdf",
        rows: [
          { type: "单项选择题", count: 30, each: 1, total: 30 },
          { type: "多项选择题", count: 20, each: 2, total: 40 },
          { type: "判断题", count: 10, each: 1, total: 10 },
          { type: "问答题", count: 2, each: 10, total: 20 }
        ],
        tip: "多项选择题占 40 分，是本科客观题里分值最重的一块；另有 2 道问答题共 20 分，需按答题要点动笔练习。"
      },
      mgmt: {
        pdf: "https://www.ccaa.org.cn/sa-admin-api/upload/public/common/2025/2aa0dd5faace4c5c83e55f0a5c2d02e8_20251224145737.pdf",
        rows: [
          { type: "单项选择题", count: 30, each: 1, total: 30 },
          { type: "多项选择题", count: 15, each: 2, total: 30 },
          { type: "问答题", count: 2, each: 10, total: 20 },
          { type: "综合应用题", count: 1, each: 20, total: 20 }
        ],
        tip: "本科不设判断题；问答题 2 题共 20 分、综合应用题 1 题 20 分，主观题合计 40 分。"
      },
      qms: {
        pdf: "https://www.ccaa.org.cn/sa-admin-api/upload/public/cms/20250407/bd7d2b644f1960311086f270712bdded.pdf",
        rows: [
          { type: "单项选择题", count: 30, each: 1, total: 30 },
          { type: "多项选择题", count: 10, each: 2, total: 20 },
          { type: "判断题", count: 10, each: 1, total: 10 },
          { type: "问答题", count: 2, each: 10, total: 20 },
          { type: "案例题", count: 4, each: 5, total: 20 }
        ],
        tip: "客观题 60 分，问答题 2 题 20 分、案例题 4 题 20 分，主观题合计 40 分。"
      },
      itsms: {
        pdf: "https://www.ccaa.org.cn/sa-admin-api/upload/public/cms/20250922/1eabe7bc283a534018f691000496e5bc.pdf",
        rows: [
          { type: "单项选择题", count: 30, each: 1, total: 30 },
          { type: "多项选择题", count: 10, each: 2, total: 20 },
          { type: "判断题", count: 10, each: 1, total: 10 },
          { type: "问答题", count: 2, each: 10, total: 20 },
          { type: "案例题", count: 4, each: 5, total: 20 }
        ],
        tip: "客观题 60 分，问答题 2 题 20 分、案例题 4 题 20 分，主观题合计 40 分。"
      },
      isms: {
        pdf: "https://www.ccaa.org.cn/sa-admin-api/upload/public/common/2026/af85ff9151a44e4c994c6b60bf910d18_20260306110052.pdf",
        rows: [
          { type: "单项选择题", count: 30, each: 1, total: 30 },
          { type: "多项选择题", count: 10, each: 2, total: 20 },
          { type: "判断题", count: 10, each: 1, total: 10 },
          { type: "问答题", count: 2, each: 10, total: 20 },
          { type: "案例题", count: 4, each: 5, total: 20 }
        ],
        tip: "2026 年 3 月修订大纲沿用这一题型分值；主观题（问答 + 案例）合计 40 分。"
      }
    },
    subjects: {
      general: {
        pages: [
          { id: "2755", date: "2024-08", seq: [0, 13, 18, 7, 4, 14, 13, 10, 9, 2] },
          { id: "1950", date: "2023-10", seq: [1, 2, 21, 6, 11, 15, 0, 9, 19, 8] },
          { id: "1491", date: "2023-05", seq: [0, 5, 3, 12, 20, 16, 20, 9, 17, 22] }
        ],
        themes: [
          { id: "gen-fa-detect", name: "功能法·确定（评价技术）", chapter: "g4", qs: ["GEN-S-088", "GEN-S-032"] },
          { id: "gen-fa-review", name: "功能法·复核与证明", chapter: "g4", qs: ["GEN-S-085", "GEN-S-087"] },
          { id: "gen-fa-four", name: "功能法四活动（选取/确定/复核/证明）", chapter: "g4", qs: ["GEN-M-009", "GEN-M-063"] },
          { id: "gen-fa-select", name: "功能法·选取与抽样目的", chapter: "g4", qs: ["GEN-S-013", "GEN-M-011"] },
          { id: "gen-fa-audit", name: "功能法·审核对应（GB/T 19011）", chapter: "g4", qs: ["GEN-S-137", "GEN-S-027"] },
          { id: "gen-types", name: "认证类型（产品/过程/体系/服务）", chapter: "g5", qs: ["GEN-M-067", "GEN-M-012"] },
          { id: "gen-def-cert", name: "认证的定义（第三方证明）", chapter: "g1", qs: ["GEN-S-001", "GEN-S-003"] },
          { id: "gen-purpose", name: "合格评定的目的与作用", chapter: "g1", qs: ["GEN-M-021", "GEN-S-062"] },
          { id: "gen-17000", name: "ISO/IEC 17000 术语与边界", chapter: "g1", qs: ["GEN-M-032", "GEN-S-048"] },
          { id: "gen-toolbox", name: "合格评定工具箱文件层次", chapter: "g3", qs: ["GEN-S-080", "GEN-M-045"] },
          { id: "gen-norm-doc", name: "合格评定规范性文件的要求", chapter: "g3", qs: ["GEN-M-008", "GEN-S-069"] },
          { id: "gen-marks", name: "合格评定标识类标准", chapter: "g3", qs: ["GEN-S-083", "GEN-M-052"] },
          { id: "gen-inspection", name: "检验检测与验证/确认", chapter: "g6", qs: ["GEN-M-024", "GEN-S-020"] },
          { id: "gen-qual", name: "检验检测机构资质认定", chapter: "g6", qs: ["GEN-S-023", "GEN-M-079"] },
          { id: "gen-cnas", name: "认可与 CNAS（ISO/IEC 17011）", chapter: "g6", qs: ["GEN-S-021", "GEN-M-016"] },
          { id: "gen-wto", name: "WTO/TBT 与合格评定", chapter: "g2", qs: ["GEN-S-062", "GEN-M-042"] },
          { id: "gen-audit-finding", name: "审核发现（证据对照准则）", chapter: "g7", qs: ["GEN-S-026", "GEN-M-022"] },
          { id: "gen-audit-file", name: "审核中的文件评审", chapter: "g7", qs: ["GEN-M-092", "GEN-S-146"] },
          { id: "gen-nonconf", name: "不符合的评审与确认", chapter: "g7", qs: ["GEN-S-148", "GEN-J-044"] },
          { id: "gen-certbody", name: "认证机构管理体系与认证过程", chapter: "g5", qs: ["GEN-S-019", "GEN-M-013"] },
          { id: "gen-law-metro", name: "计量法·强制检定", chapter: "g8", qs: ["GEN-S-028", "GEN-J-051"] },
          { id: "gen-law-std", name: "标准化法·强制性标准", chapter: "g8", qs: ["GEN-S-133", "GEN-M-019"] },
          { id: "gen-law-rule", name: "认证机构管理办法·适用范围", chapter: "g8", qs: ["GEN-M-103", "GEN-S-154"] }
        ],
        outline: {
          no: "CCAA-TR-101-02:2025", edition: "第 2 版", published: "2025-03-04", effective: "2025-06-01",
          notes: [
            "已分析的 3 个资料页（2023-05、2023-10、2024-08）全部早于现行大纲的 2025-06-01 实施日，命题依据可能是当时有效的标准与法规。",
            "计量法、标准化法、认证机构管理办法等法规类主题，务必按现行有效文本核对，不要照搬旧题结论。",
            "跨页重复最多的是合格评定功能法（讲义 g4）与合格评定工具箱（讲义 g3），与现行大纲 3.1.4–3.1.6 方向一致，可优先回读这两章。",
            "第三方页面标题中的「真题」未经核实，预览只有每页前 10 题，本页统计只代表这些片段。"
          ]
        },
        variants: [
          {
            id: "tv-gen-1", theme: "gen-fa-detect", chapter: "g4", type: "single",
            stem: "在合格评定功能法中，「确定」活动的主要作用是？",
            options: ["受理认证申请并签订认证合同", "通过检测、检查、审核等活动获得符合性信息，为复核与证明提供依据", "对获证后的标志使用情况进行监督", "制定认证方案与收费标准"],
            answer: [1],
            explain: "功能法的顺序是选取 → 确定 → 复核与证明 → 监督。「确定」是核心活动，通过检测、检查、审核、鉴定等活动获得关于符合性的信息；选取是确定前的准备（如抽样与决定评价技术），监督发生在获证之后，受理申请与收费不属于功能法四项活动。"
          },
          {
            id: "tv-gen-2", theme: "gen-toolbox", chapter: "g3", type: "multi",
            stem: "关于合格评定工具箱中的标准文件，下列说法正确的有？",
            options: ["基本文件主要是术语、通用原则一类的基础性标准", "通用文件适用于多种类型的合格评定活动", "产品认证类文件只适用于管理体系认证", "认可类文件用于规范认可机构及其认可活动"],
            answer: [0, 1, 3],
            explain: "合格评定工具箱按功能可分为基本文件、通用文件、产品认证文件、认可文件等：基本文件提供术语与通用原则，通用文件跨领域适用，产品认证类文件针对产品认证而不是管理体系认证（C 错），认可类文件（如 GB/T 27011）规范认可机构及其活动。"
          }
        ]
      },
      itsms: {
        pages: [
          { id: "3770", date: "2025-10", seq: [2, 16, 17, 18, 30, 3, 19, 4, 9, 20] },
          { id: "2761", date: "2024-08", seq: [5, 0, 6, 27, 25, 4, 15, 24, 7, 31] },
          { id: "2358", date: "2024-03", seq: [29, 12, 13, 22, 8, 14, 12, 23, 27, 30] },
          { id: "2554", date: "2023-10", seq: [0, 1, 24, 10, 11, 21, 25, 26, 28, 0] }
        ],
        themes: [
          { id: "its-std-family", name: "ISO/IEC 20000 系列标准族", chapter: "i1", qs: ["ITS-M-001", "ITS-M-013"] },
          { id: "its-term-provider", name: "术语·服务提供方", chapter: "i1", qs: ["ITS-S-055", "ITS-M-016"] },
          { id: "its-certdef", name: "认证的定义（合格评定）", chapter: "i1", qs: ["ITS-M-014", "ITS-J-001"] },
          { id: "its-scope-apply", name: "ISO/IEC 20000-1 适用范围与符合性", chapter: "i1", qs: ["ITS-S-048", "ITS-S-004"] },
          { id: "its-multisite", name: "20000-6 多场所与虚拟场所审核", chapter: "i1", qs: ["ITS-S-003", "ITS-S-048"] },
          { id: "its-rel-term", name: "服务特性·可靠性", chapter: "i2", qs: ["ITS-M-038", "ITS-S-112"] },
          { id: "its-doc-record", name: "文件化信息·记录", chapter: "i2", qs: ["ITS-S-069", "ITS-M-008"] },
          { id: "its-scope-internal", name: "认证范围与内部供应商", chapter: "i2", qs: ["ITS-J-025", "ITS-J-026"] },
          { id: "its-security", name: "服务交付中的信息安全", chapter: "i2", qs: ["ITS-S-093", "ITS-S-053"] },
          { id: "its-assets", name: "服务提供方的资产范围", chapter: "i2", qs: ["ITS-S-016", "ITS-S-071"] },
          { id: "its-risk-method", name: "风险评估方法要求", chapter: "i2", qs: ["ITS-S-009", "ITS-S-062"] },
          { id: "its-capacity", name: "容量管理", chapter: "i3", qs: ["ITS-M-027", "ITS-J-033"] },
          { id: "its-config-item", name: "配置管理（CMDB 配置项）", chapter: "i3", qs: ["ITS-M-031", "ITS-J-029"] },
          { id: "its-release", name: "发布与部署管理", chapter: "i3", qs: ["ITS-M-032", "ITS-S-088"] },
          { id: "its-sla", name: "服务级别管理（SLA 切换）", chapter: "i3", qs: ["ITS-S-047", "ITS-M-029"] },
          { id: "its-request", name: "服务请求管理", chapter: "i3", qs: ["ITS-M-033", "ITS-J-031"] },
          { id: "its-major-inc", name: "事件管理·重大事件", chapter: "i3", qs: ["ITS-S-081", "ITS-J-030"] },
          { id: "its-pba", name: "业务活动模式分析（PBA）", chapter: "i3", qs: ["ITS-J-027", "ITS-S-092"] },
          { id: "its-inc-problem", name: "事件-问题-已知错误-变更", chapter: "i3", qs: ["ITS-M-030", "ITS-S-083"] },
          { id: "its-catalog", name: "服务目录内容", chapter: "i3", qs: ["ITS-S-089", "ITS-S-046"] },
          { id: "its-infosec-inc", name: "信息安全事件管理", chapter: "i3", qs: ["ITS-S-080", "ITS-M-003"] },
          { id: "its-risk-def", name: "风险的定义", chapter: "i4", qs: ["ITS-S-104", "ITS-J-037"] },
          { id: "its-complaint", name: "投诉管理·投诉调查", chapter: "i4", qs: ["ITS-M-037", "ITS-M-004"] },
          { id: "its-stats", name: "描述性统计技术", chapter: "i4", qs: ["ITS-S-100", "ITS-M-034"] },
          { id: "its-event-class", name: "网络安全事件分类分级（GB/T 20986）", chapter: "i1", qs: ["ITS-S-041", "ITS-M-017"] },
          { id: "its-cloud", name: "云服务模式（IaaS/PaaS/SaaS）", chapter: "i5", qs: ["ITS-S-024", "ITS-S-131"] },
          { id: "its-email", name: "邮件安全与恶意代码防范", chapter: "i5", qs: ["ITS-S-011", "ITS-J-010"] },
          { id: "its-transport", name: "传输安全（SSL/TLS 与加密）", chapter: "i5", qs: ["ITS-S-133", "ITS-S-023"] },
          { id: "its-service-class", name: "IT 服务分类·网络集成实施", chapter: "i5", qs: ["ITS-S-042", "ITS-J-018"] },
          { id: "its-law-cii", name: "网络安全法·关键信息基础设施", chapter: "i6", qs: ["ITS-S-027", "ITS-S-154"] },
          { id: "its-law-isp", name: "互联网信息服务管理办法", chapter: "i6", qs: ["ITS-J-012", "ITS-S-152"] },
          { id: "its-law-sys", name: "计算机信息系统安全保护条例", chapter: "i6", qs: ["ITS-S-034", "ITS-S-138"] }
        ],
        outline: {
          no: "CCAA-TR-111-02:2025", edition: "第 2 版", published: "2025-03-04", effective: "2025-06-01",
          notes: [
            "已分析的 4 个资料页中有 3 个（2023-10、2024-03、2024-08）早于现行大纲的 2025-06-01 实施日；标注 2025-10 的资料（编号 3770）虽是唯一晚于实施日的页面，同样未经核实，不能当作新大纲样卷。",
            "第三方页面自身在 2024 年 08 月资料（编号 2761）的个别题目旁标注「旧标准题目，可忽略」，说明部分旧题按旧版标准命题；练习时独立判断，不要背旧题答案。",
            "跨页重复集中在 ISO/IEC 20000 系列标准族（讲义 i1）、传输安全（i5）、云服务模式（i5）、多场所/虚拟场所（i1）与互联网信息服务管理办法（i6）。",
            "网络安全事件分类分级、法规类主题按现行有效版本核对；本站讲义已按大纲章节编排，可对照回读。"
          ]
        },
        variants: [
          {
            id: "tv-its-1", theme: "its-std-family", chapter: "i1", type: "single",
            stem: "在 ISO/IEC 20000 系列中，规定服务管理体系要求、可作为认证依据的标准是？",
            options: ["ISO/IEC 20000-2", "ISO/IEC 20000-1", "ISO/IEC 20000-3", "ISO/IEC 20000-10"],
            answer: [1],
            explain: "ISO/IEC 20000-1 规定服务管理体系要求，可用于认证；20000-2 是应用指南，20000-3 是范围界定与适用性指南，20000-10 是概念与术语。区分「要求」与「指南」是这一主题的常见考法。"
          },
          {
            id: "tv-its-2", theme: "its-transport", chapter: "i5", type: "multi",
            stem: "关于传输安全，下列说法正确的有？",
            options: ["SSL/TLS 可在传输层为数据提供机密性和完整性保护", "使用了 TLS 之后，服务器身份验证就不再重要", "加密能降低链路被窃听的风险，但不能替代访问控制和权限管理", "通过 TLS 加密通道传输邮件，可保护邮件在该段链路上的内容"],
            answer: [0, 2, 3],
            explain: "TLS 提供传输层机密性、完整性，以及在证书校验正确时的服务器身份验证，B 错；传输加密只针对传输环节的风险，访问控制、身份鉴别仍需单独实施；邮件经 TLS 链路传输时该段内容受保护，但服务器存储与后续转发环节要另行考虑。"
          }
        ]
      },
      qms: {
        pages: [
          { id: "2274", date: "2024-03", seq: [2, 11, 17, 18, 19, 20, 21, 15, 22, 23] },
          { id: "1952", date: "2023-10", seq: [5, 10, 11, 12, 9, 13, 14, 15, 8, 16] },
          { id: "1617", date: "2023-05", seq: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] }
        ],
        themes: [
          { id: "qms-principle-customer", name: "质量管理原则·以顾客为关注焦点", chapter: "q1", qs: ["QMS-S-037", "QMS-S-047"] },
          { id: "qms-fmea", name: "FMEA 与 APQP", chapter: "q5", qs: ["QMS-S-116", "QMS-S-027"] },
          { id: "qms-law-product", name: "产品质量法（适用范围与时效）", chapter: "q7", qs: ["QMS-S-125", "QMS-S-127"] },
          { id: "qms-documented", name: "成文信息要求（质量手册非必须）", chapter: "q3", qs: ["QMS-M-005", "QMS-M-029"] },
          { id: "qms-variation", name: "质量波动（正常波动与异常原因）", chapter: "q5", qs: ["QMS-S-042", "QMS-S-113"] },
          { id: "qms-process", name: "过程方法", chapter: "q2", qs: ["QMS-S-009", "QMS-S-065"] },
          { id: "qms-req-product", name: "产品和服务要求（顾客/法规/组织）", chapter: "q4", qs: ["QMS-S-090", "QMS-M-031"] },
          { id: "qms-scope", name: "质量管理体系范围与适用性", chapter: "q3", qs: ["QMS-J-025", "QMS-J-004"] },
          { id: "qms-19004", name: "GB/T 19004 持续成功与成熟度", chapter: "q1", qs: ["QMS-S-005", "QMS-J-015"] },
          { id: "qms-control-chart", name: "控制图与休哈特", chapter: "q5", qs: ["QMS-S-024", "QMS-M-042"] },
          { id: "qms-mgmt-review", name: "管理评审输入", chapter: "q4", qs: ["QMS-M-036", "QMS-J-032"] },
          { id: "qms-nonconf", name: "不合格处置（纠正/返修）", chapter: "q4", qs: ["QMS-M-034", "QMS-M-014"] },
          { id: "qms-change", name: "质量管理体系变更的策划", chapter: "q3", qs: ["QMS-M-028", "QMS-S-082"] },
          { id: "qms-regress", name: "回归分析", chapter: "q5", qs: ["QMS-S-112", "QMS-M-008"] },
          { id: "qms-qcost", name: "质量成本分析", chapter: "q5", qs: ["QMS-M-009", "QMS-S-122"] },
          { id: "qms-law-person", name: "认证人员执业规则（认证认可条例）", chapter: "q7", qs: ["QMS-J-054", "QMS-S-141"] },
          { id: "qms-service-delivery", name: "服务提供过程的判定", chapter: "q4", qs: ["QMS-S-019", "QMS-M-006"] },
          { id: "qms-3bao", name: "三包规定", chapter: "q7", qs: ["QMS-S-128", "QMS-M-051"] },
          { id: "qms-contract", name: "合同法·合同保全", chapter: "q7", qs: ["QMS-M-055", "QMS-S-134"] },
          { id: "qms-product-service", name: "产品和服务概念", chapter: "q1", qs: ["QMS-S-036", "QMS-J-013"] },
          { id: "qms-31000", name: "ISO 31000 风险管理框架", chapter: "q6", qs: ["QMS-M-049", "QMS-M-010"] },
          { id: "qms-improve", name: "改进（提高绩效的活动）", chapter: "q4", qs: ["QMS-S-106", "QMS-M-024"] },
          { id: "qms-risk-opp", name: "应对风险和机遇", chapter: "q3", qs: ["QMS-M-004", "QMS-M-023"] },
          { id: "qms-sixsigma", name: "六西格玛（DMAIC）", chapter: "q5", qs: ["QMS-S-118", "QMS-J-041"] }
        ],
        outline: {
          no: "CCAA-TR-105-02:2025", edition: "第 2 版", published: "2025-03-04", effective: "2025-06-01",
          notes: [
            "已分析的 3 个资料页（2023-05、2023-10、2024-03）全部早于现行大纲的 2025-06-01 实施日，旧页可能按旧版标准与当时法规命题。",
            "产品质量法、合同法、三包规定、认证人员执业规则等法规类主题（讲义 q7），按现行有效文本核对，旧题结论可能已变。",
            "跨页重复集中在控制图（讲义 q5）、产品质量法（q7）、认证人员执业规则（q7）、不合格处置（q4）、过程方法（q2）与 GB/T 19004（q1）。",
            "第三方页面标题中的「真题」未经核实，预览只有每页前 10 题，本页统计只代表这些片段。"
          ]
        },
        variants: [
          {
            id: "tv-qms-1", theme: "qms-control-chart", chapter: "q5", type: "single",
            stem: "在休哈特控制图上，连续有点子落在控制界限之外，通常首先说明？",
            options: ["过程只有正常波动，可以不作处理", "过程可能存在异常原因引起的波动，应调查原因", "控制界限计算错了，可以直接忽略", "已经生产的全部产品都必须报废"],
            answer: [1],
            explain: "控制界限通常按过程固有波动约 ±3σ 设定。点超出控制界限或呈现非随机排列，提示存在异常（特殊）原因造成的波动，应查找原因并采取措施；但点出界是过程预警信号，不等于产品必然不合格，也不直接要求全部报废。"
          },
          {
            id: "tv-qms-2", theme: "qms-nonconf", chapter: "q4", type: "multi",
            stem: "按 GB/T 19001 对不合格输出处置的要求，组织可采取的措施包括？",
            options: ["对不合格进行纠正，如返工、返修", "经授权后让步接收", "适用时告知顾客并取得让步接受", "不做记录，直接放行并交付"],
            answer: [0, 1, 2],
            explain: "GB/T 19001 第 8.7 条要求对不合格输出进行识别和控制，可采取纠正、隔离/限制/退回/暂停、告知顾客、获得让步接收授权等措施，并保留成文信息；D 既违反标准要求也破坏了可追溯性。"
          }
        ]
      },
      mgmt: {
        pages: [
          { id: "2271", date: "2024-03", seq: [4, 9, 17, 6, 8, 18, 10, 19, 17, 20] },
          { id: "1951", date: "2023-10", seq: [9, 10, 11, 12, 13, 8, 14, 14, 15, 16] },
          { id: "1625", date: "2023-05", seq: [0, 1, 2, 3, 4, 5, 6, 1, 7, 8] }
        ],
        themes: [
          { id: "mgmt-certbody-specific", name: "认证机构通用要求与特定管理体系要求", chapter: "m4", qs: ["MGT-S-014", "MGT-M-007"] },
          { id: "mgmt-process-audit", name: "基于过程的审核", chapter: "m6", qs: ["MGT-S-117", "MGT-M-011"] },
          { id: "mgmt-process-method", name: "过程方法", chapter: "m2", qs: ["MGT-M-027", "MGT-S-052"] },
          { id: "mgmt-multisite", name: "多场所认证条件", chapter: "m6", qs: ["MGT-M-059", "MGT-S-021"] },
          { id: "mgmt-ict", name: "ICT 远程审核风险", chapter: "m6", qs: ["MGT-S-024", "MGT-M-062"] },
          { id: "mgmt-high-pdca", name: "高层结构 PDCA·第 7 章支持", chapter: "m3", qs: ["MGT-M-038", "MGT-S-055"] },
          { id: "mgmt-quality-control", name: "质量波动与质量控制（随机/异常原因）", chapter: "m8", qs: ["MGT-S-144", "MGT-M-073"] },
          { id: "mgmt-audit-sampling", name: "审核抽样（抽样风险）", chapter: "m7", qs: ["MGT-S-134", "MGT-M-061"] },
          { id: "mgmt-hls-terms", name: "高层结构术语（通用与特定标准）", chapter: "m3", qs: ["MGT-M-004", "MGT-S-008"] },
          { id: "mgmt-contract", name: "合同法基础（订约资格/承诺撤回）", chapter: "m9", qs: ["MGT-M-083", "MGT-S-158"] },
          { id: "mgmt-performance", name: "高层结构·绩效评价", chapter: "m3", qs: ["MGT-S-033", "MGT-M-040"] },
          { id: "mgmt-audit-plan", name: "审核计划沟通与审核日期", chapter: "m5", qs: ["MGT-S-026", "MGT-S-107"] },
          { id: "mgmt-audit-tasks", name: "审核组长调整工作任务", chapter: "m7", qs: ["MGT-S-131", "MGT-M-050"] },
          { id: "mgmt-audit-evidence", name: "审核证据", chapter: "m7", qs: ["MGT-S-121", "MGT-S-132"] },
          { id: "mgmt-credibility", name: "认证公信力与公正性", chapter: "m4", qs: ["MGT-S-012", "MGT-M-043"] },
          { id: "mgmt-virtual", name: "虚拟场所（在线审核环境）", chapter: "m6", qs: ["MGT-S-116", "MGT-M-057"] },
          { id: "mgmt-org-env", name: "组织环境（内部/外部因素）", chapter: "m3", qs: ["MGT-S-065", "MGT-S-010"] },
          { id: "mgmt-audit-program", name: "审核方案监视与评审", chapter: "m6", qs: ["MGT-S-108", "MGT-M-010"] },
          { id: "mgmt-stage1", name: "两阶段审核与第二阶段方案调整", chapter: "m5", qs: ["MGT-S-093", "MGT-M-053"] },
          { id: "mgmt-combined", name: "结合审核（共同审核准则）", chapter: "m6", qs: ["MGT-M-060", "MGT-S-023"] },
          { id: "mgmt-audit-scope", name: "审核目的、范围与准则的确定", chapter: "m6", qs: ["MGT-S-022", "MGT-S-123"] }
        ],
        outline: {
          no: "CCAA-TR-102-02:2025", edition: "第 2 版", published: "2025-03-04", effective: "2025-06-01",
          notes: [
            "已分析的 3 个资料页（2023-05、2023-10、2024-03）全部早于现行大纲的 2025-06-01 实施日，旧页可能按旧版标准与当时法规命题；大纲适用于拟注册各领域管理体系审核员级别的人员。",
            "高层结构术语（讲义 m3）在 3 页样本中均有出现，是本次样本里跨页重复最多的主题；绩效评价（m3）、基于过程的审核与审核方案（m6）也重复出现。",
            "ICT 远程审核、虚拟场所、多场所与结合审核（讲义 m6）重复出现；合同法基础（m9）按现行有效文本核对。",
            "第三方页面标题中的「真题」未经核实，预览只有每页前 10 题，本页统计只代表这些片段。"
          ]
        },
        variants: [
          {
            id: "tv-mgt-1", theme: "mgmt-hls-terms", chapter: "m3", type: "single",
            stem: "在管理体系高层结构（HLS）中，术语「组织」指的是？",
            options: ["必须在固定场所办公的法人单位", "为实现目标而具有自身职能、职责、权限和相互关系的人或一组人", "仅指取得营业执照的营利性企业", "只能是由两个以上人员构成的集体"],
            answer: [1],
            explain: "高层结构术语中「组织」指为实现目标而具有自身职能、职责、权限和相互关系的人或一组人，注中说明可包括单人（如个体经营者）等，并不以营利、固定场所或法人资格为条件。"
          },
          {
            id: "tv-mgt-2", theme: "mgmt-credibility", chapter: "m4", type: "multi",
            stem: "关于认证机构公正性与公信力，下列说法正确的有？",
            options: ["认证机构应公正地开展认证活动，并识别、分析、评价和控制公正性风险", "公正性是指认证活动中保持客观、不偏不倚", "认证机构只要在收费上公平，就不必关注其他利益冲突", "认可、同行评审与信息公开有助于提升认证的公信力"],
            answer: [0, 1, 3],
            explain: "GB/T 27021.1 要求认证机构识别、分析、评价和控制公正性风险，最高管理者对公正性作出承诺，人员须报告影响公正性的利益关系；公正性涉及所有权、财务、人员、市场等多方面，C 错；认可与透明度是公信力的重要支撑。"
          }
        ]
      },
      isms: {
        pages: [
          { id: "2762", date: "2024-08", seq: [16, 13, 17, 10, 18, 19, 8, 20, 21, 22] },
          { id: "2302", date: "2024-03", seq: [8, 7, 9, 10, 7, 11, 12, 13, 14, 15] },
          { id: "1867", date: "2023-05", seq: [0, 1, 2, 3, 1, 4, 5, 6, 7, 4] }
        ],
        themes: [
          { id: "isms-risk-cia", name: "ISMS 目的·以风险管理保持 CIA", chapter: "s1", qs: ["ISM-S-051", "ISM-S-042"] },
          { id: "isms-leadership", name: "最高管理者·领导作用与承诺", chapter: "s2", qs: ["ISM-S-056", "ISM-S-062"] },
          { id: "isms-context", name: "组织环境（内外事项）", chapter: "s2", qs: ["ISM-J-019", "ISM-S-054"] },
          { id: "isms-policy", name: "信息安全方针", chapter: "s2", qs: ["ISM-S-006", "ISM-S-056"] },
          { id: "isms-interested", name: "相关方需求和期望", chapter: "s2", qs: ["ISM-S-055", "ISM-M-026"] },
          { id: "isms-secure-login", name: "安全登录与口令控制", chapter: "s3", qs: ["ISM-S-078", "ISM-S-108"] },
          { id: "isms-sdl", name: "软件开发生命周期安全", chapter: "s3", qs: ["ISM-S-084", "ISM-S-083"] },
          { id: "isms-risk-assess", name: "风险评估与评价（时机/方法）", chapter: "s4", qs: ["ISM-S-015", "ISM-J-006"] },
          { id: "isms-law-isp", name: "互联网信息服务管理办法", chapter: "s7", qs: ["ISM-S-146", "ISM-S-143"] },
          { id: "isms-cia", name: "信息安全基本属性（CIA）", chapter: "s1", qs: ["ISM-S-037", "ISM-S-038"] },
          { id: "isms-malware", name: "恶意代码与病毒防护", chapter: "s5", qs: ["ISM-S-013", "ISM-M-042"] },
          { id: "isms-gb17859", name: "GB 17859 安全等级保护", chapter: "s6", qs: ["ISM-S-025", "ISM-M-045"] },
          { id: "isms-net-bind", name: "网络接入控制（IP/MAC 绑定）", chapter: "s5", qs: ["ISM-S-011", "ISM-M-007"] },
          { id: "isms-firewall", name: "防火墙与 DMZ 隔离", chapter: "s5", qs: ["ISM-S-080", "ISM-J-043"] },
          { id: "isms-duties", name: "最高管理层·职责与权限", chapter: "s2", qs: ["ISM-S-057", "ISM-J-022"] },
          { id: "isms-law-secret", name: "保守国家秘密法·保密期限", chapter: "s7", qs: ["ISM-S-147", "ISM-J-051"] },
          { id: "isms-targets", name: "信息安全目标", chapter: "s2", qs: ["ISM-M-003", "ISM-S-069"] },
          { id: "isms-asset-value", name: "信息资产价值（业务敏感度）", chapter: "s3", qs: ["ISM-J-013", "ISM-J-035"] },
          { id: "isms-audit-finding", name: "ISMS 审核发现", chapter: "s6", qs: ["ISM-S-060", "ISM-S-031"] },
          { id: "isms-law-sys", name: "计算机信息系统安全保护条例", chapter: "s7", qs: ["ISM-S-028", "ISM-M-050"] },
          { id: "isms-effectiveness", name: "绩效测量与有效性（GB/T 31497）", chapter: "s6", qs: ["ISM-M-012", "ISM-J-023"] },
          { id: "isms-event-class", name: "网络安全事件分类（DDoS）", chapter: "s6", qs: ["ISM-S-026", "ISM-J-009"] },
          { id: "isms-history", name: "信息安全发展阶段（通信保密）", chapter: "s1", qs: ["ISM-S-053", "ISM-M-017"] }
        ],
        outline: {
          no: "CCAA-TR-110-02:2026", edition: "第 2 版第 1 次修订", published: "2026-03-05", effective: "2026-03-06",
          notes: [
            "现行大纲是第 2 版第 1 次修订，2026-03-05 发布、2026-03-06 实施；已分析的 3 个资料页（2023-05、2024-03、2024-08）全部早于实施日，旧题与现行大纲的对应关系需逐题核对。",
            "第三方页面自身在 2023 年 05 月资料（编号 1867）的个别题目旁标注「老标准题目，新标准无此条款」；2024 年 08 月资料（编号 2762）还标有其他年份，不能确定为单场原卷（资料索引亦如此注明）。",
            "跨页重复集中在风险评估（讲义 s4，3 次覆盖 2 页）、恶意代码防护（s5）、防火墙与 DMZ（s5）与互联网信息服务管理办法（s7）；最高管理者职责与信息安全目标也值得回读 s2。",
            "法规类与 GB 17859 等级保护类主题按现行有效版本核对；优先对照 2026 年 3 月修订大纲的考试范围复习。"
          ]
        },
        variants: [
          {
            id: "tv-ism-1", theme: "isms-firewall", chapter: "s5", type: "single",
            stem: "关于防火墙与 DMZ（隔离区）的部署，下列描述正确的是？",
            options: ["DMZ 位于内网与外网之间，通常放置对外提供服务的服务器并受访问控制策略限制", "DMZ 服务器应直接放在内网核心区，不需要任何隔离", "防火墙只能过滤 IP 地址，不能限制端口和协议", "防火墙的主要功能是查杀病毒文件"],
            answer: [0],
            explain: "DMZ 是内外网之间的缓冲隔离区，面向外部访问的服务器通常部署在 DMZ，并按策略受控访问内网；防火墙依据安全策略对 IP、端口、协议、应用等进行访问控制，不是杀毒软件，因此 B、C、D 错。"
          },
          {
            id: "tv-ism-2", theme: "isms-risk-assess", chapter: "s4", type: "multi",
            stem: "关于 GB/T 22080 中的风险评估，下列说法正确的有？",
            options: ["组织应规定并应用信息安全风险评估过程", "风险评估包括确定、分析并评价信息安全风险", "风险评估结果应作为风险处置和选择控制措施的输入", "ISMS 建立后只需评估一次，之后不需要再评估"],
            answer: [0, 1, 2],
            explain: "GB/T 22080 第 6.1.2 要求规定并应用风险评估过程，识别、分析并评价信息安全风险，评估结果用于风险处置与控制选择；同时要求在策划的间隔或发生重大变化时再次评估，并在第 9 章监视、测量与评审，D 错。"
          }
        ]
      }
    },
    catalog: {
      general: [
        { id: "2755", label: "2024年08月认证通用基础", analyzed: true },
        { id: "2268", label: "2024年03月认证通用基础", analyzed: false },
        { id: "1950", label: "2023年10月认证通用基础", analyzed: true },
        { id: "1491", label: "2023年05月认证通用基础", analyzed: true },
        { id: "1231", label: "2022年12月认证通用基础", analyzed: false },
        { id: "808", label: "2022年07月认证通用基础", analyzed: false },
        { id: "1632", label: "2021年10月认证通用基础", analyzed: false },
        { id: "1628", label: "2021年05月认证通用基础", analyzed: false }
      ],
      itsms: [
        { id: "3770", label: "2025年10月信息技术服务管理体系", analyzed: true },
        { id: "2761", label: "2024年08月信息技术服务管理体系", analyzed: true },
        { id: "2358", label: "2024年03月信息技术服务管理体系", analyzed: true },
        { id: "2554", label: "2023年10月信息技术服务管理体系", analyzed: true },
        { id: "1878", label: "2023年05月信息技术服务管理体系", analyzed: false },
        { id: "1275", label: "2023年01月信息技术服务管理体系", analyzed: false },
        { id: "1357", label: "2018年12月信息技术服务管理体系", analyzed: false },
        { id: "1374", label: "2018年06月信息技术服务管理体系", analyzed: false },
        { id: "1367", label: "2017年12月信息技术服务管理体系", analyzed: false },
        { id: "1369", label: "2017年06月信息技术服务管理体系", analyzed: false },
        { id: "1375", label: "2016年12月信息技术服务管理体系", analyzed: false },
        { id: "1381", label: "2015年12月信息技术服务管理体系", analyzed: false }
      ],
      qms: [
        { id: "2274", label: "2024年03月质量管理体系基础", analyzed: true },
        { id: "1952", label: "2023年10月质量管理体系基础", analyzed: true },
        { id: "1617", label: "2023年05月质量管理体系基础", analyzed: true },
        { id: "1587", label: "2022年12月质量管理体系基础", analyzed: false },
        { id: "785", label: "2022年07月质量管理体系基础", analyzed: false },
        { id: "321", label: "2021年10月质量管理体系基础", analyzed: false },
        { id: "320", label: "2021年05月质量管理体系基础", analyzed: false },
        { id: "46", label: "2020年11月质量管理体系基础", analyzed: false },
        { id: "47", label: "2019年11月质量管理体系基础", analyzed: false },
        { id: "48", label: "2019年05月质量管理体系基础", analyzed: false },
        { id: "49", label: "2018年12月质量管理体系基础", analyzed: false },
        { id: "50", label: "2018年09月质量管理体系基础", analyzed: false },
        { id: "51", label: "2018年06月质量管理体系基础", analyzed: false },
        { id: "55", label: "2018年03月质量管理体系基础", analyzed: false },
        { id: "57", label: "2017年12月质量管理体系基础", analyzed: false },
        { id: "56", label: "2017年09月质量管理体系基础", analyzed: false },
        { id: "59", label: "2017年06月质量管理体系基础", analyzed: false },
        { id: "58", label: "2017年03月质量管理体系基础", analyzed: false },
        { id: "60", label: "2016年09月质量管理体系基础", analyzed: false },
        { id: "61", label: "2016年06月质量管理体系基础", analyzed: false }
      ],
      mgmt: [
        { id: "1968", label: "管理体系基础-历年案例分析", analyzed: false },
        { id: "2271", label: "2024年03月管理体系认证基础", analyzed: true },
        { id: "1951", label: "2023年10月管理体系认证基础", analyzed: true },
        { id: "1625", label: "2023年05月管理体系认证基础", analyzed: true },
        { id: "1232", label: "2022年12月管理体系认证基础", analyzed: false },
        { id: "784", label: "2022年07月管理体系认证基础", analyzed: false },
        { id: "1618", label: "2021年10月管理体系认证基础", analyzed: false },
        { id: "1619", label: "2021年05月管理体系认证基础", analyzed: false }
      ],
      isms: [
        { id: "2762", label: "2024年08月信息安全管理体系", analyzed: true },
        { id: "2302", label: "2024年03月信息安全管理体系", analyzed: true },
        { id: "2555", label: "2023年10月信息安全管理体系", analyzed: false },
        { id: "1867", label: "2023年05月信息安全管理体系", analyzed: true },
        { id: "1310", label: "2022年12月信息安全管理体系", analyzed: false },
        { id: "1332", label: "2021年10月信息安全管理体系", analyzed: false },
        { id: "1537", label: "2021年05月信息安全管理体系", analyzed: false },
        { id: "1319", label: "2020年11月信息安全管理体系", analyzed: false },
        { id: "1329", label: "2019年11月信息安全管理体系", analyzed: false },
        { id: "1536", label: "2019年05月信息安全管理体系", analyzed: false },
        { id: "1316", label: "2018年09月信息安全管理体系", analyzed: false },
        { id: "1333", label: "2018年03月信息安全管理体系", analyzed: false },
        { id: "1315", label: "2017年09月信息安全管理体系", analyzed: false },
        { id: "1328", label: "2017年03月信息安全管理体系", analyzed: false },
        { id: "1303", label: "2016年12月信息安全管理体系", analyzed: false },
        { id: "1297", label: "2016年06月信息安全管理体系", analyzed: false },
        { id: "1318", label: "2015年12月信息安全管理体系", analyzed: false }
      ]
    }
  };
})();
