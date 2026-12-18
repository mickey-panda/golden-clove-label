import { jsPDF } from "jspdf";
import { PAGE } from "./layout";
import type { FontStyle, InstructionRun, InstructionTemplate, ProductLabelFields } from "./instructions";

export interface PlacedText {
  text: string;
  x: number;
  y: number;
  width: number;
  size: number;
  style: FontStyle;
}

const PT = 1 / 72;
const MARGIN = 0.25;
const HALF_H = PAGE.h / 2;
const TEXT_W = PAGE.w - MARGIN * 2;
const BASE_SIZE = { title: 12, lead: 9, text: 8.5 };
const SCALES = [1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5];

// jsPDF cannot shape Devanagari (matras end up misplaced), so Hindi is measured
// with canvas and drawn as a transparent PNG per line.
const HINDI_FAMILY = "NotoDevanagari";
const HINDI_MEASURE_PX = 1000;
const HINDI_DPI = 600;
const HINDI_ASCENT = 1.0;
const HINDI_DESCENT = 0.45;

interface Token {
  text: string;
  style: FontStyle;
}

type Measure = (text: string, style: FontStyle, size: number) => number;

// Loads the Devanagari face declared in globals.css and returns a width measure in inches.
async function createMeasure(): Promise<Measure> {
  await document.fonts.load(`${HINDI_MEASURE_PX}px ${HINDI_FAMILY}`);
  const doc = new jsPDF({ orientation: "portrait", unit: "in", format: [PAGE.w, PAGE.h] });
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");
  ctx.font = `${HINDI_MEASURE_PX}px ${HINDI_FAMILY}`;

  return (text, style, size) => {
    if (style === "hindi") return (ctx.measureText(text).width / HINDI_MEASURE_PX) * size * PT;
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
    return doc.getTextWidth(text);
  };
}

function createDoc(): jsPDF {
  return new jsPDF({ orientation: "portrait", unit: "in", format: [PAGE.w, PAGE.h], compress: true });
}

// Greedy word wrap across runs with mixed styles. Returns the baseline for the next line.
function flowRuns(
  measure: Measure,
  runs: InstructionRun[],
  size: number,
  y0: number,
  out: PlacedText[]
): number {
  const tokens: Token[] = runs.flatMap((r) =>
    r.text.split(" ").filter(Boolean).map((word) => ({ text: word, style: r.style }))
  );
  const lineHeight = size * PT * 1.25;
  const spaceFor = (style: FontStyle) => measure(" ", style === "hindi" ? "hindi" : "normal", size);

  let y = y0;
  let line: { token: Token; width: number; space: number }[] = [];
  let lineWidth = 0;

  const flush = () => {
    let x = MARGIN;
    line.forEach((item, i) => {
      if (i > 0) x += item.space;
      out.push({ text: item.token.text, x, y, width: item.width, size, style: item.token.style });
      x += item.width;
    });
    line = [];
    lineWidth = 0;
    y += lineHeight;
  };

  tokens.forEach((token) => {
    const width = measure(token.text, token.style, size);
    const space = spaceFor(token.style);
    if (line.length && lineWidth + space + width > TEXT_W) flush();
    lineWidth += (line.length ? space : 0) + width;
    line.push({ token, width, space });
  });
  if (line.length) flush();

  return y;
}

// Lays out the title and steps for one half of the sheet. Returns the baselines
// (in inches, measured from the top of the half) and the bottom of the content.
function layoutSteps(
  measure: Measure,
  template: InstructionTemplate,
  scale: number,
  startY: number,
  out: PlacedText[]
): number {
  const titleSize = BASE_SIZE.title * scale;
  const leadSize = BASE_SIZE.lead * scale;
  const textSize = BASE_SIZE.text * scale;

  let y = startY + titleSize * PT;
  y = flowRuns(measure, [{ text: template.title, style: "bold" }], titleSize, y, out);
  y += 0.06 * scale;

  template.steps.forEach((step, i) => {
    const runs: InstructionRun[] = [
      { text: `${i + 1}. ${step.lead}`, style: "bold" },
      { text: step.body, style: "normal" },
    ];
    if (step.tip) runs.push({ text: `(${step.tip})`, style: "italic" });
    y = flowRuns(measure, runs, textSize, y + leadSize * PT * 0.5, out);

    const hindiRuns: InstructionRun[] = [{ text: step.hi, style: "hindi" }];
    if (step.tipHi) hindiRuns.push({ text: `(${step.tipHi})`, style: "hindi" });
    y = flowRuns(measure, hindiRuns, textSize, y + textSize * PT * 0.3, out);
  });

  return y - textSize * PT * 1.25 + textSize * PT * 0.25;
}

// Tries scales from largest to smallest and keeps the first whose bottom is above `limit`.
// If none fits, the smallest scale is kept.
function fitSteps(measure: Measure, template: InstructionTemplate, startY: number, limit: number) {
  let out: PlacedText[] = [];
  let scale = SCALES[SCALES.length - 1];

  for (const candidate of SCALES) {
    out = [];
    const bottom = layoutSteps(measure, template, candidate, startY, out);
    scale = candidate;
    if (bottom <= limit) break;
  }

  return { lines: out, scale };
}

export async function layoutInstructions(template: InstructionTemplate) {
  return fitSteps(await createMeasure(), template, MARGIN, HALF_H - MARGIN);
}

// Words sharing a baseline form one line. A wide horizontal gap starts a new row,
// so separately placed items (for example a right-aligned MRP) keep their x position.
const ROW_GAP_BREAK = 0.25;

export function groupByBaseline(words: PlacedText[]): PlacedText[][] {
  const rows: PlacedText[][] = [];
  words.forEach((word) => {
    const row = rows[rows.length - 1];
    const prev = row?.[row.length - 1];
    const sameLine = prev && prev.y === word.y && word.x - (prev.x + prev.width) < ROW_GAP_BREAK;
    if (sameLine) row.push(word);
    else rows.push([word]);
  });
  return rows;
}

// Draws one Hindi row onto a transparent PNG. Words sit at their layout x-offsets.
// When rotated, the row is turned 180° and mirrored in position for the bottom half.
function rasterizeHindiRow(row: PlacedText[], rotated: boolean) {
  const { size, y: baseline } = row[0];
  const x0 = row[0].x;
  const last = row[row.length - 1];
  const w = last.x + last.width - x0;
  const top = baseline - size * PT * HINDI_ASCENT;
  const h = size * PT * (HINDI_ASCENT + HINDI_DESCENT);

  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(w * HINDI_DPI);
  canvas.height = Math.ceil(h * HINDI_DPI);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  if (rotated) {
    ctx.translate(canvas.width, canvas.height);
    ctx.rotate(Math.PI);
  }
  ctx.font = `${size * PT * HINDI_DPI}px ${HINDI_FAMILY}`;
  ctx.fillStyle = "#000";
  row.forEach((word) => {
    ctx.fillText(word.text, (word.x - x0) * HINDI_DPI, (baseline - top) * HINDI_DPI);
  });

  return {
    dataUrl: canvas.toDataURL("image/png"),
    x: rotated ? PAGE.w - x0 - w : x0,
    y: rotated ? PAGE.h - top - h : top,
    w,
    h,
  };
}

// Draws placed text onto the page. Rotated lines are mirrored about the page centre (180°).
function drawLines(doc: jsPDF, lines: PlacedText[], rotated: boolean) {
  lines
    .filter((line) => line.style !== "hindi")
    .forEach((line) => {
      doc.setFont("helvetica", line.style);
      doc.setFontSize(line.size);
      if (rotated) doc.text(line.text, PAGE.w - line.x, PAGE.h - line.y, { angle: 180 });
      else doc.text(line.text, line.x, line.y);
    });

  groupByBaseline(lines.filter((line) => line.style === "hindi")).forEach((row) => {
    const img = rasterizeHindiRow(row, rotated);
    doc.addImage(img.dataUrl, "PNG", img.x, img.y, img.w, img.h);
  });
}

// The top half is drawn normally. The bottom half is the same content rotated 180°
// about the page centre, so cutting along the middle gives two readable packs.
export async function generateInstructionPdf(template: InstructionTemplate) {
  const { lines } = fitSteps(await createMeasure(), template, MARGIN, HALF_H - MARGIN);
  const doc = createDoc();
  drawLines(doc, lines, false);
  drawLines(doc, lines, true);

  // Dashed cut line across the middle of the page, drawn in inches.
  doc.setDrawColor(120);
  doc.setLineWidth(0.01);
  doc.setLineDashPattern([0.08, 0.06], 0);
  doc.line(0, HALF_H, PAGE.w, HALF_H);
  doc.setLineDashPattern([], 0);

  return doc;
}

const LABEL_SIZE = { name: 16, label: 9, footer: 11 };
const LABEL_GAP = 0.1;
const BLANK_USE_BY = "____________";

// Full-page label. Name and ingredients sit at the top, the instruction steps fill the
// middle, and Use By / MRP sit on the bottom line. Used for both the preview and the PDF.
export async function layoutProductLabel(
  fields: ProductLabelFields,
  instructions: InstructionTemplate
): Promise<PlacedText[]> {
  const measure = await createMeasure();
  const out: PlacedText[] = [];

  let y = flowRuns(measure, [{ text: fields.name, style: "bold" }], LABEL_SIZE.name, MARGIN + LABEL_SIZE.name * PT, out);
  y = flowRuns(
    measure,
    [
      { text: "Ingredients:", style: "bold" },
      { text: fields.ingredients.join(", "), style: "normal" },
    ],
    LABEL_SIZE.label,
    y,
    out
  );

  const footerY = PAGE.h - MARGIN;
  const footerTop = footerY - LABEL_SIZE.footer * PT * 0.75;
  const steps = fitSteps(measure, instructions, y + LABEL_GAP, footerTop - LABEL_GAP);
  out.push(...steps.lines);

  const size = LABEL_SIZE.footer;
  const space = measure(" ", "normal", size);
  const useByValue = fields.useBy.trim() || BLANK_USE_BY;
  const useByLabelWidth = measure("Use By:", "bold", size);
  out.push({ text: "Use By:", x: MARGIN, y: footerY, width: useByLabelWidth, size, style: "bold" });
  out.push({
    text: useByValue,
    x: MARGIN + useByLabelWidth + space,
    y: footerY,
    width: measure(useByValue, "normal", size),
    size,
    style: "normal",
  });

  const mrpValue = fields.mrp.trim();
  const mrpLabelWidth = measure("MRP:", "bold", size);
  const mrpValueWidth = measure(mrpValue, "normal", size);
  const mrpX = PAGE.w - MARGIN - (mrpLabelWidth + space + mrpValueWidth);
  out.push({ text: "MRP:", x: mrpX, y: footerY, width: mrpLabelWidth, size, style: "bold" });
  out.push({
    text: mrpValue,
    x: mrpX + mrpLabelWidth + space,
    y: footerY,
    width: mrpValueWidth,
    size,
    style: "normal",
  });

  return out;
}

export async function generateProductLabelPdf(fields: ProductLabelFields, instructions: InstructionTemplate) {
  const lines = await layoutProductLabel(fields, instructions);
  const doc = createDoc();
  drawLines(doc, lines, false);
  return doc;
}

