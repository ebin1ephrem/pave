import type { jsPDF as JsPDF } from "jspdf";
import interRegularUrl from "@/assets/pdf-fonts/Inter-Regular.ttf?url";
import interSemiBoldUrl from "@/assets/pdf-fonts/Inter-SemiBold.ttf?url";
import interTightUrl from "@/assets/pdf-fonts/InterTight-Medium.ttf?url";
import type { CohortSummary, StartupProfile } from "./content";
import { chartStages, polygon, ring, SPOKES } from "./hexagon";
import { versionLabel } from "./retention";

/**
 * Lays out the Venture Progression Profile and the cohort summary as PDFs, in the browser.
 * Colours and type follow /design/tokens.md. jsPDF is loaded only when a report is generated.
 */

const C = {
  ink: "#151515",
  muted: "#707070",
  faint: "#9a9a9a",
  line: "#e7e7e7",
  subtle: "#f6f7f4",
  accent: "#b9ff5a",
  ok: "#1f7a4d",
  warn: "#b76e00",
  danger: "#c0392b",
  white: "#ffffff",
};
const BAND_FILL: Record<string, string> = { Explore: "#d8d8d8", Validate: C.ink, Scale: C.accent };
const CONF_COLOR: Record<string, string> = { High: C.ok, Medium: C.warn, Low: C.danger };

export interface Meta {
  code: string;
  generatedAt: Date;
  /** The framework version the profile was made under, printed in the footer: "VPAF 1.1". */
  frameworkVersion: string;
  /** Tenant logo as a data URL, for co-branding the cover. */
  logo?: { dataUrl: string; format: "PNG" | "JPEG"; width: number; height: number } | null;
  /** The public sample: SAMPLE_LABEL in a band at the top of every page and at the start of its footer. Real profiles leave this unset. */
  sample?: boolean;
}

/** Printed at the top and in the footer of every page of a sample profile. */
export const SAMPLE_LABEL = "SAMPLE: fictional data";

/**
 * Printed in the footer of every page of every PDF, real and sample: the PDFs are confidential, and
 * Merstra Foundation is named only as the legal owner.
 */
export const CONFIDENTIAL_LINE = "Confidential · Venture Progression Assessment Framework · © 2026 Merstra Foundation";

let fontData: Promise<Record<string, string>> | null = null;

async function toBase64(url: string): Promise<string> {
  const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let s = "";
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}

async function newDoc(orientation: "portrait" | "landscape"): Promise<JsPDF> {
  const { jsPDF } = await import("jspdf");
  fontData ??= Promise.all([toBase64(interRegularUrl), toBase64(interSemiBoldUrl), toBase64(interTightUrl)]).then(([r, b, t]) => ({
    "Inter-Regular.ttf": r,
    "Inter-SemiBold.ttf": b,
    "InterTight-Medium.ttf": t,
  }));
  const fonts = await fontData;
  const doc = new jsPDF({ orientation, unit: "mm", format: "a4", compress: true });
  for (const [file, data] of Object.entries(fonts)) doc.addFileToVFS(file, data);
  doc.addFont("Inter-Regular.ttf", "Inter", "normal");
  doc.addFont("Inter-SemiBold.ttf", "Inter", "bold");
  doc.addFont("InterTight-Medium.ttf", "InterTight", "normal");
  doc.setFont("Inter", "normal");
  doc.setLineHeightFactor(1.35);
  return doc;
}

// Characters the embedded font subset can draw; anything else is simplified or replaced.
const SUPPORTED = (cp: number) =>
  (cp >= 0x20 && cp < 0x7f) || (cp >= 0xa0 && cp < 0x180) || (cp >= 0x2010 && cp <= 0x2026) ||
  [0x2030, 0x2032, 0x2033, 0x2192, 0x2212, 0x0394, 0x2265, 0x2264].includes(cp);
export function safe(text: string): string {
  return [...text.replace(/\s+/g, " ").normalize("NFKC")]
    .map((ch) => {
      const cp = ch.codePointAt(0)!;
      if (SUPPORTED(cp)) return ch;
      const stripped = ch.normalize("NFKD").replace(/[̀-ͯ]/g, "");
      return [...stripped].every((c) => SUPPORTED(c.codePointAt(0)!)) && stripped ? stripped : "?";
    })
    .join("")
    .trim();
}

const fmtDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

class Layout {
  y: number;
  readonly left: number;
  readonly right: number;
  readonly bottom: number;
  constructor(public doc: JsPDF, margin = 18, readonly top = 20) {
    this.left = margin;
    this.right = doc.internal.pageSize.getWidth() - margin;
    this.bottom = doc.internal.pageSize.getHeight() - 20;
    this.y = top;
  }
  get width() {
    return this.right - this.left;
  }
  page() {
    this.doc.addPage();
    this.y = this.top;
  }
  ensure(height: number) {
    if (this.y + height > this.bottom) this.page();
  }
  font(family: "Inter" | "InterTight", style: "normal" | "bold", size: number, color = C.ink) {
    this.doc.setFont(family, style);
    this.doc.setFontSize(size);
    this.doc.setTextColor(color);
  }
  lines(text: string, width: number): string[] {
    return this.doc.splitTextToSize(safe(text), width) as string[];
  }
  lineH(size: number) {
    return size * 0.3528 * 1.35;
  }
  /** Writes wrapped text at x, moving down and onto new pages as needed. */
  para(text: string, x = this.left, width = this.right - x, size = 10, color = C.ink, style: "normal" | "bold" = "normal") {
    this.font("Inter", style, size, color);
    for (const line of this.lines(text, width)) {
      this.ensure(this.lineH(size));
      this.doc.text(line, x, this.y + this.lineH(size) * 0.75);
      this.y += this.lineH(size);
    }
  }
  eyebrow(text: string, x = this.left, color = C.muted) {
    this.font("Inter", "bold", 7.5, color);
    this.doc.setCharSpace(0.35);
    this.doc.text(safe(text).toUpperCase(), x, this.y + 3);
    this.doc.setCharSpace(0);
    this.y += 5;
  }
  heading(text: string, size: number) {
    this.font("InterTight", "normal", size);
    for (const line of this.lines(text, this.width)) {
      this.doc.text(line, this.left, this.y + this.lineH(size) * 0.8);
      this.y += this.lineH(size) * 0.92;
    }
  }
  rule(y = this.y) {
    this.doc.setDrawColor(C.line);
    this.doc.setLineWidth(0.25);
    this.doc.line(this.left, y, this.right, y);
  }
  bullets(items: string[], empty: string, numbered = false) {
    if (items.length === 0) return this.para(empty, this.left, undefined, 9.5, C.muted);
    items.forEach((item, i) => {
      this.font("Inter", "normal", 9.5);
      const lines = this.lines(item, this.width - 8);
      this.ensure(this.lineH(9.5) * Math.min(lines.length, 2));
      if (numbered) {
        this.font("Inter", "bold", 9.5, C.muted);
        this.doc.text(`${i + 1}.`, this.left + 1, this.y + this.lineH(9.5) * 0.75);
      } else {
        this.doc.setFillColor(C.ink);
        this.doc.circle(this.left + 2, this.y + this.lineH(9.5) * 0.5, 0.55, "F");
      }
      this.para(item, this.left + 6, this.width - 6, 9.5);
      this.y += 0.8;
    });
  }
}

/**
 * The startup's name on the cover: 32 pt when it fits on two lines, smaller for long names, and never
 * more than three lines (the last one ends in an ellipsis), so a very long name cannot push the
 * cover off the page.
 */
function fitCoverTitle(l: Layout, text: string, sizes = [32, 26, 20], maxLines = 3): void {
  for (const size of sizes) {
    l.font("InterTight", "normal", size);
    let lines = l.lines(text, l.width);
    const last = size === sizes[sizes.length - 1];
    if (lines.length > (last ? maxLines : 2) && !last) continue;
    if (lines.length > maxLines) {
      let tail = `${lines.slice(maxLines - 1).join(" ")}`;
      while (tail.length > 1 && l.doc.getTextWidth(`${tail}…`) > l.width) tail = tail.slice(0, -1).trimEnd();
      lines = [...lines.slice(0, maxLines - 1), `${tail}…`];
    }
    for (const line of lines) {
      l.doc.text(line, l.left, l.y + l.lineH(size) * 0.8);
      l.y += l.lineH(size) * 0.92;
    }
    return;
  }
}

/** Draws the tenant logo, or nothing if it cannot be drawn: a bad logo never stops a report. */
function drawLogo(doc: JsPDF, logo: NonNullable<Meta["logo"]>, x: number, y: number, w: number, h: number): void {
  try {
    if (!(w > 0 && h > 0 && Number.isFinite(w) && Number.isFinite(h))) return;
    doc.addImage(logo.dataUrl, logo.format, x, y, w, h);
  } catch {
    // Leave the logo off; the rest of the cover is unchanged.
  }
}

// Hexagon chart (docs/hexagon-chart-spec.md) ----------------------------------------------------

const HEX = {
  explore: "#ececec",
  validate: "#f6f7f4",
  scale: "#f4fbe8",
  grid: "#dedede",
  edge: "#9a9a9a",
  spoke: "#cfcfcf",
};
/** Gap after the bottleneck note above the chart. */
const HEX_GAP = 4;
/** Room above the top corner for the Customer label. */
const HEX_TOP = 11;
/** From the bottom corner to the legend baseline (clears the Moat label), then the footnote. */
const HEX_LEGEND = 15;
const HEX_FOOT = 7;
/** The footnote may use this much of the margin above the footer rule (it stays 6 mm clear of it). */
const HEX_SPILL = 3;
const HEX_LABEL_GAP = 4;

/**
 * A shape on the chart. Phase 1 draws only the filled shape for the report's checkpoint. A later
 * Benchmark-versus-Endline view adds { style: "dashed" } for the Benchmark: outline only, no fill,
 * drawn under the filled Endline shape.
 */
interface HexShape {
  stages: number[];
  style: "filled";
}

type Pt = [number, number];

/** A closed polygon through the points, as one jsPDF path. */
function path(doc: JsPDF, pts: Pt[], style: "F" | "S" | "FD") {
  const [x0, y0] = pts[0]!;
  const deltas = pts.slice(1).map(([x, y], i) => [x - pts[i]![0], y - pts[i]![1]]);
  doc.lines(deltas, x0, y0, [1, 1], style, true);
}

function drawShape(doc: JsPDF, opacity: (o: number) => void, shape: HexShape, cx: number, cy: number, unit: number) {
  const pts = polygon(shape.stages, cx, cy, unit);
  switch (shape.style) {
    case "filled": {
      doc.setFillColor(C.accent);
      opacity(0.55);
      path(doc, pts, "F");
      opacity(1);
      doc.setDrawColor(C.ink);
      doc.setLineWidth(0.5);
      doc.setLineJoin("round");
      path(doc, pts, "S");
      doc.setLineJoin("miter");
      for (const [x, y] of pts) {
        doc.setFillColor(C.white);
        doc.circle(x, y, 1.7, "F");
        doc.setFillColor(C.ink);
        doc.circle(x, y, 1.2, "F");
      }
      break;
    }
  }
}

/** Largest radius at which the side labels still fit inside the page margins. */
function hexMaxRadius(l: Layout, names: string[]): number {
  l.font("Inter", "bold", 9.5);
  const widest = Math.max(...names.map((n) => l.doc.getTextWidth(safe(n))));
  return (l.width / 2 - HEX_LABEL_GAP - widest - 1) / (Math.sqrt(3) / 2);
}

/** Total height the chart block takes at radius r. */
const hexHeight = (r: number) => HEX_TOP + 2 * r + HEX_LEGEND + HEX_FOOT;

/**
 * Draws the chart at l.y with outer radius r (one ninth of r per stage) and moves l.y below it.
 * Labels are the dimension names with their final stage; shapes are drawn in the order given.
 */
function drawHexagon(l: Layout, r: number, labels: { name: string; stage: number }[], shapes: HexShape[], opacity: (o: number) => void) {
  const doc = l.doc;
  const unit = r / 9;
  const cx = l.left + l.width / 2;
  const top = l.y + HEX_TOP;
  const cy = top + r;

  // Band fills, outermost first, then gridlines and spokes.
  ([[9, HEX.scale], [6, HEX.validate], [3, HEX.explore]] as const).forEach(([radius, fill]) => {
    doc.setFillColor(fill);
    path(doc, ring(radius, cx, cy, unit), "F");
  });
  for (let s = 1; s <= 9; s++) {
    const edge = s % 3 === 0;
    doc.setDrawColor(edge ? HEX.edge : HEX.grid);
    doc.setLineWidth(edge ? 0.35 : 0.2);
    path(doc, ring(s, cx, cy, unit), "S");
  }
  doc.setDrawColor(HEX.spoke);
  doc.setLineWidth(0.25);
  for (const [x, y] of ring(9, cx, cy, unit)) doc.line(cx, cy, x, y);

  for (const shape of shapes) drawShape(doc, opacity, shape, cx, cy, unit);

  // No stage numbers on the chart: they crowded the centre and collided with points. Each corner
  // label carries its stage.

  // Dimension names with "Stage n", just outside each corner.
  ring(9, cx, cy, unit).forEach(([x, y], i) => {
    const { name, stage } = labels[i]!;
    const write = (nameY: number, stageY: number, lx: number, align: "left" | "center" | "right") => {
      l.font("Inter", "bold", 9.5);
      doc.text(safe(name), lx, nameY, { align });
      l.font("Inter", "normal", 8.5, C.muted);
      doc.text(`Stage ${stage}`, lx, stageY, { align });
    };
    if (i === 0) write(y - 9, y - 5, x, "center");
    else if (i === 3) write(y + 6, y + 10, x, "center");
    else if (x > cx) write(y - 0.6, y + 3.4, x + HEX_LABEL_GAP, "left");
    else write(y - 0.6, y + 3.4, x - HEX_LABEL_GAP, "right");
  });
  l.y = cy + r + HEX_LEGEND;

  // Legend and footnote, centred under the chart.
  const items = [["Explore · Stages 1–3", HEX.explore], ["Validate · Stages 4–6", HEX.validate], ["Scale · Stages 7–9", HEX.scale]] as const;
  l.font("Inter", "normal", 8, C.muted);
  const widths = items.map(([t]) => 5 + doc.getTextWidth(t));
  const gap = 8;
  let x = cx - (widths.reduce((a, b) => a + b, 0) + gap * (items.length - 1)) / 2;
  items.forEach(([text, fill], i) => {
    doc.setFillColor(fill);
    doc.setDrawColor(HEX.edge);
    doc.setLineWidth(0.2);
    doc.roundedRect(x, l.y - 2.6, 3.2, 3.2, 0.6, 0.6, "FD");
    doc.text(text, x + 5, l.y);
    x += widths[i]! + gap;
  });
  l.y += 5;
  doc.text("Shape shows balance; area is not a score.", cx, l.y, { align: "center" });
  l.y += HEX_FOOT - 5;
}

/**
 * Places the hexagon below the bars on page 2, or on its own page straight after when it does
 * not fit. Skipped, with nothing drawn, when any final stage is missing or outside 1 to 9. A
 * drawing failure never stops the report.
 */
function placeHexagon(l: Layout, p: StartupProfile, opacity: (o: number) => void) {
  const stages = chartStages(p.dimensions);
  if (!stages) return;
  const names = SPOKES.map((code) => p.dimensions.find((d) => d.code === code)!.name);
  const labels = names.map((name, i) => ({ name, stage: stages[i]! }));
  const widest = hexMaxRadius(l, names);
  const MIN = 30, PREFERRED = 46, OWN_PAGE = 56;
  try {
    l.y += HEX_GAP;
    const room = (l.bottom + HEX_SPILL - l.y - hexHeight(0)) / 2;
    let r = Math.min(PREFERRED, room, widest);
    if (r < MIN) {
      l.page();
      r = Math.min(OWN_PAGE, (l.bottom + HEX_SPILL - l.y - hexHeight(0)) / 2, widest);
    }
    drawHexagon(l, r, labels, [{ stages, style: "filled" }], opacity);
  } catch {
    // Leave the chart off rather than fail the report.
  } finally {
    opacity(1);
    l.doc.setLineJoin("miter");
  }
}

function brand(l: Layout, x: number, y: number) {
  const d = l.doc;
  d.setFillColor(C.ink);
  d.roundedRect(x, y, 8, 8, 1.4, 1.4, "F");
  d.setDrawColor(C.accent);
  d.setLineWidth(0.7);
  d.lines([[2.1, 0], [0, -2.1], [2.1, 0], [0, -2.1], [2.1, 0]], x + 1.4, y + 6.2, [1, 1], "S", false);
  l.font("InterTight", "normal", 13);
  d.text("PAVE", x + 10.5, y + 6);
}

/** The right-hand footer on page `page` of `pages`. Exported so tests can read it: the PDF bytes are compressed. */
export function footerText(meta: Meta, page: number, pages: number): string {
  const line = `${versionLabel(meta.frameworkVersion)} · Report ${meta.code} · Generated ${fmtDate(meta.generatedAt)} · Page ${page} of ${pages}`;
  return meta.sample ? `${SAMPLE_LABEL} · ${line}` : line;
}

/** Footer baselines, measured up from the page's bottom edge: two lines below the rule at 13 mm. */
const FOOTER_LINE_1 = 8.5;
const FOOTER_LINE_2 = 5.2;
/** Smallest gap between the confidential line and report text on the same line. */
const FOOTER_GAP = 6;

/**
 * Every page's footer, below the rule (content never goes below it): the report line on the first
 * line, right-aligned, and the confidential line on the second, on the left. If the report line is
 * ever too long for the first line, the rest goes on the second line, right-aligned, beside the
 * confidential line.
 */
function footers(doc: JsPDF, meta: Meta) {
  const n = doc.getNumberOfPages();
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setDrawColor(C.line);
    doc.setLineWidth(0.25);
    doc.line(18, h - 13, w - 18, h - 13);
    doc.setFont("Inter", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(C.muted);
    doc.text(CONFIDENTIAL_LINE, 18, h - FOOTER_LINE_2);
    const [first = "", ...rest] = doc.splitTextToSize(footerText(meta, i, n), w - 36) as string[];
    doc.text(first, w - 18, h - FOOTER_LINE_1, { align: "right" });
    if (rest.length) {
      const room = w - 36 - doc.getTextWidth(CONFIDENTIAL_LINE) - FOOTER_GAP;
      const second = (doc.splitTextToSize(rest.join(" "), room) as string[])[0] ?? "";
      doc.text(second, w - 18, h - FOOTER_LINE_2, { align: "right" });
    }
  }
}

/** Height of the sample's band; page content starts at 20 mm. */
const SAMPLE_BAND = 9;

/** The public sample only: a lime band with SAMPLE_LABEL across the top of every page. */
function sampleBands(doc: JsPDF) {
  const w = doc.internal.pageSize.getWidth();
  for (let i = 1; i <= doc.getNumberOfPages(); i++) {
    doc.setPage(i);
    doc.setFillColor(C.accent);
    doc.rect(0, 0, w, SAMPLE_BAND, "F");
    doc.setFont("Inter", "bold");
    doc.setFontSize(10);
    doc.setTextColor(C.ink);
    doc.text(SAMPLE_LABEL, w / 2, 5.8, { align: "center" });
  }
}

/** The public sample only: its language, and a fixed date and file ID, so building it again gives the same bytes. */
function sampleProperties(doc: JsPDF, meta: Meta) {
  doc.setLanguage("en-GB");
  doc.setCreationDate(`D:${meta.generatedAt.toISOString().slice(0, 19).replace(/\D/g, "")}+00'00'`);
  doc.setFileId("0".repeat(32));
}

function stageBar(l: Layout, x: number, y: number, width: number, stage: number, band: string, h = 4.2) {
  const gap = 0.9;
  const cell = (width - gap * 8) / 9;
  for (let i = 0; i < 9; i++) {
    l.doc.setFillColor(i < stage ? BAND_FILL[band] ?? C.ink : C.subtle);
    if (i >= stage) l.doc.setDrawColor(C.line);
    l.doc.roundedRect(x + i * (cell + gap), y, cell, h, 0.8, 0.8, i < stage ? "F" : "FD");
  }
}

export async function renderStartupProfile(p: StartupProfile, meta: Meta): Promise<Blob> {
  const doc = await newDoc("portrait");
  const { GState } = await import("jspdf");
  const opacity = (o: number) => doc.setGState(new GState({ opacity: o }));
  const l = new Layout(doc);
  doc.setProperties({ title: `Venture Progression Profile: ${safe(p.startup)}`, subject: `${p.checkpoint} · ${safe(p.program)}`, author: "PAVE", creator: "PAVE" });

  // Cover ----------------------------------------------------------------------------------
  brand(l, l.left, 20);
  if (meta.logo) {
    const maxW = 42, maxH = 16;
    const s = Math.min(maxW / meta.logo.width, maxH / meta.logo.height);
    const w = meta.logo.width * s, h = meta.logo.height * s;
    drawLogo(doc, meta.logo, l.right - w, 20 + (8 - h) / 2 > 14 ? 14 : 20 + (8 - h) / 2, w, h);
  }
  l.y = 72;
  l.eyebrow("Venture Progression Profile");
  l.y += 2;
  fitCoverTitle(l, p.startup);
  l.y += 6;
  l.para(`${p.checkpoint} checkpoint`, l.left, undefined, 13, C.muted);
  l.y += 14;
  l.rule();
  l.y += 6;
  const facts: [string, string][] = [
    ["Program", p.program],
    ["Organisation", p.tenant ?? "—"],
    ["Checkpoint", p.checkpoint],
    ["Submitted", p.submittedAt ? fmtDate(new Date(p.submittedAt)) : "—"],
    ["Generated", fmtDate(meta.generatedAt)],
    ["Report ID", meta.code],
  ];
  const colW = l.width / 2;
  facts.forEach(([k, v], i) => {
    const x = l.left + (i % 2) * colW;
    const y = l.y + Math.floor(i / 2) * 16;
    l.font("Inter", "bold", 7.5, C.muted);
    doc.text(k.toUpperCase(), x, y + 3);
    l.font("Inter", "normal", 11);
    doc.text(doc.splitTextToSize(safe(v), colW - 6)[0] as string, x, y + 9);
  });
  l.y += 52;
  // Summary panel
  doc.setFillColor(C.ink);
  doc.roundedRect(l.left, l.y, l.width, 34, 4, 4, "F");
  l.font("Inter", "bold", 7.5, "#a6a6a6");
  doc.text("AVERAGE STAGE", l.left + 8, l.y + 10);
  doc.text("BOTTLENECK", l.left + l.width / 2, l.y + 10);
  l.font("InterTight", "normal", 22, C.white);
  doc.text(p.average.toFixed(1), l.left + 8, l.y + 23);
  doc.text(safe(p.bottleneck), l.left + l.width / 2, l.y + 23);
  doc.setFillColor(C.accent);
  doc.roundedRect(l.left + l.width / 2, l.y + 26.5, 12, 1.2, 0.6, 0.6, "F");
  l.y += 46;
  l.para("Six dimensions are each placed on a nine-stage scale. Stages 2 and 3 are answered in writing. From Stage 4 an attached proof is required, and a stage is awarded only when its test is met. Explore covers Stages 1 to 3, Validate 4 to 6, and Scale 7 to 9.", l.left, undefined, 9.5, C.muted);

  // Profile chart ---------------------------------------------------------------------------
  l.page();
  l.eyebrow("Profile");
  l.heading("Where the venture stands", 20);
  l.y += 8;
  const labelW = 38, statusW = 52;
  const barW = l.width - labelW - statusW - 6;
  for (const d of p.dimensions) {
    l.font("Inter", "bold", 10);
    doc.text(safe(d.name), l.left, l.y + 4);
    stageBar(l, l.left + labelW, l.y + 0.8, barW, d.stage, d.band, 4.6);
    l.font("Inter", "normal", 9.5);
    doc.text(`Stage ${d.stage} · ${d.band}`, l.left + labelW + barW + 6, l.y + 3.2);
    doc.setFillColor(CONF_COLOR[d.confidence] ?? C.muted);
    doc.circle(l.left + labelW + barW + 7.1, l.y + 6.9, 0.9, "F");
    l.font("Inter", "normal", 8, C.muted);
    doc.text(`${d.confidence} confidence${d.adjusted ? " · adjusted" : ""}`, l.left + labelW + barW + 9, l.y + 7.6);
    l.y += 13;
  }
  // Stage numbers under the bars
  l.font("Inter", "normal", 7.5, C.faint);
  const cell = (barW - 0.9 * 8) / 9;
  for (let i = 0; i < 9; i++) doc.text(String(i + 1), l.left + labelW + i * (cell + 0.9) + cell / 2, l.y, { align: "center" });
  l.y += 8;
  // Legend
  let lx = l.left + labelW;
  for (const band of ["Explore", "Validate", "Scale"]) {
    doc.setFillColor(BAND_FILL[band]!);
    doc.roundedRect(lx, l.y - 2.6, 4, 3, 0.6, 0.6, "F");
    l.font("Inter", "normal", 8, C.muted);
    doc.text(band, lx + 5.5, l.y);
    lx += 28;
  }
  l.y += 12;
  l.rule();
  l.y += 8;
  l.para(`The bottleneck is ${p.bottleneck}: the lowest dimension at this checkpoint. Confidence reflects what supports each stage: high when the proof was accepted on review, medium when it is attached but not yet reviewed or reviewed as weak, low when the stage rests on a written answer alone, or when stages below it have no proof of their own.`, l.left, undefined, 9.5, C.muted);
  placeHexagon(l, p, opacity);

  // Dimensions --------------------------------------------------------------------------------
  l.page();
  p.dimensions.forEach((d, i) => {
    if (i > 0) {
      l.ensure(70);
      if (l.y > l.top) {
        l.y += 4;
        l.rule();
        l.y += 8;
      }
    }
    l.eyebrow(`Dimension ${i + 1} of 6`);
    l.heading(d.name, 17);
    l.y += 2;
    stageBar(l, l.left, l.y, 60, d.stage, d.band, 3.4);
    l.font("Inter", "bold", 9.5);
    doc.text(`Stage ${d.stage} · ${d.band}`, l.left + 64, l.y + 3);
    doc.setFillColor(CONF_COLOR[d.confidence] ?? C.muted);
    doc.circle(l.left + 104, l.y + 1.9, 0.9, "F");
    l.font("Inter", "normal", 9, C.muted);
    doc.text(`${d.confidence} confidence${d.adjusted ? " · adjusted by the program manager" : ""}`, l.left + 106.5, l.y + 3);
    l.y += 9;
    const block = (title: string, items: string[], empty: string, numbered = false) => {
      l.ensure(14);
      l.eyebrow(title);
      l.bullets(items, empty, numbered);
      l.y += 2.5;
    };
    block("Why this stage", d.rationale, "No rationale recorded.");
    block("Evidence relied on", d.reliedOn, "No evidence was relied on at this stage.");
    block("Evidence missing", d.missing, "Nothing missing for the stages claimed.");
    block("Suggested next actions", d.nextActions, "None.", true);
  });

  // Benchmark to Endline ----------------------------------------------------------------------
  if (p.delta) {
    l.page();
    l.eyebrow("Progress");
    l.heading("Benchmark to Endline", 20);
    l.y += 6;
    const cols = [l.left, l.left + 70, l.left + 105, l.left + 140];
    l.font("Inter", "bold", 7.5, C.muted);
    ["DIMENSION", "BENCHMARK", "ENDLINE", "CHANGE"].forEach((h, i) => doc.text(h, cols[i]!, l.y));
    l.y += 3;
    l.rule();
    l.y += 6;
    for (const r of p.delta) {
      l.font("Inter", "normal", 10.5);
      doc.text(safe(r.name), cols[0]!, l.y);
      doc.text(`Stage ${r.from}`, cols[1]!, l.y);
      doc.text(`Stage ${r.to}`, cols[2]!, l.y);
      l.font("Inter", "bold", 10.5, r.change > 0 ? C.ok : r.change < 0 ? C.danger : C.muted);
      doc.text(r.change > 0 ? `+${r.change}` : String(r.change), cols[3]!, l.y);
      l.y += 4;
      l.rule();
      l.y += 6;
    }
    l.y += 4;
    l.para("Reported change is always Benchmark to Endline. Midline is used to track progress during the program but is not counted in this change.", l.left, undefined, 9.5, C.muted);
  }

  if (meta.sample) {
    sampleBands(doc);
    sampleProperties(doc, meta);
  }
  footers(doc, meta);
  return doc.output("blob");
}

export async function renderCohortSummary(c: CohortSummary, meta: Meta): Promise<Blob> {
  const doc = await newDoc("landscape");
  const l = new Layout(doc, 16, 18);
  doc.setProperties({ title: `Cohort summary: ${safe(c.program)}`, subject: c.checkpoint, author: "PAVE", creator: "PAVE" });

  brand(l, l.left, 16);
  if (meta.logo) {
    const s = Math.min(40 / meta.logo.width, 14 / meta.logo.height);
    drawLogo(doc, meta.logo, l.right - meta.logo.width * s, 14, meta.logo.width * s, meta.logo.height * s);
  }
  l.y = 34;
  l.eyebrow("Cohort summary");
  fitCoverTitle(l, c.program, [22, 18], 2);
  l.y += 3;
  l.para(`${c.checkpoint} · ${c.submitted} of ${c.total} startups submitted${c.tenant ? ` · ${c.tenant}` : ""}`, l.left, undefined, 10.5, C.muted);
  l.y += 6;

  const nameW = 58, avgW = 26, botW = 38;
  const dimW = (l.width - nameW - avgW - botW) / c.dimensionNames.length;
  const avgX = l.left + nameW + c.dimensionNames.length * dimW;
  const header = () => {
    l.font("Inter", "bold", 7.5, C.muted);
    doc.setCharSpace(0.2);
    const cell = (text: string, x: number, w: number) => {
      const lines = doc.splitTextToSize(text.toUpperCase(), w - 2) as string[];
      lines.forEach((line, i) => doc.text(line, x, l.y + (i - lines.length + 1) * 3.2));
    };
    cell("Startup", l.left, nameW);
    c.dimensionNames.forEach((n, i) => cell(n, l.left + nameW + i * dimW, dimW));
    cell("Average", avgX, avgW);
    cell("Bottleneck", avgX + avgW, botW);
    doc.setCharSpace(0);
    l.y += 3;
    l.rule();
    l.y += 6;
  };
  const pill = (stage: number, x: number) => {
    const band = stage <= 3 ? "Explore" : stage <= 6 ? "Validate" : "Scale";
    doc.setFillColor(BAND_FILL[band]!);
    doc.roundedRect(x, l.y - 3.6, 8, 5, 1.2, 1.2, "F");
    l.font("Inter", "bold", 9, band === "Validate" ? C.white : C.ink);
    doc.text(String(stage), x + 4, l.y, { align: "center" });
  };
  l.y += 4;
  header();
  for (const r of c.rows) {
    if (l.y + 8 > l.bottom) {
      l.page();
      l.y += 4;
      header();
    }
    l.font("Inter", "bold", 9.5);
    doc.text(doc.splitTextToSize(safe(r.startup), nameW - 4)[0] as string, l.left, l.y);
    r.stages.forEach((st, i) => {
      const x = l.left + nameW + i * dimW;
      if (st === null) {
        l.font("Inter", "normal", 9.5, C.faint);
        doc.text("—", x + 4, l.y, { align: "center" });
      } else pill(st, x);
    });
    if (r.average === null) {
      l.font("Inter", "normal", 9.5, C.faint);
      doc.text("Not submitted", avgX, l.y);
    } else {
      l.font("Inter", "normal", 9.5);
      doc.text(r.average.toFixed(1), avgX, l.y);
      doc.text(doc.splitTextToSize(safe(r.bottleneck ?? "—"), botW - 2)[0] as string, avgX + avgW, l.y);
    }
    l.y += 3;
    l.rule();
    l.y += 5.5;
  }
  l.font("Inter", "bold", 9.5);
  doc.text("Cohort average", l.left, l.y);
  c.averages.forEach((a, i) => doc.text(a === null ? "—" : a.toFixed(1), l.left + nameW + i * dimW + 4, l.y, { align: "center" }));
  l.y += 12;

  l.ensure(30);
  l.eyebrow("Stages by band, across all submitted startups and dimensions");
  l.y += 1;
  let bx = l.left;
  for (const b of c.bands) {
    doc.setFillColor(BAND_FILL[b.band]!);
    doc.roundedRect(bx, l.y, 4, 4, 0.6, 0.6, "F");
    l.font("Inter", "normal", 10);
    doc.text(`${b.band}  ${b.count}`, bx + 6, l.y + 3.4);
    bx += 40;
  }
  l.y += 12;

  if (!c.showsChange) {
    // An Evaluation-only program has no Endline: say nothing about change.
  } else if (c.delta.length) {
    l.ensure(30);
    l.eyebrow("Benchmark to Endline change");
    l.y += 2;
    header();
    for (const d of c.delta) {
      if (l.y + 8 > l.bottom) {
        l.page();
        header();
      }
      l.font("Inter", "bold", 9.5);
      doc.text(doc.splitTextToSize(safe(d.startup), nameW - 4)[0] as string, l.left, l.y);
      d.changes.forEach((v, i) => {
        l.font("Inter", "bold", 9.5, v === null ? C.faint : v > 0 ? C.ok : v < 0 ? C.danger : C.muted);
        doc.text(v === null ? "—" : v > 0 ? `+${v}` : String(v), l.left + nameW + i * dimW + 4, l.y, { align: "center" });
      });
      l.y += 3;
      l.rule();
      l.y += 5.5;
    }
  } else {
    l.para("Benchmark to Endline change appears once startups have submitted both checkpoints.", l.left, undefined, 9.5, C.muted);
  }

  footers(doc, meta);
  return doc.output("blob");
}
