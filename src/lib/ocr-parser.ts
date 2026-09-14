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

  return candidate;
}

function clientFromText(text: string): string {
  const rows = textLines(text);

  for (const row of rows) {
    const marker = row.search(/\b(?:CPF|CNPJ)\b/i);
    if (marker < 0) continue;
    let before = row.slice(0, marker);
    const paraIndex = before.search(/\bPara\b/i);
    if (paraIndex >= 0) before = before.slice(paraIndex + 4);
    const value = cleanClientCandidate(before);
    if (value) return value;
  }

  for (let index = 1; index < rows.length; index++) {
    if (!/^(?:CPF|CNPJ)\b/i.test(rows[index] ?? "")) continue;
    const value = cleanClientCandidate(rows[index - 1] ?? "");
    if (value) return value;
  }

  for (const row of rows) {
    const normalized = normalizeForMatch(row);
    if (
      normalized.includes("CELULAR") ||
      normalized.includes("TELEFONE") ||
      normalized.includes("VENDEDOR") ||
      normalized.includes("PROPOSTA")
    ) {
      continue;
    }

    const value = cleanClientCandidate(row);
    if (!value) continue;
    const letters = value.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, "");
    if (letters.length < 3) continue;
    if (letters === letters.toUpperCase()) return value;
  }

  return "";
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

function phoneFromText(text: string): string {
  const rows = textLines(text);
  const preferred = rows.filter((row) => /(?:Celular|Telefone|Fone|WhatsApp|Tel)\b/i.test(row));
  const ordered = [...preferred, ...rows.filter((row) => !preferred.includes(row))];

  for (const row of ordered) {
    const normalized = numericOCR(row);
    const match = normalized.match(/(?:\+?55\D*)?\(?\d{2}\)?\D*\d{4,5}\D*\d{4}/);
    if (!match) continue;
    const value = formatBrazilianPhone(match[0]);
    if (value) return value;
  }

  return "";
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

  const separated = normalized.match(/(?:^|\D)([0-3]?\d)\D{1,4}([0-1]?\d)\D{1,4}(20\d{2})(?:\D|$)/);
  if (separated) {
    const day = Number(separated[1]);
    const month = Number(separated[2]);
    const year = Number(separated[3]);
    if (isValidDateParts(day, month, year)) return formatDate(day, month, year);
  }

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

function amountFromLines(lines: SpatialLine[], rawText: string): FoundAmount {
  let best: (FoundAmount & { score: number }) | null = null;

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (!line || !normalizeForMatch(line.text).includes("TOTAL DA PROPOSTA")) continue;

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

      const anchorWidth = Math.max(1, line.bbox.x1 - line.bbox.x0);
      const overlap = horizontalOverlap(line.bbox, other.bbox);
      const centerDistance = Math.abs(
        (other.bbox.x0 + other.bbox.x1) / 2 - (line.bbox.x0 + line.bbox.x1) / 2,
      );
      if (!(overlap > anchorWidth * 0.15 || centerDistance < anchorWidth)) continue;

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

  const rows = textLines(rawText);
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index];
    if (!row || !normalizeForMatch(row).includes("TOTAL DA PROPOSTA")) continue;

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
  const rows: SpatialLine[] = textLines(text).map((row) => ({ text: row, bbox: EMPTY_BOX }));
  const clientName = clientFromText(text);
  const phone = phoneFromText(text);
  const budgetDate = extractAndValidateDate(text);
  const amount = amountFromLines(rows, text);

  return {
    clientName,
    phone,
    budgetAmount: amount.value,
    numericAmount: amount.numeric,
    budgetDate,
    rawText: text,
    fieldsDetected: {
      clientName: !!clientName,
      phone: !!phone,
      budgetAmount: !!amount.value,
      budgetDate: !!budgetDate,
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

function findPrintedTop(image: HTMLImageElement, pageBox: Box): number {
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return pageBox.y0;

  ctx.drawImage(image, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const left = Math.max(pageBox.x0, Math.round(pageBox.x0 + (pageBox.x1 - pageBox.x0) * 0.03));
  const right = Math.min(pageBox.x1, Math.round(pageBox.x0 + (pageBox.x1 - pageBox.x0) * 0.97));

  for (let y = pageBox.y0; y < pageBox.y1; y++) {
    let dark = 0;
    for (let x = left; x < right; x += 2) {
      const index = (y * width + x) * 4;
      const lum =
        (pixels[index] ?? 255) * 0.299 +
        (pixels[index + 1] ?? 255) * 0.587 +
        (pixels[index + 2] ?? 255) * 0.114;
      if (lum < 210) dark++;
    }
    if (dark >= 3) return y;
  }

  return pageBox.y0;
}

function headerBox(pageBox: Box, printedTop: number, x0Ratio: number, x1Ratio: number, y0WidthRatio: number, y1WidthRatio: number): Box {
  const pageWidth = Math.max(1, pageBox.x1 - pageBox.x0);
  return {
    x0: Math.round(pageBox.x0 + pageWidth * x0Ratio),
    x1: Math.round(pageBox.x0 + pageWidth * x1Ratio),
    y0: Math.round(printedTop + pageWidth * y0WidthRatio),
    y1: Math.round(printedTop + pageWidth * y1WidthRatio),
  };
}

function makeOcrImage(
  image: HTMLImageElement,
  sourceBox: Box,
  targetWidth = 2200,
  contrast = 1.2,
): { dataUrl: string; scale: number } {
  const sourceWidth = Math.max(1, sourceBox.x1 - sourceBox.x0);
  const sourceHeight = Math.max(1, sourceBox.y1 - sourceBox.y0);
  const scale = Math.min(12, Math.max(3, targetWidth / sourceWidth));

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
  return { text: result.data.text ?? "", data: result.data };
}

export async function preprocessCasaDoAcoDocument(
  source: string | File | Blob,
): Promise<{ dataUrl: string; width: number; height: number; rawUrl: string }> {
  const loaded = await loadImage(source);
  const pageBox = findBrightPage(loaded.image);
  const prepared = makeOcrImage(loaded.image, pageBox, 2400, 1.18);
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
    const w = Math.max(1, item.bbox.x1 - item.bbox.x0);
    const h = Math.max(1, item.bbox.y1 - item.bbox.y0);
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
    onProgress?.(4);
    loaded = await loadImage(source);
    const pageBox = findBrightPage(loaded.image);
    const printedTop = findPrintedTop(loaded.image, pageBox);

    const clientBox = headerBox(pageBox, printedTop, 0.05, 0.66, 0.20, 0.37);
    const dateBroadBox = headerBox(pageBox, printedTop, 0.65, 0.95, 0.21, 0.37);
    const dateValueBox = headerBox(pageBox, printedTop, 0.80, 0.95, 0.275, 0.35);

    const fullPrepared = makeOcrImage(loaded.image, pageBox, 2400, 1.18);
    const clientPrepared = makeOcrImage(loaded.image, clientBox, 2000, 1.12);
    const dateBroadPrepared = makeOcrImage(loaded.image, dateBroadBox, 1800, 1.08);
    const dateValuePrepared = makeOcrImage(loaded.image, dateValueBox, 1800, 1.05);

    worker = await createWorker(["por", "eng"], 1, {
      logger: (message) => {
        if (message.status === "recognizing text" && typeof message.progress === "number") {
          onProgress?.(Math.max(5, Math.min(96, Math.round(5 + message.progress * 75))));
        }
      },
    });

    const fullRecognition = await recognizeRegion(worker, fullPrepared.dataUrl, PSM.SPARSE_TEXT);
    const rawText = fullRecognition.text;
    const spatialLines = buildSpatialLines(fullRecognition.data, pageBox, fullPrepared.scale);

    onProgress?.(78);
    const clientRecognition = await recognizeRegion(worker, clientPrepared.dataUrl, PSM.SINGLE_BLOCK);
    const clientText = clientRecognition.text;
    const clientName = clientFromText(clientText) || clientFromText(rawText);
    const phone = phoneFromText(clientText) || phoneFromText(rawText);

    onProgress?.(85);
    let dateRecognition = await recognizeRegion(
      worker,
      dateValuePrepared.dataUrl,
      PSM.SINGLE_LINE,
      "0123456789/.- ",
    );
    let dateText = dateRecognition.text;
    let budgetDate = extractAndValidateDate(dateText);
    let usedDateBox = dateValueBox;

    if (!budgetDate) {
      onProgress?.(90);
      dateRecognition = await recognizeRegion(
        worker,
        dateBroadPrepared.dataUrl,
        PSM.SPARSE_TEXT,
        "0123456789/.- DataDATA ",
      );
      dateText = `${dateText}\n${dateRecognition.text}`.trim();
      budgetDate = extractAndValidateDate(dateText);
      usedDateBox = dateBroadBox;
    }

    if (!budgetDate) {
      budgetDate = extractAndValidateDate(rawText);
      if (budgetDate) usedDateBox = dateBroadBox;
    }

    const amount = amountFromLines(spatialLines, rawText);

    const combinedRawText = [
      rawText,
      `[CLIENTE — LEITURA FOCADA]\n${clientText}`,
      `[DATA — CÉLULA EXCLUSIVA]\n${dateText}`,
    ].join("\n");

    const boxes: DetectedBoundingBox[] = [];
    if (clientName) boxes.push({ field: "client", label: "Cliente", color: "#2563eb", bbox: clientBox, value: clientName });
    if (phone) boxes.push({ field: "phone", label: "Celular", color: "#0ea5e9", bbox: clientBox, value: phone });
    if (budgetDate) boxes.push({ field: "date", label: "Data", color: "#f97316", bbox: usedDateBox, value: budgetDate });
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
      clientName,
      phone,
      budgetAmount: amount.value,
      numericAmount: amount.numeric,
      budgetDate,
      rawText: combinedRawText,
      fieldsDetected: {
        clientName: !!clientName,
        phone: !!phone,
        budgetAmount: !!amount.value,
        budgetDate: !!budgetDate,
      },
      regionLogs: [
        makeLog(
          "Cliente — quadro Para",
          "Cliente",
          clientText,
          clientName,
          "Nome lido no quadro do cliente.",
          "Nome do cliente não localizado.",
        ),
        makeLog(
          "Telefone — quadro Para",
          "Telefone",
          clientText,
          phone,
          "Telefone lido no quadro do cliente.",
          "Telefone não localizado.",
        ),
        makeLog(
          "Data — célula exclusiva do orçamento",
          "Data",
          dateText,
          budgetDate,
          "Data lida diretamente da célula à direita do rótulo Data.",
          "Data do orçamento não localizada na célula dedicada.",
        ),
        makeLog(
          "Valor — Total da proposta",
          "Valor",
          amount.raw,
          amount.value ? `R$ ${amount.value}` : "",
          "Valor lido somente do campo Total da proposta.",
          "Campo Total da proposta não localizado.",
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
      regionLogs: [makeLog("OCR", "Leitura", "", "", "", "Erro durante o processamento do orçamento.")],
      detectedBoxes: [],
    };
  } finally {
    if (worker) await worker.terminate();
    if (loaded?.revoke) URL.revokeObjectURL(loaded.url);
  }
}
