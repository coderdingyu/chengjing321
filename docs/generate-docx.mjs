import { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, BorderStyle, ShadingType, Header, Footer, AlignmentType, PageNumber, LevelFormat } from "docx";
import fs from "fs";

const border = { style: BorderStyle.SINGLE, size: 4, color: "1E3A4C" };
const borders = { top: border, bottom: border, left: border, right: border };
const W = 9026;

function p(text, opts = {}) {
  return new Paragraph({ spacing: { after: 160 }, ...opts, children: [new TextRun({ text, font: "Arial", size: 22, ...opts.run })] });
}
function h(text, level) {
  return new Paragraph({ heading: level, spacing: { before: 280, after: 160 }, children: [new TextRun({ text, bold: true, font: "Arial" })] });
}
function cell(text, fill, width) {
  return new TableCell({
    borders,
    width: { size: width, type: WidthType.DXA },
    shading: { fill, type: ShadingType.CLEAR },
    margins: { top: 60, bottom: 60, left: 80, right: 80 },
    children: [new Paragraph({ children: [new TextRun({ text, font: "Arial", size: 18 })] })],
  });
}
function table(headers, rows, widths) {
  return new Table({
    width: { size: W, type: WidthType.DXA },
    columnWidths: widths,
    rows: [
      new TableRow({ children: headers.map((t, i) => cell(t, "D6EAF8", widths[i])) }),
      ...rows.map((r) => new TableRow({ children: r.map((t, i) => cell(String(t), "FFFFFF", widths[i])) })),
    ],
  });
}

function doc(title, children) {
  return new Document({
    styles: {
      default: { document: { run: { font: "Arial", size: 22 } } },
      paragraphStyles: [
        { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { size: 32, bold: true, font: "Arial" }, paragraph: { spacing: { before: 240, after: 200 }, outlineLevel: 0 } },
        { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { size: 26, bold: true, font: "Arial" }, paragraph: { spacing: { before: 200, after: 160 }, outlineLevel: 1 } },
      ],
    },
    numbering: { config: [{ reference: "bullets", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] }] },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 } } },
      headers: { default: new Header({ children: [new Paragraph({ children: [new TextRun({ text: "澄镜 InterviewOS  ·  " + title, italics: true, size: 18, color: "666666" })] })] }) },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: "第 ", size: 18 }), new TextRun({ children: [PageNumber.CURRENT], size: 18 }), new TextRun({ text: " 页", size: 18 })] })] }) },
      children: [new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: title, bold: true })] }), ...children],
    }],
  });
}

const plan = doc("项目计划书 v1.0", [
  p("产品：澄镜 InterviewOS。日期：2026-09-16。配套：《需求分析书》v1.0。"),
  h("1. 目标", HeadingLevel.HEADING_2),
  p("做成可打断的实时视频面试操作系统：练习模式对标 Yoodli，评估模式对标 HireVue 的可解释评分。评估结论禁止使用面部特征。"),
  table(["编号", "成功标准"], [["S1", "可打断且对话不断裂"], ["S2", "分数可跳到约 8 秒证据"], ["S3", "评估结论不用脸"], ["S4", "招聘官对比同一胜任力"], ["S5", "金标反复打分方差可公布"]], [1400, 7626]),
  h("2. 架构", HeadingLevel.HEADING_2),
  p("React 前端 + Spring Boot 3.4 编排 + FastAPI 视觉服务。存储：MySQL/H2 事务，文件/Redis 热状态，文件/Mongo 快照。全部 AI/RTC 走 Port。"),
  h("3. 发布", HeadingLevel.HEADING_2),
  p("Foundation 对象模型与文字主路径；Presence 实时房间；Signal 三管道证据；Decision 可见追问；Review 招聘台；Proof 评测门禁。"),
  h("4. 伦理硬约束", HeadingLevel.HEADING_2),
  new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun("进房前模式化知情同意")] }),
  new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun("原帧默认不落盘")] }),
  new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: [new TextRun("hiringScore 不得含视觉特征，CI 可测")] }),
]);

const req = doc("需求分析书 v1.0", [
  p("本文是实现与验收基线。需求编号必须出现在代码或测试中。"),
  h("角色", HeadingLevel.HEADING_2),
  p("候选人：练习、评估、复盘、训练。招聘官：岗位、量表、管道、对比、改分、审计。"),
  h("P0 功能包", HeadingLevel.HEADING_2),
  table(["编号", "需求"], [
    ["FR-ID / FR-CN", "注册登录、双角色、模式化知情同意"],
    ["FR-CV / FR-RP", "简历解析、岗位、BARS 胜任力"],
    ["FR-INT", "三模式会话、状态机、覆盖率、可见追问、30 分钟恢复"],
    ["FR-MD", "预览、流式字幕、TTS、barge-in、半双工、数字人口型"],
    ["FR-VS / FR-SC", "2Hz 视觉指标、声音指标、分册隔离、证据时间轴"],
    ["FR-RC / FR-EV", "招聘对比改分、金标评测、公平性扫描"],
  ], [2200, 6826]),
  h("非功能", HeadingLevel.HEADING_2),
  p("NFR-ETH-02：hiring 与 visual 隔离。NFR-AV-01：热状态+快照可恢复。NFR-SC-01：供应商可替换。界面默认简体中文。"),
]);

fs.mkdirSync("docs", { recursive: true });
const a = await Packer.toBuffer(plan);
const b = await Packer.toBuffer(req);
fs.writeFileSync("docs/项目计划书.docx", a);
fs.writeFileSync("docs/需求分析书.docx", b);
console.log("docx written");
