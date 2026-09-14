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

type RatioRect = { x: number; y: number; width: number; height: number };
type Box = { x0: number; y0: number; x1: number; y1: number };
type Worker = Awaited<ReturnType<typeof createWorker>>;

// Todas as regiões são relativas À FOLHA do orçamento, não à imagem inteira.
const ROI = {
  client: { x: 0.035, y: 0.19, width: 0.65, height: 0.155 },
  clientNameValue: { x: 0.02, y: 0.215, width: 0.66, height: 0.045 },
  phoneValue: { x: 0.07, y: 0.275, width: 0.34, height: 0.05 },
  date: { x: 0.82, y: 0.275, width: 0.17, height: 0.055 },
  dateFallback: { x: 0.67, y: 0.21, width: 0.32, height: 0.14 },
  amountFooter: { x: 0.70, y: 0.875, width: 0.29, height: 0.12 },
  amountVista: { x: 0.04, y: 0.63, width: 0.92, height: 0.12 },
} satisfies Record<string, RatioRect>;

const lines = (text: string) =>
  text
    .split(/\r?\n/)
    .map((v) => v.replace(/\s+/g, " ").trim())
    .filter(Boolean);

const numericOCR = (v: string) =>
  v.replace(/[OoQq]/g, "0")
    .replace(/[Il!]/g, "1")
    .replace(/[Ss]/g, "5")
    .replace(/[Bb]/g, "8");

function cleanClientCandidate(value: string): string {
  let s = value
    .replace(/^\s*Para\s*[:=\-]?\s*/i, "")
    .replace(/\s+(?:CPF|CNPJ|Celular|Telefone|Fone|WhatsApp|Data|Proposta)\b.*$/i, "")
    .replace(/[^A-Za-zÀ-ÖØ-öø-ÿ&.'\-\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const tokens = s.split(" ").filter(Boolean);
  const validTokens = tokens.filter((token) => {
    const letters = (token.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g) || []).length;
    const digits = (token.match(/\d/g) || []).length;
    return letters > 0 && digits === 0;
  });
  if (validTokens.length) s = validTokens.join(" ");

  const letters = (s.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g) || []).length;
  if (letters < 2) return "";
  if (/^(?:Para|CPF|CNPJ|Celular|Telefone|Fone|WhatsApp|Data|Proposta|Vendedor|Itens?)\b/i.test(s)) return "";
  return s;
}

function clientFrom(text: string): string {
  const all = lines(text);
  if (!all.length) return "";

  for (const row of all) {
    const m = row.match(/\b(?:CPF|CNPJ)\b/i);
    if (m?.index !== undefined) {
      const before = cleanClientCandidate(row.slice(0, m.index));
      if (before) return before;
    }
  }

  for (let i = 1; i < all.length; i++) {
    if (/^(?:CPF|CNPJ)\b/i.test(all[i] ?? "")) {
      const previous = cleanClientCandidate(all[i - 1] ?? "");
      if (previous) return previous;
    }
  }

  for (let i = 0; i < all.length; i++) {
    const m = (all[i] ?? "").match(/^Para\b\s*[:=\-]?\s*(.*)$/i);
    if (!m) continue;
    const same = cleanClientCandidate(m[1] ?? "");
    if (same) return same;
    for (let j = i + 1; j < Math.min(all.length, i + 4); j++) {
      const row = all[j] ?? "";
      if (/^(?:CPF|CNPJ|Celular|Telefone|Fone|WhatsApp)\b/i.test(row)) break;
      const candidate = cleanClientCandidate(row);
      if (candidate) return candidate;
    }
  }

  const candidates = all
    .map(cleanClientCandidate)
    .filter((v) => v.length >= 3 && !/\d/.test(v));
  const upper = candidates.find((v) => {
    const letters = v.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, "");
    return letters.length >= 3 && letters === letters.toUpperCase();
  });
  return upper || candidates[0] || "";
}

function phoneDigits(raw: string): string {
  let d = numericOCR(raw).replace(/\D/g, "");
  if (d.startsWith("55") && (d.length === 12 || d.length === 13)) d = d.slice(2);
  return d;
}

export function formatBrazilianPhone(raw: string): string {
  const d = phoneDigits(raw);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return "";
}

function phoneFrom(text: string): string {
  const all = lines(text);
  const marked = all.filter((v) => /\b(?:Celular|Telefone|Fone|WhatsApp|Tel)\b/i.test(v));
  const ordered = [...marked, ...all.filter((v) => !marked.includes(v))];

  for (const row of ordered) {
    const part = row.replace(/^.*?\b(?:Celular|Telefone|Fone|WhatsApp|Tel)\b\s*[:=\-]?\s*/i, "");
    const normalized = numericOCR(part);
    const m = normalized.match(/(?:\+?55\D*)?\(?\d{2}\)?\D*\d{4,5}\D*\d{4}/);
    const formatted = m ? formatBrazilianPhone(m[0]) : formatBrazilianPhone(normalized);
    if (formatted) return formatted;
  }
  return "";
}

export function extractAndValidateDate(raw: string): string {
  const s = numericOCR(raw).replace(/\|/g, "/").replace(/[.\-]/g, "/");
  const m = s.match(/\b([0-3]?\d)\s*\/\s*([0-1]?\d)\s*\/\s*(20\d{2}|\d{2})\b/);
  if (!m) return "";

  const day = Number(m[1]);
  const month = Number(m[2]);
  let year = Number(m[3]);
  if (year < 100) year += 2000;

  if (
    year < 2020 ||
    year > 2035 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > new Date(year, month, 0).getDate()
  ) return "";

  return `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
}

function dateFrom(text: string): string {
  for (const row of lines(text)) {
    const d = extractAndValidateDate(row);
    if (d) return d;
  }
  return extractAndValidateDate(text);
}

function moneyNumber(raw: string): number {
  const s = numericOCR(raw)
    .replace(/\s(?=\d{3}(?:\D|$))/g, ".")
    .replace(/[^\d.,]/g, "");
  const pos = Math.max(s.lastIndexOf(","), s.lastIndexOf("."));
  if (pos <= 0 || s.length - pos - 1 !== 2) return 0;
  const n = Number(`${s.slice(0, pos).replace(/[.,]/g, "")}.${s.slice(pos + 1)}`);
  return Number.isFinite(n) ? n : 0;
}

function amountFrom(text: string): { formatted: string; numeric: number; raw: string } {
  const all = lines(text);
  const priority = all.filter((v) =>
    /\b(?:Valor\s+(?:a|à)\s+Vista|Valor\s+Total|Total\s+da\s+Proposta|Pre[cç]o\s+total)\b/i.test(v),
  );
  const ordered = [...priority, ...all.filter((v) => !priority.includes(v))];

  for (const row of ordered) {
    const matches = numericOCR(row).match(/\b\d{1,3}(?:[.\s]\d{3})*[,.]\d{2}\b|\b\d+[,.]\d{2}\b/g) ?? [];
    const values = matches.map(moneyNumber).filter((v) => v > 0 && v < 100_000_000);
    if (!values.length) continue;
    const n = Math.max(...values);
    return {
      formatted: n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      numeric: n,
      raw: row,
    };
  }
  return { formatted: "", numeric: 0, raw: "" };
}

function log(
  regionName: string,
  label: string,
  raw: string,
  value: string,
  ok: string,
  fail: string,
): RegionLogItem {
  return value
    ? { regionName, label, rawTextFound: raw || "(vazio)", extractedValue: value, status: "success", notes: ok }
    : {
        regionName,
        label,
        rawTextFound: raw || "(vazio)",
        extractedValue: "",
        status: "empty",
        failureReason: fail,
        notes: "Preencha manualmente se o print estiver fora do modelo padrão.",
      };
}

export function parseCasaDoAcoTemplate(text: string): ParsedOCRResult {
  const clientName = clientFrom(text);
  const phone = phoneFrom(text);
  const budgetDate = dateFrom(text);
  const amount = amountFrom(text);

  return {
    clientName,
    phone,
    budgetAmount: amount.formatted,
    numericAmount: amount.numeric,
    budgetDate,
    rawText: text,
    fieldsDetected: {
      clientName: !!clientName,
      phone: !!phone,
      budgetAmount: !!amount.formatted,
      budgetDate: !!budgetDate,
    },
    regionLogs: [
      log("Texto — cliente", "Cliente", text, clientName, "Cliente identificado.", "Cliente não localizado."),
      log("Texto — celular", "Celular", text, phone, "Telefone validado.", "Celular não localizado."),
      log("Texto — data", "Data", text, budgetDate, "Data validada.", "Data não localizada."),
      log("Texto — valor", "Valor", amount.raw || text, amount.formatted ? `R$ ${amount.formatted}` : "", "Valor identificado.", "Valor não localizado."),
    ],
    detectedBoxes: [],
  };
}

async function loadImage(
  source: string | File | Blob,
): Promise<{ image: HTMLImageElement; url: string; revoke: boolean }> {
  const url = typeof source === "string" ? source : URL.createObjectURL(source);
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve({ image, url, revoke: typeof source !== "string" });
    image.onerror = () => reject(new Error("Falha ao carregar o print."));
    image.src = url;
  });
}

function longestRun(flags: boolean[]): { start: number; end: number } | null {
  let bestStart = -1;
  let bestEnd = -1;
  let currentStart = -1;

  for (let i = 0; i <= flags.length; i++) {
    const on = i < flags.length && flags[i] === true;
    if (on && currentStart === -1) currentStart = i;
    if ((!on || i === flags.length) && currentStart !== -1) {
      const end = i - 1;
      if (bestStart === -1 || end - currentStart > bestEnd - bestStart) {
        bestStart = currentStart;
        bestEnd = end;
      }
      currentStart = -1;
    }
  }

  return bestStart >= 0 ? { start: bestStart, end: bestEnd } : null;
}

// Detecta automaticamente a folha clara dentro do print.
function detectDocumentBox(image: HTMLImageElement): Box {
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx || width < 20 || height < 20) return { x0: 0, y0: 0, x1: width, y1: height };

  ctx.drawImage(image, 0, 0, width, height);
  const data = ctx.getImageData(0, 0, width, height).data;
  const stepX = Math.max(1, Math.floor(width / 500));
  const stepY = Math.max(1, Math.floor(height / 700));

  const colFlags = new Array<boolean>(width).fill(false);
  const rowFlags = new Array<boolean>(height).fill(false);

  for (let x = 0; x < width; x += stepX) {
    let light = 0;
    let total = 0;
    for (let y = 0; y < height; y += stepY) {
      const i = (y * width + x) * 4;
      const r = data[i] ?? 0;
      const g = data[i + 1] ?? 0;
      const b = data[i + 2] ?? 0;
      const lum = r * 0.299 + g * 0.587 + b * 0.114;
      if (lum > 190) light++;
      total++;
    }
    const value = total > 0 && light / total > 0.32;
    for (let k = x; k < Math.min(width, x + stepX); k++) colFlags[k] = value;
  }

  for (let y = 0; y < height; y += stepY) {
    let light = 0;
    let total = 0;
    for (let x = 0; x < width; x += stepX) {
      const i = (y * width + x) * 4;
      const r = data[i] ?? 0;
      const g = data[i + 1] ?? 0;
      const b = data[i + 2] ?? 0;
      const lum = r * 0.299 + g * 0.587 + b * 0.114;
      if (lum > 190) light++;
      total++;
    }
    const value = total > 0 && light / total > 0.32;
    for (let k = y; k < Math.min(height, y + stepY); k++) rowFlags[k] = value;
  }

  const xr = longestRun(colFlags);
  const yr = longestRun(rowFlags);
  if (!xr || !yr) return { x0: 0, y0: 0, x1: width, y1: height };

  const detectedWidth = xr.end - xr.start + 1;
  const detectedHeight = yr.end - yr.start + 1;
  if (detectedWidth < width * 0.45 || detectedHeight < height * 0.45) {
    return { x0: 0, y0: 0, x1: width, y1: height };
  }

  const pad = Math.max(1, Math.round(Math.min(width, height) * 0.005));
  return {
    x0: Math.max(0, xr.start - pad),
    y0: Math.max(0, yr.start - pad),
    x1: Math.min(width, xr.end + 1 + pad),
    y1: Math.min(height, yr.end + 1 + pad),
  };
}

function boxFromRatio(roi: RatioRect, documentBox: Box): Box {
  const docW = Math.max(1, documentBox.x1 - documentBox.x0);
  const docH = Math.max(1, documentBox.y1 - documentBox.y0);
  return {
    x0: Math.round(documentBox.x0 + roi.x * docW),
    y0: Math.round(documentBox.y0 + roi.y * docH),
    x1: Math.round(documentBox.x0 + (roi.x + roi.width) * docW),
    y1: Math.round(documentBox.y0 + (roi.y + roi.height) * docH),
  };
}

function crop(
  image: HTMLImageElement,
  roi: RatioRect,
  documentBox: Box,
): { dataUrl: string; bbox: Box } {
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  const raw = boxFromRatio(roi, documentBox);
  const bbox: Box = {
    x0: Math.max(0, Math.min(width - 1, raw.x0)),
    y0: Math.max(0, Math.min(height - 1, raw.y0)),
    x1: Math.max(1, Math.min(width, raw.x1)),
    y1: Math.max(1, Math.min(height, raw.y1)),
  };

  const sw = Math.max(1, bbox.x1 - bbox.x0);
  const sh = Math.max(1, bbox.y1 - bbox.y0);
  const scale = Math.max(3, Math.min(9, 1300 / sw));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(sw * scale);
  canvas.height = Math.round(sh * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return { dataUrl: image.src, bbox };

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, bbox.x0, bbox.y0, sw, sh, 0, 0, canvas.width, canvas.height);

  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < img.data.length; i += 4) {
    const g = (img.data[i] ?? 0) * 0.299 + (img.data[i + 1] ?? 0) * 0.587 + (img.data[i + 2] ?? 0) * 0.114;
    const v = g > 235 ? 255 : Math.max(0, Math.min(255, (g - 128) * 1.75 + 128));
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);

  return { dataUrl: canvas.toDataURL("image/png"), bbox };
}

export async function preprocessCasaDoAcoDocument(
  source: string | File | Blob,
): Promise<{ dataUrl: string; width: number; height: number; rawUrl: string }> {
  const loaded = await loadImage(source);
  const documentBox = detectDocumentBox(loaded.image);
  const prepared = crop(loaded.image, { x: 0, y: 0, width: 1, height: 1 }, documentBox);
  return {
    dataUrl: prepared.dataUrl,
    width: documentBox.x1 - documentBox.x0,
    height: documentBox.y1 - documentBox.y0,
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
  for (const b of boxes) {
    ctx.lineWidth = 2;
    ctx.strokeStyle = b.color;
    ctx.fillStyle = `${b.color}20`;
    ctx.fillRect(b.bbox.x0, b.bbox.y0, b.bbox.x1 - b.bbox.x0, b.bbox.y1 - b.bbox.y0);
    ctx.strokeRect(b.bbox.x0, b.bbox.y0, b.bbox.x1 - b.bbox.x0, b.bbox.y1 - b.bbox.y0);
  }

  const out = canvas.toDataURL("image/png");
  if (loaded.revoke) URL.revokeObjectURL(loaded.url);
  return out;
}

async function read(worker: Worker, dataUrl: string, psm: PSM): Promise<string> {
  await worker.setParameters({ tessedit_pageseg_mode: psm, tessedit_char_whitelist: "" });
  const r = await worker.recognize(dataUrl);
  return lines(r.data.text ?? "").join("\n");
}

async function readPhoneNumber(worker: Worker, dataUrl: string): Promise<string> {
  await worker.setParameters({
    tessedit_pageseg_mode: PSM.SINGLE_LINE,
    tessedit_char_whitelist: "0123456789()+-., ",
  });
  const r = await worker.recognize(dataUrl);
  await worker.setParameters({ tessedit_char_whitelist: "" });
  return lines(r.data.text ?? "").join("\n");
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
    const documentBox = detectDocumentBox(loaded.image);

    const clientCrop = crop(loaded.image, ROI.client, documentBox);
    const clientNameCrop = crop(loaded.image, ROI.clientNameValue, documentBox);
    const phoneCrop = crop(loaded.image, ROI.phoneValue, documentBox);
    const dateCrop = crop(loaded.image, ROI.date, documentBox);
    const dateFallbackCrop = crop(loaded.image, ROI.dateFallback, documentBox);
    const footerCrop = crop(loaded.image, ROI.amountFooter, documentBox);
    const vistaCrop = crop(loaded.image, ROI.amountVista, documentBox);

    let base = 8;
    let span = 18;
    worker = await createWorker(["por", "eng"], 1, {
      logger: (m) => {
        if (m.status === "recognizing text" && typeof m.progress === "number") {
          onProgress?.(Math.min(99, Math.round(base + m.progress * span)));
        }
      },
    });

    base = 8;
    span = 18;
    const clientText = await read(worker, clientCrop.dataUrl, PSM.SINGLE_BLOCK);
    let clientName = clientFrom(clientText);
    let phone = phoneFrom(clientText);

    base = 26;
    span = 12;
    const clientNameText = await read(worker, clientNameCrop.dataUrl, PSM.SINGLE_LINE);
    if (!clientName) clientName = clientFrom(clientNameText);

    base = 38;
    span = 12;
    const phoneText = await readPhoneNumber(worker, phoneCrop.dataUrl);
    const precisePhone = phoneFrom(phoneText);
    if (precisePhone) phone = precisePhone;

    base = 50;
    span = 14;
    let dateText = await read(worker, dateCrop.dataUrl, PSM.SINGLE_LINE);
    let budgetDate = dateFrom(dateText);
    let dateBox = dateCrop.bbox;
    if (!budgetDate) {
      base = 58;
      span = 8;
      const fallbackDateText = await read(worker, dateFallbackCrop.dataUrl, PSM.SPARSE_TEXT);
      dateText = `${dateText}\n${fallbackDateText}`;
      budgetDate = dateFrom(dateText);
      dateBox = dateFallbackCrop.bbox;
    }

    base = 66;
    span = 20;
    const footerText = await read(worker, footerCrop.dataUrl, PSM.SINGLE_BLOCK);
    let amount = amountFrom(footerText);
    let amountText = footerText;
    let amountBox = footerCrop.bbox;
    let vistaText = "";
    if (!amount.formatted) {
      base = 86;
      span = 12;
      vistaText = await read(worker, vistaCrop.dataUrl, PSM.SINGLE_LINE);
      amount = amountFrom(vistaText);
      amountText = vistaText;
      amountBox = vistaCrop.bbox;
    }

    const rawText = [
      `[FOLHA DETECTADA] x=${documentBox.x0}-${documentBox.x1} y=${documentBox.y0}-${documentBox.y1}`,
      "[CLIENTE — BLOCO]",
      clientText,
      "[CLIENTE — LINHA]",
      clientNameText,
      "[CELULAR]",
      phoneText,
      "[DATA]",
      dateText,
      "[VALOR TOTAL]",
      footerText,
      "[VALOR À VISTA]",
      vistaText,
    ].join("\n");

    if (!clientName || !phone || !budgetDate || !amount.formatted) {
      const fallback = parseCasaDoAcoTemplate(rawText);
      clientName ||= fallback.clientName;
      phone ||= fallback.phone;
      budgetDate ||= fallback.budgetDate;
      if (!amount.formatted && fallback.budgetAmount) {
        amount = { formatted: fallback.budgetAmount, numeric: fallback.numericAmount, raw: rawText };
      }
    }

    const boxes: DetectedBoundingBox[] = [];
    if (clientName) boxes.push({ field: "client", label: "Cliente", color: "#2563eb", bbox: clientCrop.bbox, value: clientName });
    if (phone) boxes.push({ field: "phone", label: "Celular", color: "#0ea5e9", bbox: phoneCrop.bbox, value: phone });
    if (budgetDate) boxes.push({ field: "date", label: "Data", color: "#f97316", bbox: dateBox, value: budgetDate });
    if (amount.formatted) boxes.push({ field: "budget", label: "Valor", color: "#10b981", bbox: amountBox, value: `R$ ${amount.formatted}` });

    const result: ParsedOCRResult = {
      clientName,
      phone,
      budgetAmount: amount.formatted,
      numericAmount: amount.numeric,
      budgetDate,
      rawText,
      fieldsDetected: {
        clientName: !!clientName,
        phone: !!phone,
        budgetAmount: !!amount.formatted,
        budgetDate: !!budgetDate,
      },
      regionLogs: [
        log("Folha detectada → bloco do cliente", "Cliente", clientText, clientName, "Nome lido dentro da folha detectada automaticamente.", "Cliente não identificado."),
        log("Folha detectada → celular", "Celular", phoneText || clientText, phone, "Telefone lido na posição correta da folha.", "Celular não identificado."),
        log("Folha detectada → data", "Data", dateText, budgetDate, "Data lida na posição correta da folha.", "Data não identificada."),
        log("Folha detectada → valor", "Valor", amountText, amount.formatted ? `R$ ${amount.formatted}` : "", "Valor lido na posição correta da folha.", "Valor não identificado."),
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
      fieldsDetected: { clientName: false, phone: false, budgetAmount: false, budgetDate: false },
      regionLogs: [log("OCR", "Leitura", "", "", "", "Erro ao processar o print.")],
      detectedBoxes: [],
    };
  } finally {
    if (worker) await worker.terminate();
    if (loaded?.revoke) URL.revokeObjectURL(loaded.url);
  }
}
