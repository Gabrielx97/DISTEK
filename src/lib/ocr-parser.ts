import { createWorker, PSM } from "tesseract.js";
import type { FollowUpReason } from "./follow-up-types";

export interface RegionLogItem {
  regionName: string;
  label: string;
  rawTextFound: string;
  extractedValue: string;
  status: "success" | "empty";
  failureReason?: string;
  notes?: string;
}

export interface DetectedBoundingBox {
  field: "client" | "phone" | "date" | "budget" | "anchor";
  label: string;
  color: string;
  bbox: { x0: number; y0: number; x1: number; y1: number };
  value: string;
}

export interface ParsedOCRResult {
  clientName: string;
  phone: string;
  budgetAmount: string;
  numericAmount: number;
  budgetDate: string;
  inferredReason?: FollowUpReason;
  rawText: string;
  fieldsDetected: {
    clientName: boolean;
    phone: boolean;
    budgetAmount: boolean;
    budgetDate: boolean;
  };
  regionLogs: RegionLogItem[];
  detectedBoxes: DetectedBoundingBox[];
  debugImageUrl?: string;
}

type Box = { x0: number; y0: number; x1: number; y1: number };
type RatioBox = { x: number; y: number; width: number; height: number };
type SpatialLine = { text: string; bbox: Box };
type Worker = Awaited<ReturnType<typeof createWorker>>;

type FoundValue = {
  value: string;
  raw: string;
  bbox?: Box;
};

type FoundAmount = FoundValue & { numeric: number };

const EMPTY_BOX: Box = { x0: 0, y0: 0, x1: 0, y1: 0 };

// Regiões relativas à ÁREA IMPRESSA (não à folha inteira).
// Isso evita erro quando o print contém muito espaço branco embaixo.
const FOCUSED_ROI = {
  client: { x: 0.0, y: 0.22, width: 0.70, height: 0.27 },
  dateBroad: { x: 0.64, y: 0.22, width: 0.36, height: 0.30 },
  dateValue: { x: 0.73, y: 0.34, width: 0.27, height: 0.14 },
} satisfies Record<string, RatioBox>;

const textLines = (text: string) =>
  text
    .split(/\r?\n/)
    .map((value) => value.replace(/\s+/g, " ").trim())
    .filter(Boolean);

const numericOCR = (value: string) =>
  value
    .replace(/[OoQq]/g, "0")
    .replace(/[Il!|]/g, "1")
    .replace(/[Ss]/g, "5")
    .replace(/[Bb]/g, "8");

const normalizeForMatch = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function cleanClientCandidate(value: string): string {
  let candidate = value
    .replace(/^.*?\bPara\b\s*[:=\-]?\s*/i, "")
    .replace(/\s+(?:CPF|CNPJ|Celular|Telefone|Fone|WhatsApp|Data|Proposta|Vendedor|Itens?)\b.*$/i, "")
    .replace(/[^A-Za-zÀ-ÖØ-öø-ÿ&.'\-\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const tokens = candidate.split(" ").filter(Boolean);
  const validTokens = tokens.filter((token) => {
    const letters = (token.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g) || []).length;
    const digits = (token.match(/\d/g) || []).length;
    return letters > 0 && digits === 0;
  });

  if (validTokens.length) candidate = validTokens.join(" ");

  if (candidate.length < 2) return "";
  if (
    /^(?:PARA|CPF|CNPJ|CELULAR|TELEFONE|FONE|WHATSAPP|DATA|PROPOSTA|VENDEDOR|ITENS?|NUMERO|NÚMERO|CASA|ACO|AÇO|COMERCIO|COMÉRCIO)\b/i.test(
      candidate,
    )
  ) {
    return "";
  }

  return candidate.trim();
}

function clientFromLines(lines: SpatialLine[], rawText: string): FoundValue {
  for (const line of lines) {
    const marker = line.text.search(/\b(?:CPF|CNPJ)\b/i);
    if (marker < 0) continue;

    let before = line.text.slice(0, marker);
    const paraIndex = before.search(/\bPara\b/i);
    if (paraIndex >= 0) before = before.slice(paraIndex + 4);

    const value = cleanClientCandidate(before);
    if (value) return { value, raw: line.text, bbox: line.bbox };
  }

  for (let index = 1; index < lines.length; index++) {
    const current = lines[index];
    const previous = lines[index - 1];
    if (!current || !previous) continue;
    if (!/^(?:CPF|CNPJ)\b/i.test(current.text.trim())) continue;

    const value = cleanClientCandidate(previous.text);
    if (value) return { value, raw: `${previous.text} | ${current.text}`, bbox: previous.bbox };
  }

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (!line || !/\bPara\b/i.test(line.text)) continue;

    const sameLine = cleanClientCandidate(line.text);
    if (sameLine) return { value: sameLine, raw: line.text, bbox: line.bbox };

    for (let nextIndex = index + 1; nextIndex < Math.min(lines.length, index + 4); nextIndex++) {
      const next = lines[nextIndex];
      if (!next) continue;
      if (/^(?:CPF|CNPJ|Celular|Telefone|Fone|WhatsApp)\b/i.test(next.text)) break;
      const value = cleanClientCandidate(next.text);
      if (value) return { value, raw: next.text, bbox: next.bbox };
    }
  }

  for (const row of textLines(rawText)) {
    const marker = row.search(/\b(?:CPF|CNPJ)\b/i);
    if (marker < 0) continue;
    let before = row.slice(0, marker);
    const paraIndex = before.search(/\bPara\b/i);
    if (paraIndex >= 0) before = before.slice(paraIndex + 4);
    const value = cleanClientCandidate(before);
    if (value) return { value, raw: row };
  }

  return { value: "", raw: "" };
}

function clientFromFocusedText(text: string, box: Box): FoundValue {
  const rows = textLines(text);
  if (!rows.length) return { value: "", raw: text };

  const pseudoLines = rows.map((row) => ({ text: row, bbox: box }));
  const anchored = clientFromLines(pseudoLines, text);
  if (anchored.value) return { value: anchored.value, raw: anchored.raw, bbox: box };

  const candidates: Array<{ value: string; raw: string; score: number }> = [];

  for (let index = 0; index < rows.length; index++) {
    const row = rows[index] ?? "";
    const normalized = normalizeForMatch(row);

    if (
      normalized.includes("CELULAR") ||
      normalized.includes("TELEFONE") ||
      normalized.includes("FONE") ||
      normalized.includes("PROPOSTA") ||
      normalized.includes("VENDEDOR")
    ) {
      continue;
    }

    let source = row;
    const cpfIndex = source.search(/\b(?:CPF|CNPJ)\b/i);
    if (cpfIndex >= 0) source = source.slice(0, cpfIndex);

    const value = cleanClientCandidate(source);
    if (!value) continue;

    const letters = (value.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g) || []).length;
    const words = value.split(/\s+/).filter(Boolean).length;
    if (letters < 3 || words > 8) continue;

    let score = 20;
    const onlyLetters = value.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, "");
    if (onlyLetters.length >= 3 && onlyLetters === onlyLetters.toUpperCase()) score += 25;
    if (index <= 2) score += 10;
    if (/\b(?:CPF|CNPJ)\b/i.test(row)) score += 50;
    if (words >= 1 && words <= 5) score += 10;

    candidates.push({ value, raw: row, score });
  }

  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  return best ? { value: best.value, raw: best.raw, bbox: box } : { value: "", raw: text };
}

function phoneDigits(raw: string): string {
  let digits = numericOCR(raw).replace(/\D/g, "");
  if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) digits = digits.slice(2);
  return digits;
}

export function formatBrazilianPhone(raw: string): string {
  const digits = phoneDigits(raw);
  if (digits.length === 11) return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  if (digits.length === 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return "";
}

function phoneFromLine(raw: string): string {
  const normalized = numericOCR(raw);
  const match = normalized.match(/(?:\+?55\D*)?\(?\d{2}\)?\D*\d{4,5}\D*\d{4}/);
  return match ? formatBrazilianPhone(match[0]) : "";
}

function phoneFromLines(lines: SpatialLine[], rawText: string): FoundValue {
  for (const line of lines) {
    if (!/(?:Celular|Telefone|Fone|WhatsApp|Tel)\b/i.test(line.text)) continue;
    const value = phoneFromLine(line.text);
    if (value) return { value, raw: line.text, bbox: line.bbox };
  }

  for (const row of textLines(rawText)) {
    if (!/(?:Celular|Telefone|Fone|WhatsApp|Tel)\b/i.test(row)) continue;
    const value = phoneFromLine(row);
    if (value) return { value, raw: row };
  }

  return { value: "", raw: "" };
}

function isValidDateParts(day: number, month: number, year: number): boolean {
  return (
    year >= 2020 &&
    year <= 2035 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= new Date(year, month, 0).getDate()
  );
}

function formatDate(day: number, month: number, year: number): string {
  return `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
}

export function extractAndValidateDate(raw: string): string {
  const normalized = numericOCR(raw)
    .replace(/[\\|]/g, "/")
    .replace(/[.\-_:;,]/g, "/");

  // Formato normal ou com separadores quebrados: 14/09/2026, 14 09 2026 etc.
  const separated = normalized.match(/(?:^|\D)([0-3]?\d)\D{1,4}([0-1]?\d)\D{1,4}(20\d{2})(?:\D|$)/);
  if (separated) {
    const day = Number(separated[1]);
    const month = Number(separated[2]);
    const year = Number(separated[3]);
    if (isValidDateParts(day, month, year)) return formatDate(day, month, year);
  }

  // Procura qualquer sequência de 8 dígitos que forme DDMMYYYY válido.
  const digits = normalized.replace(/\D/g, "");
  for (let index = 0; index <= digits.length - 8; index++) {
    const candidate = digits.slice(index, index + 8);
    const day = Number(candidate.slice(0, 2));
    const month = Number(candidate.slice(2, 4));
    const year = Number(candidate.slice(4, 8));
    if (isValidDateParts(day, month, year)) return formatDate(day, month, year);
  }

  return "";
}

function dateFromLines(lines: SpatialLine[], pageBox: Box, rawText: string): FoundValue {
  const pageWidth = Math.max(1, pageBox.x1 - pageBox.x0);
  const pageHeight = Math.max(1, pageBox.y1 - pageBox.y0);
  const candidates: Array<FoundValue & { score: number }> = [];

  for (const line of lines) {
    const value = extractAndValidateDate(line.text);
    if (!value) continue;

    const normalized = normalizeForMatch(line.text);
    let score = 0;
    if (/(?:^| )DATA(?: |$)/.test(normalized)) score += 120;
    if (normalized.includes("APROVACAO")) score -= 160;

    const cx = (line.bbox.x0 + line.bbox.x1) / 2;
    const cy = (line.bbox.y0 + line.bbox.y1) / 2;
    if (cx > pageBox.x0 + pageWidth * 0.58) score += 55;
    if (cy < pageBox.y0 + pageHeight * 0.50) score += 50;
    if (cy > pageBox.y0 + pageHeight * 0.72) score -= 70;

    candidates.push({ value, raw: line.text, bbox: line.bbox, score });
  }

  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  if (best) return { value: best.value, raw: best.raw, bbox: best.bbox };

  for (const row of textLines(rawText)) {
    const value = extractAndValidateDate(row);
    if (value) return { value, raw: row };
  }

  return { value: "", raw: "" };
}

function moneyNumber(raw: string): number {
  const cleaned = numericOCR(raw)
    .replace(/\s(?=\d{3}(?:\D|$))/g, ".")
    .replace(/[^\d.,]/g, "");

  const decimal = Math.max(cleaned.lastIndexOf(","), cleaned.lastIndexOf("."));
  if (decimal <= 0 || cleaned.length - decimal - 1 !== 2) return 0;

  const numeric = Number(`${cleaned.slice(0, decimal).replace(/[.,]/g, "")}.${cleaned.slice(decimal + 1)}`);
  return Number.isFinite(numeric) ? numeric : 0;
}

function moneyValues(raw: string): number[] {
  const matches = numericOCR(raw).match(/\d{1,3}(?:[.\s]\d{3})*[,.]\d{2}|\d+[,.]\d{2}/g) ?? [];
  return matches.map(moneyNumber).filter((value) => value >= 1 && value < 100_000_000);
}

function formatMoney(value: number): string {
  return value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function verticalGap(a: Box, b: Box): number {
  if (b.y0 >= a.y1) return b.y0 - a.y1;
  if (a.y0 >= b.y1) return a.y0 - b.y1;
  return 0;
}

function horizontalOverlap(a: Box, b: Box): number {
  return Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0));
}

function amountFromLines(lines: SpatialLine[], _pageBox: Box, rawText: string): FoundAmount {
  // Conforme solicitado: SOMENTE o campo "Total da proposta".
  const anchorPhrase = "TOTAL DA PROPOSTA";
  let best: (FoundAmount & { score: number }) | null = null;

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (!line) continue;
    const normalized = normalizeForMatch(line.text);
    if (!normalized.includes(anchorPhrase)) continue;

    const directValues = moneyValues(line.text);
    if (directValues.length) {
      const numeric = directValues[directValues.length - 1] ?? 0;
      if (numeric > 0) {
        best = {
          value: formatMoney(numeric),
          numeric,
          raw: line.text,
          bbox: line.bbox,
          score: 1000,
        };
      }
    }

    for (let otherIndex = 0; otherIndex < lines.length; otherIndex++) {
      if (otherIndex === index) continue;
      const other = lines[otherIndex];
      if (!other) continue;

      const gap = verticalGap(line.bbox, other.bbox);
      if (gap > Math.max(100, (line.bbox.y1 - line.bbox.y0) * 5)) continue;

      const overlap = horizontalOverlap(line.bbox, other.bbox);
      const anchorWidth = Math.max(1, line.bbox.x1 - line.bbox.x0);
      const centerDistance = Math.abs(
        (other.bbox.x0 + other.bbox.x1) / 2 - (line.bbox.x0 + line.bbox.x1) / 2,
      );
      const sameColumn = overlap > anchorWidth * 0.15 || centerDistance < anchorWidth;
      if (!sameColumn) continue;

      const values = moneyValues(other.text);
      if (!values.length) continue;
      const numeric = values[values.length - 1] ?? 0;
      if (numeric <= 0) continue;

      const below = other.bbox.y0 >= line.bbox.y0;
      const score = 900 + (below ? 80 : 0) - gap / 5;
      const candidate = {
        value: formatMoney(numeric),
        numeric,
        raw: `${line.text} → ${other.text}`,
        bbox: other.bbox,
        score,
      };
      if (!best || candidate.score > best.score) best = candidate;
    }
  }

  if (best) return { value: best.value, numeric: best.numeric, raw: best.raw, bbox: best.bbox };

  // Fallback textual ainda exige literalmente "Total da proposta".
  const rows = textLines(rawText);
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index];
    if (!row || !normalizeForMatch(row).includes(anchorPhrase)) continue;

    const direct = moneyValues(row);
    if (direct.length) {
      const numeric = direct[direct.length - 1] ?? 0;
      if (numeric > 0) return { value: formatMoney(numeric), numeric, raw: row };
    }

    const next = rows[index + 1];
    if (next) {
      const values = moneyValues(next);
      if (values.length) {
        const numeric = values[values.length - 1] ?? 0;
        if (numeric > 0) return { value: formatMoney(numeric), numeric, raw: `${row} → ${next}` };
      }
    }
  }

  return { value: "", numeric: 0, raw: "" };
}

function makeLog(
  regionName: string,
  label: string,
  raw: string,
  value: string,
  successNote: string,
  failureReason: string,
): RegionLogItem {
  if (value) {
    return {
      regionName,
      label,
      rawTextFound: raw || "(vazio)",
      extractedValue: value,
      status: "success",
      notes: successNote,
    };
  }

  return {
    regionName,
    label,
    rawTextFound: raw || "(não localizado)",
    extractedValue: "",
    status: "empty",
    failureReason,
    notes: "Preencha manualmente somente se o campo realmente não estiver legível no print.",
  };
}

export function parseCasaDoAcoTemplate(text: string): ParsedOCRResult {
  const pseudoLines: SpatialLine[] = textLines(text).map((row) => ({ text: row, bbox: EMPTY_BOX }));
  const pageBox = { x0: 0, y0: 0, x1: 1000, y1: 1000 };
  const client = clientFromLines(pseudoLines, text);
  const phone = phoneFromLines(pseudoLines, text);
  const date = dateFromLines(pseudoLines, pageBox, text);
  const amount = amountFromLines(pseudoLines, pageBox, text);

  return {
    clientName: client.value,
    phone: phone.value,
    budgetAmount: amount.value,
    numericAmount: amount.numeric,
    budgetDate: date.value,
    rawText: text,
    fieldsDetected: {
      clientName: !!client.value,
      phone: !!phone.value,
      budgetAmount: !!amount.value,
      budgetDate: !!date.value,
    },
    regionLogs: [],
    detectedBoxes: [],
  };
}

async function loadImage(source: string | File | Blob): Promise<{ image: HTMLImageElement; url: string; revoke: boolean }> {
  const url = typeof source === "string" ? source : URL.createObjectURL(source);

  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve({ image, url, revoke: typeof source !== "string" });
    image.onerror = () => reject(new Error("Falha ao carregar o print."));
    image.src = url;
  });
}

function findBrightPage(image: HTMLImageElement): Box {
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  if (!ctx) return { x0: 0, y0: 0, x1: width, y1: height };

  ctx.drawImage(image, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const rowBright = new Array<number>(height).fill(0);
  const colBright = new Array<number>(width).fill(0);
  const step = Math.max(1, Math.floor(Math.max(width, height) / 900));

  for (let y = 0; y < height; y += step) {
    let bright = 0;
    let total = 0;
    for (let x = 0; x < width; x += step) {
      const index = (y * width + x) * 4;
      const lum =
        (pixels[index] ?? 0) * 0.299 +
        (pixels[index + 1] ?? 0) * 0.587 +
        (pixels[index + 2] ?? 0) * 0.114;
      if (lum > 185) bright++;
      total++;
    }
    const ratio = total ? bright / total : 0;
    for (let fill = y; fill < Math.min(height, y + step); fill++) rowBright[fill] = ratio;
  }

  for (let x = 0; x < width; x += step) {
    let bright = 0;
    let total = 0;
    for (let y = 0; y < height; y += step) {
      const index = (y * width + x) * 4;
      const lum =
        (pixels[index] ?? 0) * 0.299 +
        (pixels[index + 1] ?? 0) * 0.587 +
        (pixels[index + 2] ?? 0) * 0.114;
      if (lum > 185) bright++;
      total++;
    }
    const ratio = total ? bright / total : 0;
    for (let fill = x; fill < Math.min(width, x + step); fill++) colBright[fill] = ratio;
  }

  const ys = rowBright.map((value, index) => (value > 0.45 ? index : -1)).filter((index) => index >= 0);
  const xs = colBright.map((value, index) => (value > 0.45 ? index : -1)).filter((index) => index >= 0);

  if (!xs.length || !ys.length) return { x0: 0, y0: 0, x1: width, y1: height };

  const box: Box = {
    x0: Math.min(...xs),
    y0: Math.min(...ys),
    x1: Math.max(...xs) + 1,
    y1: Math.max(...ys) + 1,
  };

  if (box.x1 - box.x0 < width * 0.35 || box.y1 - box.y0 < height * 0.35) {
    return { x0: 0, y0: 0, x1: width, y1: height };
  }

  return box;
}

function findPrintedContent(image: HTMLImageElement, pageBox: Box): Box {
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return pageBox;

  ctx.drawImage(image, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height).data;

  let minX = pageBox.x1;
  let minY = pageBox.y1;
  let maxX = pageBox.x0;
  let maxY = pageBox.y0;
  let found = false;
  const step = Math.max(1, Math.floor(Math.max(width, height) / 1100));

  for (let y = pageBox.y0; y < pageBox.y1; y += step) {
    for (let x = pageBox.x0; x < pageBox.x1; x += step) {
      const index = (y * width + x) * 4;
      const r = pixels[index] ?? 255;
      const g = pixels[index + 1] ?? 255;
      const b = pixels[index + 2] ?? 255;
      const lum = r * 0.299 + g * 0.587 + b * 0.114;

      if (lum < 210) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
        found = true;
      }
    }
  }

  if (!found) return pageBox;

  const contentWidth = maxX - minX + 1;
  const contentHeight = maxY - minY + 1;
  const padX = Math.max(2, Math.round(contentWidth * 0.015));
  const padY = Math.max(2, Math.round(contentHeight * 0.02));

  return {
    x0: Math.max(pageBox.x0, minX - padX),
    y0: Math.max(pageBox.y0, minY - padY),
    x1: Math.min(pageBox.x1, maxX + 1 + padX),
    y1: Math.min(pageBox.y1, maxY + 1 + padY),
  };
}

function ratioToBox(base: Box, ratio: RatioBox): Box {
  const width = Math.max(1, base.x1 - base.x0);
  const height = Math.max(1, base.y1 - base.y0);

  return {
    x0: Math.round(base.x0 + ratio.x * width),
    y0: Math.round(base.y0 + ratio.y * height),
    x1: Math.round(base.x0 + (ratio.x + ratio.width) * width),
    y1: Math.round(base.y0 + (ratio.y + ratio.height) * height),
  };
}

function makeOcrImage(
  image: HTMLImageElement,
  sourceBox: Box,
  targetWidth = 2200,
  contrast = 1.25,
): { dataUrl: string; scale: number } {
  const sourceWidth = Math.max(1, sourceBox.x1 - sourceBox.x0);
  const sourceHeight = Math.max(1, sourceBox.y1 - sourceBox.y0);
  const scale = Math.min(10, Math.max(3, targetWidth / sourceWidth));

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(sourceWidth * scale);
  canvas.height = Math.round(sourceHeight * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  if (!ctx) return { dataUrl: image.src, scale: 1 };

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(
    image,
    sourceBox.x0,
    sourceBox.y0,
    sourceWidth,
    sourceHeight,
    0,
    0,
    canvas.width,
    canvas.height,
  );

  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let index = 0; index < imageData.data.length; index += 4) {
    const gray =
      (imageData.data[index] ?? 0) * 0.299 +
      (imageData.data[index + 1] ?? 0) * 0.587 +
      (imageData.data[index + 2] ?? 0) * 0.114;
    const adjusted = Math.max(0, Math.min(255, (gray - 128) * contrast + 128));
    imageData.data[index] = adjusted;
    imageData.data[index + 1] = adjusted;
    imageData.data[index + 2] = adjusted;
  }
  ctx.putImageData(imageData, 0, 0);

  return { dataUrl: canvas.toDataURL("image/png"), scale };
}

function toOriginalBox(raw: Box, sourceBox: Box, scale: number): Box {
  return {
    x0: Math.round(sourceBox.x0 + raw.x0 / scale),
    y0: Math.round(sourceBox.y0 + raw.y0 / scale),
    x1: Math.round(sourceBox.x0 + raw.x1 / scale),
    y1: Math.round(sourceBox.y0 + raw.y1 / scale),
  };
}

function buildSpatialLines(data: unknown, sourceBox: Box, scale: number): SpatialLine[] {
  const typed = data as { lines?: Array<{ text?: string; bbox?: Box }> };
  const rawLines = typed.lines ?? [];

  return rawLines
    .map((line) => {
      const text = (line.text ?? "").replace(/\s+/g, " ").trim();
      const bbox = line.bbox ? toOriginalBox(line.bbox, sourceBox, scale) : EMPTY_BOX;
      return { text, bbox };
    })
    .filter((line) => line.text.length > 0)
    .sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
}

export async function preprocessCasaDoAcoDocument(
  source: string | File | Blob,
): Promise<{ dataUrl: string; width: number; height: number; rawUrl: string }> {
  const loaded = await loadImage(source);
  const pageBox = findBrightPage(loaded.image);
  const prepared = makeOcrImage(loaded.image, pageBox);

  return {
    dataUrl: prepared.dataUrl,
    width: pageBox.x1 - pageBox.x0,
    height: pageBox.y1 - pageBox.y0,
    rawUrl: loaded.url,
  };
}

export async function drawDebugBoundingBoxes(
  source: string | File | Blob,
  boxes: DetectedBoundingBox[],
): Promise<string> {
  const loaded = await loadImage(source);
  const width = loaded.image.naturalWidth || loaded.image.width;
  const height = loaded.image.naturalHeight || loaded.image.height;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  if (!ctx) return loaded.url;

  ctx.drawImage(loaded.image, 0, 0, width, height);
  for (const item of boxes) {
    const boxWidth = Math.max(1, item.bbox.x1 - item.bbox.x0);
    const boxHeight = Math.max(1, item.bbox.y1 - item.bbox.y0);
    ctx.lineWidth = 2;
    ctx.strokeStyle = item.color;
    ctx.fillStyle = `${item.color}20`;
    ctx.fillRect(item.bbox.x0, item.bbox.y0, boxWidth, boxHeight);
    ctx.strokeRect(item.bbox.x0, item.bbox.y0, boxWidth, boxHeight);
  }

  const result = canvas.toDataURL("image/png");
  if (loaded.revoke) URL.revokeObjectURL(loaded.url);
  return result;
}

async function recognizeRegion(
  worker: Worker,
  dataUrl: string,
  psm: PSM,
  whitelist = "",
): Promise<{ text: string; data: unknown }> {
  await worker.setParameters({
    tessedit_pageseg_mode: psm,
    tessedit_char_whitelist: whitelist,
  });

  const result = await worker.recognize(dataUrl);
  await worker.setParameters({ tessedit_char_whitelist: "" });

  return {
    text: result.data.text ?? "",
    data: result.data,
  };
}

export async function performCasaDoAcoOCR(
  source: string | File | Blob,
  onProgress?: (progress: number) => void,
): Promise<ParsedOCRResult> {
  let worker: Worker | null = null;
  let loaded: Awaited<ReturnType<typeof loadImage>> | null = null;

  try {
    onProgress?.(4);
    loaded = await loadImage(source);
    const pageBox = findBrightPage(loaded.image);
    const contentBox = findPrintedContent(loaded.image, pageBox);
    const fullPrepared = makeOcrImage(loaded.image, pageBox, 2400, 1.22);

    worker = await createWorker(["por", "eng"], 1, {
      logger: (message) => {
        if (message.status === "recognizing text" && typeof message.progress === "number") {
          onProgress?.(Math.max(5, Math.min(95, Math.round(5 + message.progress * 72))));
        }
      },
    });

    // Passagem principal da página inteira.
    const fullRecognition = await recognizeRegion(worker, fullPrepared.dataUrl, PSM.SPARSE_TEXT);
    const rawText = fullRecognition.text;
    const lines = buildSpatialLines(fullRecognition.data, pageBox, fullPrepared.scale);

    let client = clientFromLines(lines, rawText);
    const phone = phoneFromLines(lines, rawText);
    let date = dateFromLines(lines, pageBox, rawText);
    const amount = amountFromLines(lines, pageBox, rawText);

    let clientFallbackText = "";
    let dateFallbackText = "";

    // Cliente: leitura focada baseada na área realmente impressa.
    if (!client.value) {
      onProgress?.(80);
      const clientBox = ratioToBox(contentBox, FOCUSED_ROI.client);
      const preparedClient = makeOcrImage(loaded.image, clientBox, 1900, 1.10);
      const focused = await recognizeRegion(worker, preparedClient.dataUrl, PSM.SINGLE_BLOCK);
      clientFallbackText = focused.text;
      client = clientFromFocusedText(clientFallbackText, clientBox);
    }

    // Data: 1ª leitura focada no quadro inteiro Número da Proposta/Data.
    if (!date.value) {
      onProgress?.(86);
      const broadDateBox = ratioToBox(contentBox, FOCUSED_ROI.dateBroad);
      const broadPrepared = makeOcrImage(loaded.image, broadDateBox, 2100, 1.05);

      const broad = await recognizeRegion(worker, broadPrepared.dataUrl, PSM.SPARSE_TEXT);
      dateFallbackText = broad.text;
      let value = extractAndValidateDate(broad.text);
      let chosenBox = broadDateBox;

      // 2ª leitura: somente a linha inferior do quadro (onde fica a data).
      if (!value) {
        onProgress?.(90);
        const valueBox = ratioToBox(contentBox, FOCUSED_ROI.dateValue);
        const valuePrepared = makeOcrImage(loaded.image, valueBox, 1800, 1.0);

        const strict = await recognizeRegion(
          worker,
          valuePrepared.dataUrl,
          PSM.SPARSE_TEXT,
          "0123456789/.- ",
        );

        dateFallbackText = `${dateFallbackText}\n${strict.text}`.trim();
        value = extractAndValidateDate(strict.text) || extractAndValidateDate(dateFallbackText);
        chosenBox = valueBox;

        // 3ª leitura: mesma região em SINGLE_LINE, útil para fontes muito pequenas.
        if (!value) {
          onProgress?.(93);
          const lineRead = await recognizeRegion(
            worker,
            valuePrepared.dataUrl,
            PSM.SINGLE_LINE,
            "0123456789/.- ",
          );
          dateFallbackText = `${dateFallbackText}\n${lineRead.text}`.trim();
          value = extractAndValidateDate(lineRead.text) || extractAndValidateDate(dateFallbackText);
        }
      }

      if (value) {
        date = { value, raw: dateFallbackText, bbox: chosenBox };
      }
    }

    const combinedRawText = [
      rawText,
      clientFallbackText ? `\n[CLIENTE — LEITURA FOCADA]\n${clientFallbackText}` : "",
      dateFallbackText ? `\n[DATA — LEITURA FOCADA]\n${dateFallbackText}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const boxes: DetectedBoundingBox[] = [];
    if (client.value && client.bbox) {
      boxes.push({ field: "client", label: "Cliente", color: "#2563eb", bbox: client.bbox, value: client.value });
    }
    if (phone.value && phone.bbox) {
      boxes.push({ field: "phone", label: "Celular", color: "#0ea5e9", bbox: phone.bbox, value: phone.value });
    }
    if (date.value && date.bbox) {
      boxes.push({ field: "date", label: "Data", color: "#f97316", bbox: date.bbox, value: date.value });
    }
    if (amount.value && amount.bbox) {
      boxes.push({
        field: "budget",
        label: "Total da proposta",
        color: "#10b981",
        bbox: amount.bbox,
        value: `R$ ${amount.value}`,
      });
    }

    const result: ParsedOCRResult = {
      clientName: client.value,
      phone: phone.value,
      budgetAmount: amount.value,
      numericAmount: amount.numeric,
      budgetDate: date.value,
      rawText: combinedRawText,
      fieldsDetected: {
        clientName: !!client.value,
        phone: !!phone.value,
        budgetAmount: !!amount.value,
        budgetDate: !!date.value,
      },
      regionLogs: [
        makeLog(
          clientFallbackText ? "Cliente — leitura focada do quadro Para" : "Cliente — âncora Para/CPF",
          "Cliente",
          client.raw || clientFallbackText,
          client.value,
          clientFallbackText
            ? "Nome recuperado por uma segunda leitura somente do quadro do cliente."
            : "Nome identificado no bloco Para/CPF.",
          "Nome do cliente não foi localizado nem na leitura geral nem no quadro focado.",
        ),
        makeLog(
          "Telefone — âncora Celular",
          "Telefone",
          phone.raw,
          phone.value,
          "Telefone identificado somente na linha Celular/Telefone.",
          "Telefone não localizado perto da âncora Celular.",
        ),
        makeLog(
          dateFallbackText ? "Data — leitura focada do quadro da proposta" : "Data — campo da proposta",
          "Data",
          date.raw || dateFallbackText,
          date.value,
          dateFallbackText
            ? "Data recuperada por leituras ampliadas somente do quadro Número da Proposta/Data."
            : "Data DD/MM/AAAA identificada no cabeçalho da proposta.",
          "Data válida não localizada no campo da proposta.",
        ),
        makeLog(
          "Valor — Total da proposta",
          "Valor",
          amount.raw,
          amount.value ? `R$ ${amount.value}` : "",
          "Valor extraído exclusivamente do campo Total da proposta.",
          "Campo Total da proposta não localizado. Outros valores foram ignorados.",
        ),
      ],
      detectedBoxes: boxes,
    };

    if (boxes.length) result.debugImageUrl = await drawDebugBoundingBoxes(loaded.url, boxes);
    onProgress?.(100);
    return result;
  } catch (error) {
    console.error("Erro no OCR Casa do Aço:", error);

    return {
      clientName: "",
      phone: "",
      budgetAmount: "",
      numericAmount: 0,
      budgetDate: "",
      rawText: "",
      fieldsDetected: {
        clientName: false,
        phone: false,
        budgetAmount: false,
        budgetDate: false,
      },
      regionLogs: [
        makeLog("OCR", "Leitura", "", "", "", "Erro durante o processamento do orçamento."),
      ],
      detectedBoxes: [],
    };
  } finally {
    if (worker) await worker.terminate();
    if (loaded?.revoke) URL.revokeObjectURL(loaded.url);
  }
}
