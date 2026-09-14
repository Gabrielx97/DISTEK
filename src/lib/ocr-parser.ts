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
type SpatialLine = { text: string; bbox: Box };
type Worker = Awaited<ReturnType<typeof createWorker>>;

type FoundValue = {
  value: string;
  raw: string;
  bbox?: Box;
};

type FoundAmount = FoundValue & { numeric: number };

const EMPTY_BOX: Box = { x0: 0, y0: 0, x1: 0, y1: 0 };

const textLines = (text: string) =>
  text
    .split(/\r?\n/)
    .map((v) => v.replace(/\s+/g, " ").trim())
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
  const valid = tokens.filter((token) => {
    const letters = (token.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g) || []).length;
    const digits = (token.match(/\d/g) || []).length;
    return letters > 0 && digits === 0;
  });
  if (valid.length) candidate = valid.join(" ");

  if (candidate.length < 2) return "";
  if (/^(?:PARA|CPF|CNPJ|CELULAR|TELEFONE|FONE|WHATSAPP|DATA|PROPOSTA|VENDEDOR|ITENS?)\b/i.test(candidate)) {
    return "";
  }
  return candidate.trim();
}

function clientFromLines(lines: SpatialLine[], rawText: string): FoundValue {
  // 1) Melhor cenário: nome aparece antes de CPF/CNPJ na mesma linha.
  for (const line of lines) {
    const normalized = normalizeForMatch(line.text);
    if (!/(?:^| )CPF(?: |$)|(?:^| )CNPJ(?: |$)/.test(normalized)) continue;

    const marker = line.text.search(/\b(?:CPF|CNPJ)\b/i);
    if (marker < 0) continue;

    let before = line.text.slice(0, marker);
    const para = before.search(/\bPara\b/i);
    if (para >= 0) before = before.slice(para + 4);
    const value = cleanClientCandidate(before);
    if (value) return { value, raw: line.text, bbox: line.bbox };
  }

  // 2) Linha imediatamente anterior ao CPF/CNPJ.
  for (let i = 1; i < lines.length; i++) {
    const current = lines[i];
    const previous = lines[i - 1];
    if (!current || !previous) continue;
    if (!/^(?:CPF|CNPJ)\b/i.test(current.text.trim())) continue;
    const value = cleanClientCandidate(previous.text);
    if (value) return { value, raw: `${previous.text} | ${current.text}`, bbox: previous.bbox };
  }

  // 3) Âncora Para e linhas seguintes.
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line || !/\bPara\b/i.test(line.text)) continue;

    const same = cleanClientCandidate(line.text);
    if (same) return { value: same, raw: line.text, bbox: line.bbox };

    for (let j = i + 1; j < Math.min(lines.length, i + 4); j++) {
      const next = lines[j];
      if (!next) continue;
      if (/^(?:CPF|CNPJ|Celular|Telefone|Fone|WhatsApp)\b/i.test(next.text)) break;
      const value = cleanClientCandidate(next.text);
      if (value) return { value, raw: next.text, bbox: next.bbox };
    }
  }

  // 4) Texto simples (clipboard / fallback).
  const rawLines = textLines(rawText);
  for (const row of rawLines) {
    const marker = row.search(/\b(?:CPF|CNPJ)\b/i);
    if (marker < 0) continue;
    let before = row.slice(0, marker);
    const para = before.search(/\bPara\b/i);
    if (para >= 0) before = before.slice(para + 4);
    const value = cleanClientCandidate(before);
    if (value) return { value, raw: row };
  }

  return { value: "", raw: "" };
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
  // Só aceita número ligado às âncoras Celular/Telefone/Fone/WhatsApp.
  for (const line of lines) {
    if (!/(?:Celular|Telefone|Fone|WhatsApp|Tel)\b/i.test(line.text)) continue;
    const value = phoneFromLine(line.text);
    if (value) return { value, raw: line.text, bbox: line.bbox };
  }

  const rawLines = textLines(rawText);
  for (const row of rawLines) {
    if (!/(?:Celular|Telefone|Fone|WhatsApp|Tel)\b/i.test(row)) continue;
    const value = phoneFromLine(row);
    if (value) return { value, raw: row };
  }

  return { value: "", raw: "" };
}

export function extractAndValidateDate(raw: string): string {
  const normalized = numericOCR(raw)
    .replace(/\|/g, "/")
    .replace(/[.\-]/g, "/");
  const match = normalized.match(/\b([0-3]?\d)\s*\/\s*([0-1]?\d)\s*\/\s*(20\d{2}|\d{2})\b/);
  if (!match) return "";

  const day = Number(match[1]);
  const month = Number(match[2]);
  let year = Number(match[3]);
  if (year < 100) year += 2000;

  if (year < 2020 || year > 2035 || month < 1 || month > 12 || day < 1 || day > new Date(year, month, 0).getDate()) {
    return "";
  }

  return `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
}

function dateCandidates(lines: SpatialLine[]): Array<FoundValue & { score: number }> {
  const result: Array<FoundValue & { score: number }> = [];

  for (const line of lines) {
    const value = extractAndValidateDate(line.text);
    if (!value) continue;

    const normalized = normalizeForMatch(line.text);
    let score = 0;
    if (/(?:^| )DATA(?: |$)/.test(normalized)) score += 100;
    if (normalized.includes("APROVACAO")) score -= 100;
    result.push({ value, raw: line.text, bbox: line.bbox, score });
  }

  return result;
}

function dateFromLines(lines: SpatialLine[], pageBox: Box, rawText: string): FoundValue {
  const pageWidth = Math.max(1, pageBox.x1 - pageBox.x0);
  const pageHeight = Math.max(1, pageBox.y1 - pageBox.y0);
  const candidates = dateCandidates(lines);

  for (const item of candidates) {
    if (!item.bbox) continue;
    const cx = (item.bbox.x0 + item.bbox.x1) / 2;
    const cy = (item.bbox.y0 + item.bbox.y1) / 2;
    if (cx > pageBox.x0 + pageWidth * 0.58) item.score += 40;
    if (cy < pageBox.y0 + pageHeight * 0.45) item.score += 35;
    if (cy > pageBox.y0 + pageHeight * 0.75) item.score -= 40;
  }

  candidates.sort((a, b) => b.score - a.score || (a.bbox?.y0 ?? 999999) - (b.bbox?.y0 ?? 999999));
  const best = candidates[0];
  if (best) return { value: best.value, raw: best.raw, bbox: best.bbox };

  // Fallback textual: ainda exige uma data válida; nunca confunde número da proposta com data.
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
  return matches
    .map(moneyNumber)
    .filter((value) => value >= 1 && value < 100_000_000);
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

function amountFromLines(lines: SpatialLine[], pageBox: Box, rawText: string): FoundAmount {
  const anchors = [
    { phrase: "TOTAL DA PROPOSTA", score: 300 },
    { phrase: "VALOR TOTAL", score: 220 },
    { phrase: "TOTAL PROPOSTA", score: 210 },
    { phrase: "VALOR A VISTA", score: 150 },
  ];

  let best: (FoundAmount & { score: number }) | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const normalized = normalizeForMatch(line.text);

    for (const anchor of anchors) {
      if (!normalized.includes(anchor.phrase)) continue;

      // 1) Valor na mesma linha da âncora.
      const sameValues = moneyValues(line.text);
      if (sameValues.length) {
        const numeric = sameValues[sameValues.length - 1] ?? 0;
        if (numeric > 0) {
          const candidate = {
            value: formatMoney(numeric),
            numeric,
            raw: line.text,
            bbox: line.bbox,
            score: anchor.score + 80,
          };
          if (!best || candidate.score > best.score) best = candidate;
        }
      }

      // 2) Valor logo abaixo da célula "Total da proposta".
      for (let j = 0; j < lines.length; j++) {
        if (j === i) continue;
        const other = lines[j];
        if (!other) continue;
        const gap = verticalGap(line.bbox, other.bbox);
        if (gap > Math.max(90, (line.bbox.y1 - line.bbox.y0) * 4)) continue;

        const overlap = horizontalOverlap(line.bbox, other.bbox);
        const anchorWidth = Math.max(1, line.bbox.x1 - line.bbox.x0);
        const sameColumn = overlap > anchorWidth * 0.15 ||
          Math.abs((other.bbox.x0 + other.bbox.x1) / 2 - (line.bbox.x0 + line.bbox.x1) / 2) < anchorWidth;
        if (!sameColumn) continue;

        const values = moneyValues(other.text);
        if (!values.length) continue;
        const numeric = values[values.length - 1] ?? 0;
        if (numeric <= 0) continue;

        const below = other.bbox.y0 >= line.bbox.y0;
        const candidateScore = anchor.score + (below ? 70 : 20) - gap / 5;
        const candidate = {
          value: formatMoney(numeric),
          numeric,
          raw: `${line.text} → ${other.text}`,
          bbox: other.bbox,
          score: candidateScore,
        };
        if (!best || candidate.score > best.score) best = candidate;
      }
    }
  }

  if (best) {
    return { value: best.value, numeric: best.numeric, raw: best.raw, bbox: best.bbox };
  }

  // Fallback textual ESTRITO: somente linhas que contenham a âncora desejada.
  const rawLines = textLines(rawText);
  for (const phrase of ["TOTAL DA PROPOSTA", "VALOR TOTAL", "TOTAL PROPOSTA", "VALOR A VISTA"]) {
    for (let i = 0; i < rawLines.length; i++) {
      const row = rawLines[i];
      if (!row || !normalizeForMatch(row).includes(phrase)) continue;

      const direct = moneyValues(row);
      if (direct.length) {
        const numeric = direct[direct.length - 1] ?? 0;
        if (numeric > 0) return { value: formatMoney(numeric), numeric, raw: row };
      }

      const next = rawLines[i + 1];
      if (next) {
        const below = moneyValues(next);
        if (below.length) {
          const numeric = below[below.length - 1] ?? 0;
          if (numeric > 0) return { value: formatMoney(numeric), numeric, raw: `${row} → ${next}` };
        }
      }
    }
  }

  // IMPORTANTE: sem fallback para qualquer preço da página. Se não achou a âncora,
  // retorna vazio em vez de aceitar preço unitário, desconto ou subtotal.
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
    rawTextFound: raw || "(âncora não localizada)",
    extractedValue: "",
    status: "empty",
    failureReason,
    notes: "Preencha manualmente somente se o campo não estiver legível no print.",
  };
}

export function parseCasaDoAcoTemplate(text: string): ParsedOCRResult {
  const pseudoLines: SpatialLine[] = textLines(text).map((row) => ({ text: row, bbox: EMPTY_BOX }));
  const client = clientFromLines(pseudoLines, text);
  const phone = phoneFromLines(pseudoLines, text);
  const date = dateFromLines(pseudoLines, { x0: 0, y0: 0, x1: 1000, y1: 1000 }, text);
  const amount = amountFromLines(pseudoLines, { x0: 0, y0: 0, x1: 1000, y1: 1000 }, text);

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
      const lum = (pixels[index] ?? 0) * 0.299 + (pixels[index + 1] ?? 0) * 0.587 + (pixels[index + 2] ?? 0) * 0.114;
      if (lum > 185) bright++;
      total++;
    }
    const ratio = total ? bright / total : 0;
    for (let k = y; k < Math.min(height, y + step); k++) rowBright[k] = ratio;
  }

  for (let x = 0; x < width; x += step) {
    let bright = 0;
    let total = 0;
    for (let y = 0; y < height; y += step) {
      const index = (y * width + x) * 4;
      const lum = (pixels[index] ?? 0) * 0.299 + (pixels[index + 1] ?? 0) * 0.587 + (pixels[index + 2] ?? 0) * 0.114;
      if (lum > 185) bright++;
      total++;
    }
    const ratio = total ? bright / total : 0;
    for (let k = x; k < Math.min(width, x + step); k++) colBright[k] = ratio;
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

function makeOcrImage(image: HTMLImageElement, pageBox: Box): { dataUrl: string; scale: number } {
  const sourceWidth = Math.max(1, pageBox.x1 - pageBox.x0);
  const sourceHeight = Math.max(1, pageBox.y1 - pageBox.y0);
  const targetWidth = Math.max(2200, sourceWidth * 3);
  const scale = Math.min(7, targetWidth / sourceWidth);

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(sourceWidth * scale);
  canvas.height = Math.round(sourceHeight * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return { dataUrl: image.src, scale: 1 };

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(
    image,
    pageBox.x0,
    pageBox.y0,
    sourceWidth,
    sourceHeight,
    0,
    0,
    canvas.width,
    canvas.height,
  );

  // Conversão leve para tons de cinza, sem limiar agressivo.
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < imageData.data.length; i += 4) {
    const gray = (imageData.data[i] ?? 0) * 0.299 + (imageData.data[i + 1] ?? 0) * 0.587 + (imageData.data[i + 2] ?? 0) * 0.114;
    const adjusted = Math.max(0, Math.min(255, (gray - 128) * 1.25 + 128));
    imageData.data[i] = adjusted;
    imageData.data[i + 1] = adjusted;
    imageData.data[i + 2] = adjusted;
  }
  ctx.putImageData(imageData, 0, 0);

  return { dataUrl: canvas.toDataURL("image/png"), scale };
}

function toOriginalBox(raw: Box, pageBox: Box, scale: number): Box {
  return {
    x0: Math.round(pageBox.x0 + raw.x0 / scale),
    y0: Math.round(pageBox.y0 + raw.y0 / scale),
    x1: Math.round(pageBox.x0 + raw.x1 / scale),
    y1: Math.round(pageBox.y0 + raw.y1 / scale),
  };
}

function buildSpatialLines(data: unknown, pageBox: Box, scale: number): SpatialLine[] {
  const typed = data as {
    lines?: Array<{ text?: string; bbox?: Box }>;
  };
  const rawLines = typed.lines ?? [];

  return rawLines
    .map((line) => {
      const text = (line.text ?? "").replace(/\s+/g, " ").trim();
      const bbox = line.bbox ? toOriginalBox(line.bbox, pageBox, scale) : EMPTY_BOX;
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
    const w = Math.max(4, item.bbox.x1 - item.bbox.x0);
    const h = Math.max(4, item.bbox.y1 - item.bbox.y0);
    ctx.lineWidth = 2;
    ctx.strokeStyle = item.color;
    ctx.fillStyle = `${item.color}20`;
    ctx.fillRect(item.bbox.x0, item.bbox.y0, w, h);
    ctx.strokeRect(item.bbox.x0, item.bbox.y0, w, h);
  }

  const result = canvas.toDataURL("image/png");
  if (loaded.revoke) URL.revokeObjectURL(loaded.url);
  return result;
}

export async function performCasaDoAcoOCR(
  source: string | File | Blob,
  onProgress?: (progress: number) => void,
): Promise<ParsedOCRResult> {
  let worker: Worker | null = null;
  let loaded: Awaited<ReturnType<typeof loadImage>> | null = null;

  try {
    onProgress?.(5);
    loaded = await loadImage(source);
    const pageBox = findBrightPage(loaded.image);
    const prepared = makeOcrImage(loaded.image, pageBox);

    worker = await createWorker(["por", "eng"], 1, {
      logger: (message) => {
        if (message.status === "recognizing text" && typeof message.progress === "number") {
          onProgress?.(Math.max(5, Math.min(96, Math.round(5 + message.progress * 91))));
        }
      },
    });

    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    const recognized = await worker.recognize(prepared.dataUrl);
    const rawText = recognized.data.text ?? "";
    const lines = buildSpatialLines(recognized.data, pageBox, prepared.scale);

    const client = clientFromLines(lines, rawText);
    const phone = phoneFromLines(lines, rawText);
    const date = dateFromLines(lines, pageBox, rawText);
    const amount = amountFromLines(lines, pageBox, rawText);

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
      boxes.push({ field: "budget", label: "Total da proposta", color: "#10b981", bbox: amount.bbox, value: `R$ ${amount.value}` });
    }

    const result: ParsedOCRResult = {
      clientName: client.value,
      phone: phone.value,
      budgetAmount: amount.value,
      numericAmount: amount.numeric,
      budgetDate: date.value,
      rawText,
      fieldsDetected: {
        clientName: !!client.value,
        phone: !!phone.value,
        budgetAmount: !!amount.value,
        budgetDate: !!date.value,
      },
      regionLogs: [
        makeLog(
          "Cliente — âncora Para/CPF",
          "Cliente",
          client.raw,
          client.value,
          "Nome identificado somente no bloco Para/CPF.",
          "Nome do cliente não localizado perto de Para/CPF.",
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
          "Data — campo Data da proposta",
          "Data",
          date.raw,
          date.value,
          "Data DD/MM/AAAA identificada no cabeçalho da proposta.",
          "Data válida da proposta não localizada.",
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
