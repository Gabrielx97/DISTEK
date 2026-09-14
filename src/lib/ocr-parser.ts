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

// Essas duas regiões são usadas SOMENTE como fallback quando a leitura geral
// perde o rótulo Para/Data. Telefone e valor continuam pela leitura por âncoras.
const FALLBACK_ROI = {
  client: { x: 0.035, y: 0.17, width: 0.63, height: 0.18 },
  date: { x: 0.66, y: 0.17, width: 0.33, height: 0.18 },
} satisfies Record<string, RatioBox>;

const textLines = (text: string) =>
  text
    .split(/\r?\n/)
    .map((value) => value.replace(/\s+/g, " ").trim())
    .filter(Boolean);

const numericOCR = (value: string) =>
  value
    .replace(/[OoQq]/g, "0")
    .replace(/[Il!]/g, "1")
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
  // 1) Nome e CPF/CNPJ na mesma linha.
  for (const line of lines) {
    const marker = line.text.search(/\b(?:CPF|CNPJ)\b/i);
    if (marker < 0) continue;

    let before = line.text.slice(0, marker);
    const paraIndex = before.search(/\bPara\b/i);
    if (paraIndex >= 0) before = before.slice(paraIndex + 4);

    const value = cleanClientCandidate(before);
    if (value) return { value, raw: line.text, bbox: line.bbox };
  }

  // 2) Nome na linha imediatamente anterior a CPF/CNPJ.
  for (let index = 1; index < lines.length; index++) {
    const current = lines[index];
    const previous = lines[index - 1];
    if (!current || !previous) continue;
    if (!/^(?:CPF|CNPJ)\b/i.test(current.text.trim())) continue;

    const value = cleanClientCandidate(previous.text);
    if (value) return { value, raw: `${previous.text} | ${current.text}`, bbox: previous.bbox };
  }

  // 3) Âncora Para.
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

  // 4) Fallback textual para colagem de texto.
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

  // Primeiro reaproveita as regras CPF/Para dentro do recorte focado.
  const pseudoLines = rows.map((row) => ({ text: row, bbox: box }));
  const anchored = clientFromLines(pseudoLines, text);
  if (anchored.value) return { value: anchored.value, raw: anchored.raw, bbox: box };

  // Como o recorte contém SOMENTE o quadro do cliente, podemos escolher a melhor
  // linha alfabética mesmo se o OCR tiver perdido as palavras Para e CPF.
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
  // Telefone continua estritamente ligado à palavra Celular/Telefone/Fone.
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

export function extractAndValidateDate(raw: string): string {
  const normalized = numericOCR(raw)
    .replace(/\|/g, "/")
    .replace(/[.\-]/g, "/");

  const separated = normalized.match(/\b([0-3]?\d)\s*\/\s*([0-1]?\d)\s*\/\s*(20\d{2}|\d{2})\b/);
  if (separated) {
    const day = Number(separated[1]);
    const month = Number(separated[2]);
    let year = Number(separated[3]);
    if (year < 100) year += 2000;

    if (isValidDateParts(day, month, year)) {
      return `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
    }
  }

  // Alguns prints pequenos fazem o OCR perder as barras: 14092026.
  const compactMatches = normalized.match(/\b\d{8}\b/g) ?? [];
  for (const compact of compactMatches) {
    const day = Number(compact.slice(0, 2));
    const month = Number(compact.slice(2, 4));
    const year = Number(compact.slice(4, 8));
    if (isValidDateParts(day, month, year)) {
      return `${compact.slice(0, 2)}/${compact.slice(2, 4)}/${compact.slice(4, 8)}`;
    }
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
    if (/(?:^| )DATA(?: |$)/.test(normalized)) score += 100;
    if (normalized.includes("APROVACAO")) score -= 120;

    const cx = (line.bbox.x0 + line.bbox.x1) / 2;
    const cy = (line.bbox.y0 + line.bbox.y1) / 2;
    if (cx > pageBox.x0 + pageWidth * 0.58) score += 45;
    if (cy < pageBox.y0 + pageHeight * 0.42) score += 40;
    if (cy > pageBox.y0 + pageHeight * 0.72) score -= 50;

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
  // Mantém a lógica que já acertou o valor: Total da proposta é prioridade máxima.
  const anchors = [
    { phrase: "TOTAL DA PROPOSTA", score: 400 },
    { phrase: "VALOR TOTAL", score: 300 },
    { phrase: "TOTAL PROPOSTA", score: 280 },
    { phrase: "VALOR A VISTA", score: 180 },
  ];

  let best: (FoundAmount & { score: number }) | null = null;

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (!line) continue;
    const normalized = normalizeForMatch(line.text);

    for (const anchor of anchors) {
      if (!normalized.includes(anchor.phrase)) continue;

      const directValues = moneyValues(line.text);
      if (directValues.length) {
        const numeric = directValues[directValues.length - 1] ?? 0;
        if (numeric > 0) {
          const candidate = {
            value: formatMoney(numeric),
            numeric,
            raw: line.text,
            bbox: line.bbox,
            score: anchor.score + 100,
          };
          if (!best || candidate.score > best.score) best = candidate;
        }
      }

      for (let otherIndex = 0; otherIndex < lines.length; otherIndex++) {
        if (otherIndex === index) continue;
        const other = lines[otherIndex];
        if (!other) continue;

        const gap = verticalGap(line.bbox, other.bbox);
        if (gap > Math.max(90, (line.bbox.y1 - line.bbox.y0) * 4)) continue;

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
        const score = anchor.score + (below ? 80 : 20) - gap / 5;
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
  }

  if (best) return { value: best.value, numeric: best.numeric, raw: best.raw, bbox: best.bbox };

  // Fallback estrito: NUNCA pega qualquer preço de item.
  const rows = textLines(rawText);
  for (const phrase of ["TOTAL DA PROPOSTA", "VALOR TOTAL", "TOTAL PROPOSTA", "VALOR A VISTA"]) {
    for (let index = 0; index < rows.length; index++) {
      const row = rows[index];
      if (!row || !normalizeForMatch(row).includes(phrase)) continue;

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
  const scale = Math.min(9, Math.max(3, targetWidth / sourceWidth));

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
    const fullPrepared = makeOcrImage(loaded.image, pageBox, 2400, 1.22);

    worker = await createWorker(["por", "eng"], 1, {
      logger: (message) => {
        if (message.status === "recognizing text" && typeof message.progress === "number") {
          onProgress?.(Math.max(5, Math.min(96, Math.round(5 + message.progress * 80))));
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

    // Cliente: segunda leitura exclusiva do quadro esquerdo superior.
    if (!client.value) {
      onProgress?.(86);
      const clientBox = ratioToBox(pageBox, FALLBACK_ROI.client);
      const preparedClient = makeOcrImage(loaded.image, clientBox, 1800, 1.12);
      const focused = await recognizeRegion(worker, preparedClient.dataUrl, PSM.SINGLE_BLOCK);
      clientFallbackText = focused.text;
      client = clientFromFocusedText(clientFallbackText, clientBox);
    }

    // Data: segunda leitura exclusiva do quadro superior direito.
    if (!date.value) {
      onProgress?.(91);
      const dateBox = ratioToBox(pageBox, FALLBACK_ROI.date);
      const preparedDate = makeOcrImage(loaded.image, dateBox, 1500, 1.12);

      let focusedDate = await recognizeRegion(worker, preparedDate.dataUrl, PSM.SINGLE_BLOCK);
      dateFallbackText = focusedDate.text;
      let value = extractAndValidateDate(dateFallbackText);

      // Se ainda falhar, uma última passagem somente com caracteres de data.
      if (!value) {
        focusedDate = await recognizeRegion(
          worker,
          preparedDate.dataUrl,
          PSM.SPARSE_TEXT,
          "0123456789/.- |",
        );
        dateFallbackText = `${dateFallbackText}\n${focusedDate.text}`.trim();
        value = extractAndValidateDate(focusedDate.text) || extractAndValidateDate(dateFallbackText);
      }

      if (value) {
        date = { value, raw: dateFallbackText, bbox: dateBox };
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
          dateFallbackText ? "Data — leitura focada do quadro superior direito" : "Data — campo da proposta",
          "Data",
          date.raw || dateFallbackText,
          date.value,
          dateFallbackText
            ? "Data recuperada por uma segunda leitura somente do quadro da data."
            : "Data DD/MM/AAAA identificada no cabeçalho da proposta.",
          "Data válida não foi localizada nem na página inteira nem no quadro focado.",
        ),
        makeLog(
          "Valor — Total da proposta",
          "Valor",
          amount.raw,
          amount.value ? `R$ ${amount.value}` : "",
          "Valor extraído somente de Total da proposta / Valor Total.",
          "Campo Total da proposta não localizado. Preços de itens foram ignorados.",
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
