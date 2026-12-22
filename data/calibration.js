/*
 * 研习室 · CCAA 五科备考站 —— 历史考点校准卷数据（历史样本单独统计）
 * 自动生成：node tools/build-calibration.mjs（零依赖、离线、确定性；--check 只校验不写盘）
 * 请勿手工修改本文件；如需调整人工归类、依据或算法，请改生成器后重新生成。
 *
 * 内容边界：
 *   1) 只保存人工归类的「题序 → 题型 / 章节 / 主题 / 依据」、大纲与差异说明、组卷规则与原题库题号数组；
 *   2) 不保存、不复制任何第三方题面、选项或答案，也不包含第三方页面 HTML；
 *   3) 独立于 data/trends.js 的 160 条公开预览分析，任何统计都不合并、不叠加；
 *   4) 新卷全部复用本站原题库既有题目（不改题干、选项、答案、解析或分值），可能与其他固定卷重合；
 *      不修改题库、25 套固定卷、默认卷号、学习进度、错题本或旧考试记录。
 */
(function () {
  "use strict";
  const CCAA = (globalThis.CCAA = globalThis.CCAA || {});
  CCAA.CALIBRATION = {
  "updated": "2026-12-22",
  "paperKind": "calibration",
  "outlineUrl": "https://www.ccaa.org.cn/#/ksdg",
  "subjectIds": [
    "general",
    "itsms"
  ],
  "subjects": {
    "general": {
      "subject": "general",
      "name": "认证通用基础",
      "short": "通用基础",
      "title": "历史校准卷（2024-08）",
      "date": "2024-08",
      "dateLabel": "2024 年 08 月",
      "paperId": "cal-general",
      "sample": {
        "label": "通用基础 2024-08 历史样本（原页题号 1–62）",
        "sources": [
          {
            "role": "主要来源",
            "label": "网易号转载页 · 2024-08",
            "url": "https://m.163.com/dy/article/JA77LKQS0518VDS4.html",
            "note": "第三方公开转载页，未核实为官方原卷"
          }
        ],
        "total": 62,
        "usableObjective": 49,
        "counts": {
          "usable": 49,
          "no-options": 3,
          "missing": 8,
          "essay": 2
        },
        "typeCounts": {
          "single": 30,
          "multi": 20,
          "judge": 10,
          "essay": 2
        },
        "typeSections": [
          {
            "type": "single",
            "from": 1,
            "to": 30
          },
          {
            "type": "multi",
            "from": 31,
            "to": 50
          },
          {
            "type": "judge",
            "from": 51,
            "to": 60
          },
          {
            "type": "essay",
            "from": 61,
            "to": 62
          }
        ],
        "differences": [
          "来源为 2024 年 08 月第三方公开转载页（原页题号 1–62），早于现行大纲 CCAA-TR-101-02:2025（2025-03-04 发布、2025-06-01 实施）。",
          "第 20、25、49 题原页缺选项：只保留题序、章节与主题，仅展示、不参与任何组卷权重；第 26–30、50、59、60 题整题缺失，不计入样本；第 61、62 题为问答，单独展示、不进入客观题权重。",
          "原卷按题号分段标注题型：第 1–30 题单选、31–50 题多选、51–60 题判断、61–62 题问答（其中缺失题仍按所在分段标注题型）；可用客观题共 49 条。",
          "历史题面、选项与答案一律不复制进站内，只记录人工归类的主题、章节与依据；旧版样本不用于推断现行命题规律。",
          "旧版资料涉及的标准与法规以现行有效版本为准；本页历史样本单独统计，不并入历年考情分析的 160 条统计，也不与之相加。"
        ]
      },
      "chapters": [
        {
          "id": "g1",
          "no": 1,
          "title": "合格评定基本概念与术语"
        },
        {
          "id": "g2",
          "no": 2,
          "title": "国家质量基础设施（NQI）"
        },
        {
          "id": "g3",
          "no": 3,
          "title": "合格评定工具箱"
        },
        {
          "id": "g4",
          "no": 4,
          "title": "合格评定功能法与认证监督"
        },
        {
          "id": "g5",
          "no": 5,
          "title": "认证类型、制度与认证机构"
        },
        {
          "id": "g6",
          "no": 6,
          "title": "检验检测与认可"
        },
        {
          "id": "g7",
          "no": 7,
          "title": "审核通用知识与审核流程"
        },
        {
          "id": "g8",
          "no": 8,
          "title": "合格评定相关法律法规"
        }
      ],
      "items": [
        {
          "seq": 1,
          "type": "single",
          "status": "usable",
          "chapter": 3,
          "chapterId": "g3",
          "theme": "工具箱层次",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.4 b) 工具箱标准的功能、分类"
          }
        },
        {
          "seq": 2,
          "type": "single",
          "status": "usable",
          "chapter": 5,
          "chapterId": "g5",
          "theme": "认证类型",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.7 a) 认证类型及基本特征"
          }
        },
        {
          "seq": 3,
          "type": "single",
          "status": "usable",
          "chapter": 7,
          "chapterId": "g7",
          "theme": "审核发现",
          "basis": {
            "kind": "clause",
            "text": "GB/T 19011-2021 6.4.8（审核发现）"
          }
        },
        {
          "seq": 4,
          "type": "single",
          "status": "usable",
          "chapter": 4,
          "chapterId": "g4",
          "theme": "选取抽样",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.5 a) 功能法「选取」环节"
          }
        },
        {
          "seq": 5,
          "type": "single",
          "status": "usable",
          "chapter": 5,
          "chapterId": "g5",
          "theme": "认证制度",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.7 b) 认证制度与认证方案"
          }
        },
        {
          "seq": 6,
          "type": "single",
          "status": "usable",
          "chapter": 1,
          "chapterId": "g1",
          "theme": "评定主体",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.1（合格评定的活动、对象、依据、性质）"
          }
        },
        {
          "seq": 7,
          "type": "single",
          "status": "usable",
          "chapter": 3,
          "chapterId": "g3",
          "theme": "认证机构要求文件分类",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.4 c) 工具箱主要标准的结构及内容"
          }
        },
        {
          "seq": 8,
          "type": "single",
          "status": "usable",
          "chapter": 3,
          "chapterId": "g3",
          "theme": "符合性标志文件分类",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.4 c) 工具箱主要标准的结构及内容"
          }
        },
        {
          "seq": 9,
          "type": "single",
          "status": "usable",
          "chapter": 5,
          "chapterId": "g5",
          "theme": "机构管理体系",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.7 d) 认证机构管理体系要求"
          }
        },
        {
          "seq": 10,
          "type": "single",
          "status": "usable",
          "chapter": 3,
          "chapterId": "g3",
          "theme": "标准转化",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.4 b) 工具箱标准的功能、分类"
          }
        },
        {
          "seq": 11,
          "type": "single",
          "status": "usable",
          "chapter": 4,
          "chapterId": "g4",
          "theme": "确定活动",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.5 a) 功能法「确定」环节"
          }
        },
        {
          "seq": 12,
          "type": "single",
          "status": "usable",
          "chapter": 4,
          "chapterId": "g4",
          "theme": "确定目的",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.5 a) 功能法「确定」环节"
          }
        },
        {
          "seq": 13,
          "type": "single",
          "status": "usable",
          "chapter": 8,
          "chapterId": "g8",
          "theme": "检验检测资质认定",
          "basis": {
            "kind": "law",
            "text": "《检验检测机构资质认定管理办法》等（大纲 3.1.8 d)；法规以现行有效版本为准）"
          }
        },
        {
          "seq": 14,
          "type": "single",
          "status": "usable",
          "chapter": 2,
          "chapterId": "g2",
          "theme": "国家质量基础设施",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.3（国家质量基础设施 NQI）"
          }
        },
        {
          "seq": 15,
          "type": "single",
          "status": "usable",
          "chapter": 7,
          "chapterId": "g7",
          "theme": "现场干扰",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.2.4（审核活动实施阶段）"
          }
        },
        {
          "seq": 16,
          "type": "single",
          "status": "usable",
          "chapter": 4,
          "chapterId": "g4",
          "theme": "功能法环节",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.5 a) 功能法各环节的内涵与相互关系"
          }
        },
        {
          "seq": 17,
          "type": "single",
          "status": "usable",
          "chapter": 4,
          "chapterId": "g4",
          "theme": "抽样目的",
          "basis": {
            "kind": "clause",
            "text": "GB/T 19011-2021 附录 A.6（抽样）"
          }
        },
        {
          "seq": 18,
          "type": "single",
          "status": "usable",
          "chapter": 7,
          "chapterId": "g7",
          "theme": "审核抽样",
          "basis": {
            "kind": "clause",
            "text": "GB/T 19011-2021 附录 A.6（抽样）"
          }
        },
        {
          "seq": 19,
          "type": "single",
          "status": "usable",
          "chapter": 7,
          "chapterId": "g7",
          "theme": "审核指南",
          "basis": {
            "kind": "standard",
            "text": "GB/T 19011-2021《管理体系审核指南》（未附具体条款；大纲 3.2）"
          }
        },
        {
          "seq": 20,
          "type": "single",
          "status": "no-options",
          "chapter": 5,
          "chapterId": "g5",
          "theme": "认证文件签署",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.7 c) 认证机构的结构要求与通用要求"
          }
        },
        {
          "seq": 21,
          "type": "single",
          "status": "usable",
          "chapter": 2,
          "chapterId": "g2",
          "theme": "计量",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.3 b) 计量的概念、分类及发展"
          }
        },
        {
          "seq": 22,
          "type": "single",
          "status": "usable",
          "chapter": 4,
          "chapterId": "g4",
          "theme": "选取",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.5 a) 功能法「选取」环节"
          }
        },
        {
          "seq": 23,
          "type": "single",
          "status": "usable",
          "chapter": 6,
          "chapterId": "g6",
          "theme": "认可体系",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.9（认可的概念、制度与程序）"
          }
        },
        {
          "seq": 24,
          "type": "single",
          "status": "usable",
          "chapter": 6,
          "chapterId": "g6",
          "theme": "认可机构要求",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.9 c)/f) 认可机构及相关定义"
          }
        },
        {
          "seq": 25,
          "type": "single",
          "status": "no-options",
          "chapter": 6,
          "chapterId": "g6",
          "theme": "复评监督",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.9 e) 认可的程序及要求"
          }
        },
        {
          "seq": 26,
          "type": "single",
          "status": "missing",
          "chapter": 0,
          "chapterId": null,
          "theme": null,
          "basis": null
        },
        {
          "seq": 27,
          "type": "single",
          "status": "missing",
          "chapter": 0,
          "chapterId": null,
          "theme": null,
          "basis": null
        },
        {
          "seq": 28,
          "type": "single",
          "status": "missing",
          "chapter": 0,
          "chapterId": null,
          "theme": null,
          "basis": null
        },
        {
          "seq": 29,
          "type": "single",
          "status": "missing",
          "chapter": 0,
          "chapterId": null,
          "theme": null,
          "basis": null
        },
        {
          "seq": 30,
          "type": "single",
          "status": "missing",
          "chapter": 0,
          "chapterId": null,
          "theme": null,
          "basis": null
        },
        {
          "seq": 31,
          "type": "multi",
          "status": "usable",
          "chapter": 1,
          "chapterId": "g1",
          "theme": "信任关系",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.2（合格评定术语与定义）"
          }
        },
        {
          "seq": 32,
          "type": "multi",
          "status": "usable",
          "chapter": 1,
          "chapterId": "g1",
          "theme": "合格评定方案",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.7 b) 认证制度与认证方案"
          }
        },
        {
          "seq": 33,
          "type": "multi",
          "status": "usable",
          "chapter": 1,
          "chapterId": "g1",
          "theme": "评定活动",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.1（合格评定的活动、对象、依据、性质）"
          }
        },
        {
          "seq": 34,
          "type": "multi",
          "status": "usable",
          "chapter": 7,
          "chapterId": "g7",
          "theme": "审核原则",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.2.1（审核的概念、术语、特征与原则）"
          }
        },
        {
          "seq": 35,
          "type": "multi",
          "status": "usable",
          "chapter": 1,
          "chapterId": "g1",
          "theme": "评定目的",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.1（合格评定在国民经济中的定位、作用）"
          }
        },
        {
          "seq": 36,
          "type": "multi",
          "status": "usable",
          "chapter": 3,
          "chapterId": "g3",
          "theme": "技术功能文件",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.4 c) 工具箱主要标准的结构及内容"
          }
        },
        {
          "seq": 37,
          "type": "multi",
          "status": "usable",
          "chapter": 8,
          "chapterId": "g8",
          "theme": "认证认可条例",
          "basis": {
            "kind": "law",
            "text": "《中华人民共和国认证认可条例》（大纲 3.3；法规以现行有效版本为准）"
          }
        },
        {
          "seq": 38,
          "type": "multi",
          "status": "usable",
          "chapter": 4,
          "chapterId": "g4",
          "theme": "复核",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.5 a) 功能法「复核」环节"
          }
        },
        {
          "seq": 39,
          "type": "multi",
          "status": "usable",
          "chapter": 2,
          "chapterId": "g2",
          "theme": "质量基础设施",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.3 e) 我国的 NQI 体系"
          }
        },
        {
          "seq": 40,
          "type": "multi",
          "status": "usable",
          "chapter": 7,
          "chapterId": "g7",
          "theme": "审核方案管理",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.2.2（审核方案与审核计划）"
          }
        },
        {
          "seq": 41,
          "type": "multi",
          "status": "usable",
          "chapter": 5,
          "chapterId": "g5",
          "theme": "认证机构原则",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.7 c) 认证机构的认证原则与通用要求"
          }
        },
        {
          "seq": 42,
          "type": "multi",
          "status": "usable",
          "chapter": 7,
          "chapterId": "g7",
          "theme": "不符合评审",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.2.4（审核活动实施与后续活动）"
          }
        },
        {
          "seq": 43,
          "type": "multi",
          "status": "usable",
          "chapter": 8,
          "chapterId": "g8",
          "theme": "认证活动法定要求",
          "basis": {
            "kind": "law",
            "text": "《中华人民共和国认证认可条例》《认证机构管理办法》等（大纲 3.3；法规以现行有效版本为准）"
          }
        },
        {
          "seq": 44,
          "type": "multi",
          "status": "usable",
          "chapter": 4,
          "chapterId": "g4",
          "theme": "抽样控制",
          "basis": {
            "kind": "clause",
            "text": "GB/T 19011-2021 附录 A.6（抽样）"
          }
        },
        {
          "seq": 45,
          "type": "multi",
          "status": "usable",
          "chapter": 8,
          "chapterId": "g8",
          "theme": "证书与标志管理",
          "basis": {
            "kind": "law",
            "text": "《认证证书和认证标志管理办法》等（大纲 3.3；法规以现行有效版本为准）"
          }
        },
        {
          "seq": 46,
          "type": "multi",
          "status": "usable",
          "chapter": 4,
          "chapterId": "g4",
          "theme": "功能法应用",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.5 c) 合格评定功能法在认证过程中的应用"
          }
        },
        {
          "seq": 47,
          "type": "multi",
          "status": "usable",
          "chapter": 3,
          "chapterId": "g3",
          "theme": "CASCO",
          "basis": {
            "kind": "standard",
            "text": "ISO/CASCO 合格评定工具箱（大纲 3.1.4；只列标准/组织名）"
          }
        },
        {
          "seq": 48,
          "type": "multi",
          "status": "usable",
          "chapter": 6,
          "chapterId": "g6",
          "theme": "检验人员能力",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.8 c) 检验机构、检测机构能力的通用要求"
          }
        },
        {
          "seq": 49,
          "type": "multi",
          "status": "no-options",
          "chapter": 4,
          "chapterId": "g4",
          "theme": "评价技术",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.6（合格评定有关技术/方法）"
          }
        },
        {
          "seq": 50,
          "type": "multi",
          "status": "missing",
          "chapter": 0,
          "chapterId": null,
          "theme": null,
          "basis": null
        },
        {
          "seq": 51,
          "type": "judge",
          "status": "usable",
          "chapter": 4,
          "chapterId": "g4",
          "theme": "监督",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.5 b) 认证监督的基本概念与方法"
          }
        },
        {
          "seq": 52,
          "type": "judge",
          "status": "usable",
          "chapter": 4,
          "chapterId": "g4",
          "theme": "功能法共性",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.5 a) 功能法各环节的内涵、特征、方法"
          }
        },
        {
          "seq": 53,
          "type": "judge",
          "status": "usable",
          "chapter": 4,
          "chapterId": "g4",
          "theme": "证实",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.5 a) 功能法「决定与证明」环节"
          }
        },
        {
          "seq": 54,
          "type": "judge",
          "status": "usable",
          "chapter": 5,
          "chapterId": "g5",
          "theme": "人员认证辨析",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.7 a) 认证类型（含人员认证）"
          }
        },
        {
          "seq": 55,
          "type": "judge",
          "status": "usable",
          "chapter": 7,
          "chapterId": "g7",
          "theme": "审核记录",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.2.4（审核报告的编制和分发）"
          }
        },
        {
          "seq": 56,
          "type": "judge",
          "status": "usable",
          "chapter": 7,
          "chapterId": "g7",
          "theme": "审核方案变更",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.2.2（审核方案的实施、评审和改进）"
          }
        },
        {
          "seq": 57,
          "type": "judge",
          "status": "usable",
          "chapter": 5,
          "chapterId": "g5",
          "theme": "认证决定",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.7 d) 认证过程要求"
          }
        },
        {
          "seq": 58,
          "type": "judge",
          "status": "usable",
          "chapter": 7,
          "chapterId": "g7",
          "theme": "轮班审核",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.2.3（审核技术、审核方法与审核流程）"
          }
        },
        {
          "seq": 59,
          "type": "judge",
          "status": "missing",
          "chapter": 0,
          "chapterId": null,
          "theme": null,
          "basis": null
        },
        {
          "seq": 60,
          "type": "judge",
          "status": "missing",
          "chapter": 0,
          "chapterId": null,
          "theme": null,
          "basis": null
        },
        {
          "seq": 61,
          "type": "essay",
          "status": "essay",
          "chapter": 7,
          "chapterId": "g7",
          "theme": "审核组组成",
          "basis": {
            "kind": "clause",
            "text": "GB/T 19011-2021 5.5.4（审核组的选择）"
          }
        },
        {
          "seq": 62,
          "type": "essay",
          "status": "essay",
          "chapter": 4,
          "chapterId": "g4",
          "theme": "确定活动举例",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-101-02:2025 大纲 3.1.5 a) 功能法「确定」环节"
          }
        }
      ],
      "compare": {
        "rows": [
          {
            "id": "g1",
            "no": 1,
            "title": "合格评定基本概念与术语",
            "paper1": 9,
            "fixedAvg": 7.8,
            "sample": 5,
            "newPaper": 7
          },
          {
            "id": "g2",
            "no": 2,
            "title": "国家质量基础设施（NQI）",
            "paper1": 7,
            "fixedAvg": 7.6,
            "sample": 3,
            "newPaper": 6
          },
          {
            "id": "g3",
            "no": 3,
            "title": "合格评定工具箱",
            "paper1": 8,
            "fixedAvg": 7.8,
            "sample": 6,
            "newPaper": 8
          },
          {
            "id": "g4",
            "no": 4,
            "title": "合格评定功能法与认证监督",
            "paper1": 6,
            "fixedAvg": 7.6,
            "sample": 12,
            "newPaper": 11
          },
          {
            "id": "g5",
            "no": 5,
            "title": "认证类型、制度与认证机构",
            "paper1": 7,
            "fixedAvg": 7.4,
            "sample": 6,
            "newPaper": 7
          },
          {
            "id": "g6",
            "no": 6,
            "title": "检验检测与认可",
            "paper1": 9,
            "fixedAvg": 7.4,
            "sample": 3,
            "newPaper": 5
          },
          {
            "id": "g7",
            "no": 7,
            "title": "审核通用知识与审核流程",
            "paper1": 6,
            "fixedAvg": 7.2,
            "sample": 10,
            "newPaper": 10
          },
          {
            "id": "g8",
            "no": 8,
            "title": "合格评定相关法律法规",
            "paper1": 8,
            "fixedAvg": 7.2,
            "sample": 4,
            "newPaper": 6
          }
        ],
        "totals": {
          "paper1": 60,
          "fixedAvg": 60,
          "sample": 49,
          "newPaper": 60
        }
      },
      "paper": {
        "id": "cal-general",
        "subject": "general",
        "kind": "calibration",
        "title": "历史校准卷（2024-08）",
        "totalQuestions": 62,
        "score": 100,
        "objectiveCount": 60,
        "objectiveTypes": {
          "single": 30,
          "multi": 20,
          "judge": 10
        },
        "typeBreakdown": [
          {
            "type": "single",
            "count": 30,
            "score": 30,
            "unit": 1
          },
          {
            "type": "multi",
            "count": 20,
            "score": 40,
            "unit": 2
          },
          {
            "type": "judge",
            "count": 10,
            "score": 10,
            "unit": 1
          },
          {
            "type": "essay",
            "count": 2,
            "score": 20,
            "unit": 10
          }
        ],
        "subjective": [
          {
            "qid": "GEN-E-001",
            "type": "essay",
            "chapter": "g7",
            "chapterNo": 7,
            "score": 10,
            "reason": "问答题 · 第 7 章优先：审核流程与审核发现，贴合历史主题「审核发现 / 审核原则」"
          },
          {
            "qid": "GEN-E-006",
            "type": "essay",
            "chapter": "g4",
            "chapterNo": 4,
            "score": 10,
            "reason": "问答题 · 第 4 章优先：功能法环节与认证监督，贴合历史主题「功能法环节 / 监督」"
          }
        ],
        "allocation": {
          "g1": 7,
          "g2": 6,
          "g3": 8,
          "g4": 11,
          "g5": 7,
          "g6": 5,
          "g7": 10,
          "g8": 6
        },
        "matrix": {
          "g1": {
            "single": 4,
            "multi": 2,
            "judge": 1
          },
          "g2": {
            "single": 3,
            "multi": 2,
            "judge": 1
          },
          "g3": {
            "single": 4,
            "multi": 3,
            "judge": 1
          },
          "g4": {
            "single": 5,
            "multi": 4,
            "judge": 2
          },
          "g5": {
            "single": 4,
            "multi": 2,
            "judge": 1
          },
          "g6": {
            "single": 2,
            "multi": 2,
            "judge": 1
          },
          "g7": {
            "single": 5,
            "multi": 3,
            "judge": 2
          },
          "g8": {
            "single": 3,
            "multi": 2,
            "judge": 1
          }
        },
        "mix": [
          {
            "id": "g1",
            "no": 1,
            "sample": 5,
            "fixedAvg": 7.8,
            "mixRaw": 6.9612,
            "newPaper": 7
          },
          {
            "id": "g2",
            "no": 2,
            "sample": 3,
            "fixedAvg": 7.6,
            "mixRaw": 5.6367,
            "newPaper": 6
          },
          {
            "id": "g3",
            "no": 3,
            "sample": 6,
            "fixedAvg": 7.8,
            "mixRaw": 7.5735,
            "newPaper": 8
          },
          {
            "id": "g4",
            "no": 4,
            "sample": 12,
            "fixedAvg": 7.6,
            "mixRaw": 11.1469,
            "newPaper": 11
          },
          {
            "id": "g5",
            "no": 5,
            "sample": 6,
            "fixedAvg": 7.4,
            "mixRaw": 7.3735,
            "newPaper": 7
          },
          {
            "id": "g6",
            "no": 6,
            "sample": 3,
            "fixedAvg": 7.4,
            "mixRaw": 5.5367,
            "newPaper": 5
          },
          {
            "id": "g7",
            "no": 7,
            "sample": 10,
            "fixedAvg": 7.2,
            "mixRaw": 9.7224,
            "newPaper": 10
          },
          {
            "id": "g8",
            "no": 8,
            "sample": 4,
            "fixedAvg": 7.2,
            "mixRaw": 6.049,
            "newPaper": 6
          }
        ],
        "seed": 202408,
        "questions": [
          "GEN-S-035",
          "GEN-S-002",
          "GEN-S-004",
          "GEN-S-039",
          "GEN-S-008",
          "GEN-S-063",
          "GEN-S-067",
          "GEN-S-080",
          "GEN-S-012",
          "GEN-S-011",
          "GEN-S-068",
          "GEN-S-089",
          "GEN-S-087",
          "GEN-S-085",
          "GEN-S-013",
          "GEN-S-101",
          "GEN-S-017",
          "GEN-S-102",
          "GEN-S-116",
          "GEN-S-113",
          "GEN-S-021",
          "GEN-S-131",
          "GEN-S-024",
          "GEN-S-148",
          "GEN-S-149",
          "GEN-S-144",
          "GEN-S-025",
          "GEN-S-030",
          "GEN-S-160",
          "GEN-S-162",
          "GEN-M-032",
          "GEN-M-026",
          "GEN-M-037",
          "GEN-M-043",
          "GEN-M-055",
          "GEN-M-050",
          "GEN-M-045",
          "GEN-M-011",
          "GEN-M-066",
          "GEN-M-062",
          "GEN-M-058",
          "GEN-M-076",
          "GEN-M-077",
          "GEN-M-083",
          "GEN-M-080",
          "GEN-M-018",
          "GEN-M-098",
          "GEN-M-089",
          "GEN-M-100",
          "GEN-M-020",
          "GEN-J-015",
          "GEN-J-018",
          "GEN-J-011",
          "GEN-J-028",
          "GEN-J-032",
          "GEN-J-035",
          "GEN-J-042",
          "GEN-J-044",
          "GEN-J-009",
          "GEN-J-051",
          "GEN-E-001",
          "GEN-E-006"
        ],
        "coverage": {
          "reusedBankQuestions": 62,
          "bankTotal": 336,
          "withFixedPapers": {
            "p1": 9,
            "p2": 12,
            "p3": 4,
            "p4": 14,
            "p5": 13
          }
        },
        "answerShape": {
          "single": {
            "A": 7,
            "B": 8,
            "C": 7,
            "D": 8
          },
          "singleMaxRun": 3,
          "multiSizes": {
            "2": 10,
            "3": 10
          },
          "multiPatterns": {
            "BD": 3,
            "ADE": 2,
            "BCE": 1,
            "AB": 2,
            "BCD": 1,
            "ABC": 1,
            "AC": 1,
            "ACE": 3,
            "ABD": 2,
            "BC": 2,
            "AD": 1,
            "CD": 1
          },
          "judgeTrue": 5,
          "judgeTotal": 10
        }
      }
    },
    "itsms": {
      "subject": "itsms",
      "name": "信息技术服务管理体系基础",
      "short": "IT 服务",
      "title": "历史校准卷（2024-03）",
      "date": "2024-03",
      "dateLabel": "2024 年 03 月",
      "paperId": "cal-itsms",
      "sample": {
        "label": "IT 服务 2024-03 历史样本（主来源 65 题）",
        "sources": [
          {
            "role": "主要来源",
            "label": "知乎专栏 · 2024-03（题序以本页为准）",
            "url": "https://zhuanlan.zhihu.com/p/710569703",
            "note": "第三方公开专栏页，未核实为官方原卷"
          },
          {
            "role": "交叉参考",
            "label": "知乎专栏 · 2024-03（同月另一版，不重复计）",
            "url": "https://zhuanlan.zhihu.com/p/688540048",
            "note": "两版题序有异，仅作交叉参考，不重复计入样本"
          }
        ],
        "total": 65,
        "usableObjective": 65,
        "counts": {
          "usable": 65
        },
        "typeCounts": {
          "single": 40,
          "multi": 15,
          "judge": 10
        },
        "typeSections": [
          {
            "type": "single",
            "from": 1,
            "to": 40
          },
          {
            "type": "multi",
            "from": 41,
            "to": 55
          },
          {
            "type": "judge",
            "from": 56,
            "to": 65
          }
        ],
        "differences": [
          "主来源为 2024 年 03 月第三方公开专栏页（共 65 题）；同月另一版仅作交叉参考，两版题序有异，不重复计。样本早于现行大纲 CCAA-TR-111-02:2025（2025-03-04 发布、2025-06-01 实施）。",
          "旧版样本 65 题全部为客观题：前 40 单选、41–55 多选、56–65 判断，无主观题；现行 IT 服务卷为 30 单选 + 10 多选 + 10 判断 + 2 问答 + 4 案例（满分 100）。",
          "旧版样本不得用来推测新版主观题（问答 / 案例）的规律；新卷主观题完全按现行大纲与题型设置单独选取。",
          "样本各章数量（65 条）口径与现行卷客观题（50 条）不同，只能折算为章节比例后参与 50/50 混合，不能把 65 题按旧题型数量直接套到现行卷面。",
          "历史题面、选项与答案一律不复制进站内；第三方页面未核实为官方原卷，涉及的标准与法规以现行有效版本为准；本页历史样本单独统计，不并入历年考情分析的 160 条统计，也不叠加。"
        ]
      },
      "chapters": [
        {
          "id": "i1",
          "no": 1,
          "title": "ISO/IEC 20000 系列标准族与相关标准"
        },
        {
          "id": "i2",
          "no": 2,
          "title": "ISO/IEC 20000-1 服务管理体系要求"
        },
        {
          "id": "i3",
          "no": 3,
          "title": "服务管理过程与运行控制"
        },
        {
          "id": "i4",
          "no": 4,
          "title": "服务管理领域通用知识"
        },
        {
          "id": "i5",
          "no": 5,
          "title": "信息技术服务专业知识"
        },
        {
          "id": "i6",
          "no": 6,
          "title": "信息技术服务相关法律法规"
        }
      ],
      "items": [
        {
          "seq": 1,
          "type": "single",
          "status": "usable",
          "chapter": 2,
          "chapterId": "i2",
          "theme": "服务生命周期",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.1 b) ISO/IEC 20000-1:2018（服务管理体系要求）"
          }
        },
        {
          "seq": 2,
          "type": "single",
          "status": "usable",
          "chapter": 3,
          "chapterId": "i3",
          "theme": "云服务配置项",
          "basis": {
            "kind": "clause",
            "text": "ISO/IEC 20000-1:2018 8.2.6（配置管理）"
          }
        },
        {
          "seq": 3,
          "type": "single",
          "status": "usable",
          "chapter": 2,
          "chapterId": "i2",
          "theme": "记录定义",
          "basis": {
            "kind": "standard",
            "text": "ISO/IEC 20000-10:2018《概念和词汇》（未附具体条款）"
          }
        },
        {
          "seq": 4,
          "type": "single",
          "status": "usable",
          "chapter": 3,
          "chapterId": "i3",
          "theme": "配置更新",
          "basis": {
            "kind": "clause",
            "text": "ISO/IEC 20000-1:2018 8.2.6（配置管理）"
          }
        },
        {
          "seq": 5,
          "type": "single",
          "status": "usable",
          "chapter": 1,
          "chapterId": "i1",
          "theme": "认证周期",
          "basis": {
            "kind": "standard",
            "text": "ISO/IEC 20000-6（审核和认证机构要求；未附具体条款）"
          }
        },
        {
          "seq": 6,
          "type": "single",
          "status": "usable",
          "chapter": 3,
          "chapterId": "i3",
          "theme": "服务信息安全",
          "basis": {
            "kind": "clause",
            "text": "ISO/IEC 20000-1:2018 8.7.3（信息安全）"
          }
        },
        {
          "seq": 7,
          "type": "single",
          "status": "usable",
          "chapter": 3,
          "chapterId": "i3",
          "theme": "问题影响",
          "basis": {
            "kind": "clause",
            "text": "ISO/IEC 20000-1:2018 8.6.3（问题管理）"
          }
        },
        {
          "seq": 8,
          "type": "single",
          "status": "usable",
          "chapter": 5,
          "chapterId": "i5",
          "theme": "数据加密",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.2 b) 信息技术服务领域专业知识"
          }
        },
        {
          "seq": 9,
          "type": "single",
          "status": "usable",
          "chapter": 4,
          "chapterId": "i4",
          "theme": "描述统计",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.2 a) 1) 常用统计技术方法"
          }
        },
        {
          "seq": 10,
          "type": "single",
          "status": "usable",
          "chapter": 6,
          "chapterId": "i6",
          "theme": "等级保护",
          "basis": {
            "kind": "law",
            "text": "《信息安全等级保护管理办法》等（大纲 3.3 a) 5)；法规以现行有效版本为准）"
          }
        },
        {
          "seq": 11,
          "type": "single",
          "status": "usable",
          "chapter": 1,
          "chapterId": "i1",
          "theme": "联合实施指南",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.1 e) 3) ISO/IEC 20000-5（实施指南）"
          }
        },
        {
          "seq": 12,
          "type": "single",
          "status": "usable",
          "chapter": 2,
          "chapterId": "i2",
          "theme": "管理体系术语",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.1 a) ISO/IEC 20000-10:2018（概念和词汇）"
          }
        },
        {
          "seq": 13,
          "type": "single",
          "status": "usable",
          "chapter": 3,
          "chapterId": "i3",
          "theme": "发布定义",
          "basis": {
            "kind": "standard",
            "text": "ISO/IEC 20000-1:2018（发布与部署；未附具体条款）"
          }
        },
        {
          "seq": 14,
          "type": "single",
          "status": "usable",
          "chapter": 3,
          "chapterId": "i3",
          "theme": "事件升级",
          "basis": {
            "kind": "clause",
            "text": "ISO/IEC 20000-1:2018 8.6.1（事件管理）"
          }
        },
        {
          "seq": 15,
          "type": "single",
          "status": "usable",
          "chapter": 1,
          "chapterId": "i1",
          "theme": "二阶段审核组",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.1 e) 4) ISO/IEC 20000-6（审核和认证机构要求）"
          }
        },
        {
          "seq": 16,
          "type": "single",
          "status": "usable",
          "chapter": 2,
          "chapterId": "i2",
          "theme": "风险评估",
          "basis": {
            "kind": "standard",
            "text": "ISO/IEC 20000-1:2018（应对风险和机遇的措施；未附具体条款）"
          }
        },
        {
          "seq": 17,
          "type": "single",
          "status": "usable",
          "chapter": 5,
          "chapterId": "i5",
          "theme": "SSL",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.2 b) 信息技术服务领域专业知识"
          }
        },
        {
          "seq": 18,
          "type": "single",
          "status": "usable",
          "chapter": 5,
          "chapterId": "i5",
          "theme": "通信保护",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.2 b) 信息技术服务领域专业知识"
          }
        },
        {
          "seq": 19,
          "type": "single",
          "status": "usable",
          "chapter": 4,
          "chapterId": "i4",
          "theme": "RACI",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.2 a) 相关管理知识和技术（职责与角色）"
          }
        },
        {
          "seq": 20,
          "type": "single",
          "status": "usable",
          "chapter": 6,
          "chapterId": "i6",
          "theme": "计算机系统保护条例",
          "basis": {
            "kind": "law",
            "text": "《中华人民共和国计算机信息系统安全保护条例》等（大纲 3.3 a)；法规以现行有效版本为准）"
          }
        },
        {
          "seq": 21,
          "type": "single",
          "status": "usable",
          "chapter": 1,
          "chapterId": "i1",
          "theme": "系列标准用途",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.1（ISO/IEC 20000 系列标准）"
          }
        },
        {
          "seq": 22,
          "type": "single",
          "status": "usable",
          "chapter": 2,
          "chapterId": "i2",
          "theme": "过程定义",
          "basis": {
            "kind": "standard",
            "text": "ISO/IEC 20000-1:2018（服务管理体系及其过程；未附具体条款）"
          }
        },
        {
          "seq": 23,
          "type": "single",
          "status": "usable",
          "chapter": 2,
          "chapterId": "i2",
          "theme": "最高管理者",
          "basis": {
            "kind": "clause",
            "text": "ISO/IEC 20000-1:2018 5.1（领导作用和承诺）"
          }
        },
        {
          "seq": 24,
          "type": "single",
          "status": "usable",
          "chapter": 3,
          "chapterId": "i3",
          "theme": "配置管理库",
          "basis": {
            "kind": "clause",
            "text": "ISO/IEC 20000-1:2018 8.2.6（配置管理）"
          }
        },
        {
          "seq": 25,
          "type": "single",
          "status": "usable",
          "chapter": 5,
          "chapterId": "i5",
          "theme": "安全事件分级",
          "basis": {
            "kind": "standard",
            "text": "GB/T 20986《信息安全技术 网络安全事件分类分级指南》（大纲 3.1 c) 1)）"
          }
        },
        {
          "seq": 26,
          "type": "single",
          "status": "usable",
          "chapter": 3,
          "chapterId": "i3",
          "theme": "服务级别",
          "basis": {
            "kind": "clause",
            "text": "ISO/IEC 20000-1:2018 8.3.3（服务级别）"
          }
        },
        {
          "seq": 27,
          "type": "single",
          "status": "usable",
          "chapter": 3,
          "chapterId": "i3",
          "theme": "服务迁移",
          "basis": {
            "kind": "standard",
            "text": "ISO/IEC 20000-1:2018（服务设计、构建和转换；未附具体条款）"
          }
        },
        {
          "seq": 28,
          "type": "single",
          "status": "usable",
          "chapter": 5,
          "chapterId": "i5",
          "theme": "安全通告",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.2 b) 信息技术服务领域专业知识"
          }
        },
        {
          "seq": 29,
          "type": "single",
          "status": "usable",
          "chapter": 6,
          "chapterId": "i6",
          "theme": "关基采购协议",
          "basis": {
            "kind": "law",
            "text": "《关键信息基础设施安全保护条例》等（大纲 3.3 a)；法规以现行有效版本为准）"
          }
        },
        {
          "seq": 30,
          "type": "single",
          "status": "usable",
          "chapter": 6,
          "chapterId": "i6",
          "theme": "介质出入境",
          "basis": {
            "kind": "law",
            "text": "《中华人民共和国网络安全法》《数据安全法》等（大纲 3.3 a)；法规以现行有效版本为准）"
          }
        },
        {
          "seq": 31,
          "type": "single",
          "status": "usable",
          "chapter": 2,
          "chapterId": "i2",
          "theme": "标准适用性",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.1 b) ISO/IEC 20000-1:2018 / 3.1 e) 2) 20000-3"
          }
        },
        {
          "seq": 32,
          "type": "single",
          "status": "usable",
          "chapter": 2,
          "chapterId": "i2",
          "theme": "供方术语",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.1 a) ISO/IEC 20000-10:2018（概念和词汇）"
          }
        },
        {
          "seq": 33,
          "type": "single",
          "status": "usable",
          "chapter": 3,
          "chapterId": "i3",
          "theme": "服务目录",
          "basis": {
            "kind": "clause",
            "text": "ISO/IEC 20000-1:2018 8.2.4（服务目录）"
          }
        },
        {
          "seq": 34,
          "type": "single",
          "status": "usable",
          "chapter": 2,
          "chapterId": "i2",
          "theme": "体系范围",
          "basis": {
            "kind": "clause",
            "text": "ISO/IEC 20000-1:2018 4.3（服务管理体系的范围）"
          }
        },
        {
          "seq": 35,
          "type": "single",
          "status": "usable",
          "chapter": 5,
          "chapterId": "i5",
          "theme": "灾害事件",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.2 b) 信息技术服务领域专业知识"
          }
        },
        {
          "seq": 36,
          "type": "single",
          "status": "usable",
          "chapter": 5,
          "chapterId": "i5",
          "theme": "信息内容事件",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.2 b) 信息技术服务领域专业知识"
          }
        },
        {
          "seq": 37,
          "type": "single",
          "status": "usable",
          "chapter": 4,
          "chapterId": "i4",
          "theme": "投诉调查",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.2 a) 3) 顾客满意的监视和测量、投诉处理、行为规范、争议解决"
          }
        },
        {
          "seq": 38,
          "type": "single",
          "status": "usable",
          "chapter": 4,
          "chapterId": "i4",
          "theme": "风险矩阵",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.2 a) 2) 风险管理方法"
          }
        },
        {
          "seq": 39,
          "type": "single",
          "status": "usable",
          "chapter": 6,
          "chapterId": "i6",
          "theme": "许可备案公示",
          "basis": {
            "kind": "law",
            "text": "《互联网信息服务管理办法》等（大纲 3.3 a) 6)；法规以现行有效版本为准）"
          }
        },
        {
          "seq": 40,
          "type": "single",
          "status": "usable",
          "chapter": 6,
          "chapterId": "i6",
          "theme": "接入服务记录",
          "basis": {
            "kind": "law",
            "text": "《中华人民共和国网络安全法》等（大纲 3.3 a) 1)；法规以现行有效版本为准）"
          }
        },
        {
          "seq": 41,
          "type": "multi",
          "status": "usable",
          "chapter": 3,
          "chapterId": "i3",
          "theme": "服务目录",
          "basis": {
            "kind": "clause",
            "text": "ISO/IEC 20000-1:2018 8.2.4（服务目录）"
          }
        },
        {
          "seq": 42,
          "type": "multi",
          "status": "usable",
          "chapter": 1,
          "chapterId": "i1",
          "theme": "初审人日",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.1（ISO/IEC 20000 系列标准与认证要求）"
          }
        },
        {
          "seq": 43,
          "type": "multi",
          "status": "usable",
          "chapter": 6,
          "chapterId": "i6",
          "theme": "网络安全审查",
          "basis": {
            "kind": "law",
            "text": "《网络安全审查办法》等（大纲 3.3 a)；法规以现行有效版本为准）"
          }
        },
        {
          "seq": 44,
          "type": "multi",
          "status": "usable",
          "chapter": 1,
          "chapterId": "i1",
          "theme": "审核时间",
          "basis": {
            "kind": "standard",
            "text": "ISO/IEC 20000-6（审核时间；未附具体条款）"
          }
        },
        {
          "seq": 45,
          "type": "multi",
          "status": "usable",
          "chapter": 2,
          "chapterId": "i2",
          "theme": "相关方",
          "basis": {
            "kind": "standard",
            "text": "ISO/IEC 20000-1:2018（相关方的需求和期望；未附具体条款）"
          }
        },
        {
          "seq": 46,
          "type": "multi",
          "status": "usable",
          "chapter": 3,
          "chapterId": "i3",
          "theme": "信息安全控制",
          "basis": {
            "kind": "clause",
            "text": "ISO/IEC 20000-1:2018 8.7.3（信息安全）"
          }
        },
        {
          "seq": 47,
          "type": "multi",
          "status": "usable",
          "chapter": 1,
          "chapterId": "i1",
          "theme": "轮班审核",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.1 e) 4) ISO/IEC 20000-6（审核和认证机构要求）"
          }
        },
        {
          "seq": 48,
          "type": "multi",
          "status": "usable",
          "chapter": 5,
          "chapterId": "i5",
          "theme": "信息破坏事件",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.2 b) 信息技术服务领域专业知识"
          }
        },
        {
          "seq": 49,
          "type": "multi",
          "status": "usable",
          "chapter": 5,
          "chapterId": "i5",
          "theme": "云服务可用性",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.2 b) 信息技术服务领域专业知识"
          }
        },
        {
          "seq": 50,
          "type": "multi",
          "status": "usable",
          "chapter": 5,
          "chapterId": "i5",
          "theme": "安全事态",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.2 b) 信息技术服务领域专业知识"
          }
        },
        {
          "seq": 51,
          "type": "multi",
          "status": "usable",
          "chapter": 3,
          "chapterId": "i3",
          "theme": "服务变更",
          "basis": {
            "kind": "clause",
            "text": "ISO/IEC 20000-1:2018 8.5.1（变更管理）"
          }
        },
        {
          "seq": 52,
          "type": "multi",
          "status": "usable",
          "chapter": 4,
          "chapterId": "i4",
          "theme": "服务价值",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.2 a) 4) 过程和产品（包括服务）的特性 / 5) 持续改进"
          }
        },
        {
          "seq": 53,
          "type": "multi",
          "status": "usable",
          "chapter": 5,
          "chapterId": "i5",
          "theme": "云服务模式",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.2 b) 信息技术服务领域专业知识"
          }
        },
        {
          "seq": 54,
          "type": "multi",
          "status": "usable",
          "chapter": 3,
          "chapterId": "i3",
          "theme": "设计构建转换",
          "basis": {
            "kind": "standard",
            "text": "ISO/IEC 20000-1:2018（服务设计、构建和转换；未附具体条款）"
          }
        },
        {
          "seq": 55,
          "type": "multi",
          "status": "usable",
          "chapter": 2,
          "chapterId": "i2",
          "theme": "范围确定",
          "basis": {
            "kind": "clause",
            "text": "ISO/IEC 20000-1:2018 4.3（服务管理体系的范围）"
          }
        },
        {
          "seq": 56,
          "type": "judge",
          "status": "usable",
          "chapter": 1,
          "chapterId": "i1",
          "theme": "标准化组织",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.1（ISO/IEC 20000 系列标准来源与制定组织）"
          }
        },
        {
          "seq": 57,
          "type": "judge",
          "status": "usable",
          "chapter": 2,
          "chapterId": "i2",
          "theme": "目标",
          "basis": {
            "kind": "standard",
            "text": "ISO/IEC 20000-1:2018（服务管理目标；未附具体条款）"
          }
        },
        {
          "seq": 58,
          "type": "judge",
          "status": "usable",
          "chapter": 1,
          "chapterId": "i1",
          "theme": "认证依据",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.1 b) ISO/IEC 20000-1:2018"
          }
        },
        {
          "seq": 59,
          "type": "judge",
          "status": "usable",
          "chapter": 4,
          "chapterId": "i4",
          "theme": "ITIL维度",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.1 f) 1) ISO/IEC TS 20000-11（ITIL 关系指南）"
          }
        },
        {
          "seq": 60,
          "type": "judge",
          "status": "usable",
          "chapter": 1,
          "chapterId": "i1",
          "theme": "应用指南",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.1 e) 1) ISO/IEC 20000-2（应用指南）"
          }
        },
        {
          "seq": 61,
          "type": "judge",
          "status": "usable",
          "chapter": 6,
          "chapterId": "i6",
          "theme": "网络安全社会化服务",
          "basis": {
            "kind": "law",
            "text": "《中华人民共和国网络安全法》等（大纲 3.3 a) 1)；法规以现行有效版本为准）"
          }
        },
        {
          "seq": 62,
          "type": "judge",
          "status": "usable",
          "chapter": 1,
          "chapterId": "i1",
          "theme": "范围指南",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.1 e) 2) ISO/IEC 20000-3（范围定义和适用性指南）"
          }
        },
        {
          "seq": 63,
          "type": "judge",
          "status": "usable",
          "chapter": 5,
          "chapterId": "i5",
          "theme": "云服务级别",
          "basis": {
            "kind": "outline",
            "text": "CCAA-TR-111-02:2025 大纲 3.2 b) 信息技术服务领域专业知识"
          }
        },
        {
          "seq": 64,
          "type": "judge",
          "status": "usable",
          "chapter": 3,
          "chapterId": "i3",
          "theme": "需求与容量",
          "basis": {
            "kind": "standard",
            "text": "ISO/IEC 20000-1:2018（需求与容量管理；未附具体条款）"
          }
        },
        {
          "seq": 65,
          "type": "judge",
          "status": "usable",
          "chapter": 6,
          "chapterId": "i6",
          "theme": "等级保护制度",
          "basis": {
            "kind": "law",
            "text": "《信息安全等级保护管理办法》等（大纲 3.3 a) 5)；法规以现行有效版本为准）"
          }
        }
      ],
      "compare": {
        "rows": [
          {
            "id": "i1",
            "no": 1,
            "title": "ISO/IEC 20000 系列标准族与相关标准",
            "paper1": 9,
            "fixedAvg": 8.6,
            "sample": 11,
            "newPaper": 8
          },
          {
            "id": "i2",
            "no": 2,
            "title": "ISO/IEC 20000-1 服务管理体系要求",
            "paper1": 7,
            "fixedAvg": 8.6,
            "sample": 12,
            "newPaper": 9
          },
          {
            "id": "i3",
            "no": 3,
            "title": "服务管理过程与运行控制",
            "paper1": 7,
            "fixedAvg": 8.2,
            "sample": 15,
            "newPaper": 10
          },
          {
            "id": "i4",
            "no": 4,
            "title": "服务管理领域通用知识",
            "paper1": 9,
            "fixedAvg": 8.2,
            "sample": 6,
            "newPaper": 6
          },
          {
            "id": "i5",
            "no": 5,
            "title": "信息技术服务专业知识",
            "paper1": 9,
            "fixedAvg": 8.2,
            "sample": 12,
            "newPaper": 9
          },
          {
            "id": "i6",
            "no": 6,
            "title": "信息技术服务相关法律法规",
            "paper1": 9,
            "fixedAvg": 8.2,
            "sample": 9,
            "newPaper": 8
          }
        ],
        "totals": {
          "paper1": 50,
          "fixedAvg": 50,
          "sample": 65,
          "newPaper": 50
        }
      },
      "paper": {
        "id": "cal-itsms",
        "subject": "itsms",
        "kind": "calibration",
        "title": "历史校准卷（2024-03）",
        "totalQuestions": 56,
        "score": 100,
        "objectiveCount": 50,
        "objectiveTypes": {
          "single": 30,
          "multi": 10,
          "judge": 10
        },
        "typeBreakdown": [
          {
            "type": "single",
            "count": 30,
            "score": 30,
            "unit": 1
          },
          {
            "type": "multi",
            "count": 10,
            "score": 20,
            "unit": 2
          },
          {
            "type": "judge",
            "count": 10,
            "score": 10,
            "unit": 1
          },
          {
            "type": "essay",
            "count": 2,
            "score": 20,
            "unit": 10
          },
          {
            "type": "case",
            "count": 4,
            "score": 20,
            "unit": 5
          }
        ],
        "subjective": [
          {
            "qid": "ITS-E-006",
            "type": "essay",
            "chapter": "i3",
            "chapterNo": 3,
            "score": 10,
            "reason": "问答题 · 贴合历史主题「服务变更 / 配置更新」"
          },
          {
            "qid": "ITS-E-002",
            "type": "essay",
            "chapter": "i3",
            "chapterNo": 3,
            "score": 10,
            "reason": "问答题 · 贴合历史主题「事件升级 / 问题影响」"
          },
          {
            "qid": "ITS-C-006",
            "type": "case",
            "chapter": "i1",
            "chapterNo": 1,
            "score": 5,
            "reason": "案例题 · 贴合历史主题「服务目录 / 安全事件分级」"
          },
          {
            "qid": "ITS-C-010",
            "type": "case",
            "chapter": "i2",
            "chapterNo": 2,
            "score": 5,
            "reason": "案例题 · 贴合历史主题「体系范围 / 供方术语」"
          },
          {
            "qid": "ITS-C-002",
            "type": "case",
            "chapter": "i3",
            "chapterNo": 3,
            "score": 5,
            "reason": "案例题 · 贴合历史主题「服务变更 / 云服务配置项 / 事件升级」"
          },
          {
            "qid": "ITS-C-019",
            "type": "case",
            "chapter": "i4",
            "chapterNo": 4,
            "score": 5,
            "reason": "案例题 · 贴合历史主题「投诉调查」"
          }
        ],
        "allocation": {
          "i1": 8,
          "i2": 9,
          "i3": 10,
          "i4": 6,
          "i5": 9,
          "i6": 8
        },
        "matrix": {
          "i1": {
            "single": 4,
            "multi": 2,
            "judge": 2
          },
          "i2": {
            "single": 5,
            "multi": 2,
            "judge": 2
          },
          "i3": {
            "single": 6,
            "multi": 2,
            "judge": 2
          },
          "i4": {
            "single": 4,
            "multi": 1,
            "judge": 1
          },
          "i5": {
            "single": 5,
            "multi": 2,
            "judge": 2
          },
          "i6": {
            "single": 6,
            "multi": 1,
            "judge": 1
          }
        },
        "mix": [
          {
            "id": "i1",
            "no": 1,
            "sample": 11,
            "fixedAvg": 8.6,
            "mixRaw": 8.5308,
            "newPaper": 8
          },
          {
            "id": "i2",
            "no": 2,
            "sample": 12,
            "fixedAvg": 8.6,
            "mixRaw": 8.9154,
            "newPaper": 9
          },
          {
            "id": "i3",
            "no": 3,
            "sample": 15,
            "fixedAvg": 8.2,
            "mixRaw": 9.8692,
            "newPaper": 10
          },
          {
            "id": "i4",
            "no": 4,
            "sample": 6,
            "fixedAvg": 8.2,
            "mixRaw": 6.4077,
            "newPaper": 6
          },
          {
            "id": "i5",
            "no": 5,
            "sample": 12,
            "fixedAvg": 8.2,
            "mixRaw": 8.7154,
            "newPaper": 9
          },
          {
            "id": "i6",
            "no": 6,
            "sample": 9,
            "fixedAvg": 8.2,
            "mixRaw": 7.5615,
            "newPaper": 8
          }
        ],
        "seed": 202403,
        "questions": [
          "ITS-S-003",
          "ITS-S-005",
          "ITS-S-001",
          "ITS-S-036",
          "ITS-S-010",
          "ITS-S-009",
          "ITS-S-007",
          "ITS-S-058",
          "ITS-S-059",
          "ITS-S-088",
          "ITS-S-086",
          "ITS-S-084",
          "ITS-S-014",
          "ITS-S-016",
          "ITS-S-087",
          "ITS-S-017",
          "ITS-S-110",
          "ITS-S-020",
          "ITS-S-107",
          "ITS-S-133",
          "ITS-S-123",
          "ITS-S-024",
          "ITS-S-131",
          "ITS-S-125",
          "ITS-S-152",
          "ITS-S-155",
          "ITS-S-154",
          "ITS-S-146",
          "ITS-S-147",
          "ITS-S-153",
          "ITS-M-013",
          "ITS-M-001",
          "ITS-M-008",
          "ITS-M-021",
          "ITS-M-029",
          "ITS-M-031",
          "ITS-M-036",
          "ITS-M-012",
          "ITS-M-045",
          "ITS-M-053",
          "ITS-J-001",
          "ITS-J-016",
          "ITS-J-025",
          "ITS-J-003",
          "ITS-J-006",
          "ITS-J-029",
          "ITS-J-038",
          "ITS-J-041",
          "ITS-J-047",
          "ITS-J-054",
          "ITS-E-006",
          "ITS-E-002",
          "ITS-C-006",
          "ITS-C-010",
          "ITS-C-002",
          "ITS-C-019"
        ],
        "coverage": {
          "reusedBankQuestions": 56,
          "bankTotal": 306,
          "withFixedPapers": {
            "p1": 11,
            "p2": 9,
            "p3": 15,
            "p4": 8,
            "p5": 11
          }
        },
        "answerShape": {
          "single": {
            "A": 7,
            "B": 8,
            "C": 7,
            "D": 8
          },
          "singleMaxRun": 3,
          "multiSizes": {
            "2": 5,
            "3": 4,
            "4": 1
          },
          "multiPatterns": {
            "ACE": 1,
            "ABCE": 1,
            "ABC": 2,
            "CE": 3,
            "CDE": 1,
            "AE": 2
          },
          "judgeTrue": 5,
          "judgeTotal": 10
        }
      }
    }
  },
  "basisKinds": {
    "clause": "标准条款",
    "standard": "标准（只列标准名）",
    "outline": "大纲",
    "law": "法规（现行有效版本为准）"
  },
  "statusLabels": {
    "usable": "可用客观题",
    "no-options": "缺选项 · 仅展示",
    "missing": "整题缺失",
    "essay": "问答 · 独立展示"
  },
  "itemTypeLabels": {
    "single": "单选",
    "multi": "多选",
    "judge": "判断",
    "essay": "问答"
  },
  "algorithm": {
    "mix": {
      "sample": 0.5,
      "fixedAverage": 0.5
    },
    "summary": "各章客观题数 = 新卷客观题总数 ×（历史样本各章可用题占比 × 50% + 原五套固定卷各章客观题平均占比 × 50%），再按最大余数法取整（余数相同按章节顺序）。",
    "nature": "50/50 混合是本站的教学选择：单一期第三方资料样本不是官方权重，也不宣称还原难度或预测命题。",
    "typeRule": "题型数量精确沿用现行大纲：通用 30 单选 / 20 多选 / 10 判断 / 2 问答；IT 服务 30 单选 / 10 多选 / 10 判断 / 2 问答 / 4 案例。章节分配数先在章间按比例分判断题、多选题，剩余为单选题。",
    "selectionRule": "同章同题型内优先贴合历史主题，再按固定种子打散；单选答案位置、多选正确项数与组合、判断正误比例均设配额，避免出现可见的答案规律。",
    "subjectiveRule": "主观题按现行大纲单独选取：通用 2 问答优先第 7 章与第 4 章；IT 服务保留 2 问答 + 4 案例。旧版 IT 样本无主观题，不据此推断新版主观题规律。",
    "reuseRule": "新卷全部复用本站原题库的既有题目，不改题干、选项、答案、解析、章节或分值；可能与固定卷或练习中的题目重合，属于预期复用；不改变 25 套固定卷、题库与默认卷号。",
    "reproducibility": "离线固定种子生成，可重复校验数据文件与生成结果是否一致；重算不会改变两套卷的题号数组。",
    "table": "对照表口径：原卷 1 = 第 1 套固定卷的客观题数；五套固定卷平均 = 5 套固定卷各章客观题数的平均值；历史样本可用客观题 = 归类为可用客观题的条数；新校准卷 = 新卷各章客观题数。"
  },
  "notices": [
    "本页历史样本单独统计：通用 2024-08 与 IT 服务 2024-03 两个历史样本分别单独使用，不与历年考情分析的 160 条公开预览样本合并、叠加或互相折算。",
    "历史样本来自第三方公开网页，未核实其是否为官方原卷或真题；本站只记录人工归类的「题序 → 主题 / 章节 / 依据」，不保存、不复制任何第三方题面、选项或答案。",
    "章节分配采用历史样本比例与原五套固定卷客观题平均比例各 50% 混合，这是本站的教学选择；单期第三方资料的章节占比不是官方权重，也不代表现行考试的真实比例或难度。",
    "历史资料早于现行大纲：通用 2024-08、IT 服务 2024-03 均早于对应现行大纲 2025-06-01 实施日；IT 服务旧版样本 65 题全部为客观题，不得据此推测新版主观题（问答 / 案例）规律。",
    "新卷全部使用本站原题库既有题目（不改题干、选项、答案或解析），可能与其他固定卷、练习重合；它不是官方试卷，也不构成押题或预测。",
    "「原卷 1 / 五套平均 / 历史样本 / 新卷」对照表只描述题目数量分布，不代表难度、考点权重或官方命题规律；法规与标准以现行有效版本为准。",
    "新卷的计分、计时、续考、主观题自评、历史记录、错题本和备份规则与固定卷一致；记录会明确标注为「历史校准卷」，不会与固定卷号混淆，也不会改变固定卷数量、默认卷号或旧记录。"
  ]
};
})();
