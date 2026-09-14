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

// Estas posições são relativas à ÁREA IMPRESSA do orçamento (conteúdo),
// e não à imagem inteira nem à folha branca. Assim funcionam tanto em
// screenshots recortados quanto em screenshots de uma página A4 completa.
const ROI = {
  clientBlock: { x: 0.0, y: 0.205, width: 0.70, height: 0.16 },
  clientName: { x: 0.0, y: 0.215, width: 0.68, height: 0.07 },
  phone: { x: 0.0, y: 0.275, width: 0.48, height: 0.10 },
  date: { x: 0.78, y: 0.275, width: 0.22, height: 0.10 },
  vista: { x: 0.0, y: 0.66, width: 0.68, height: 0.14 },
  footerAmount: { x: 0.72, y: 0.91, width: 0.28, height: 0.09 },
} satisfies Record<string, RatioRect>;

const lines = (text: string) =>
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

function cleanClientCandidate(value: string): string {
  let s = value
    .replace(/^\s*Para\s*[:=\-]?\s*/i, "")
    .replace(/\s+(?:CPF|CNPJ|Celular|Telefone|Fone|WhatsApp|Data|Proposta|Vendedor)\b.*$/i, "")
    .replace(/[^A-Za-zÀ-ÖØ-öø-ÿ&.'\-\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const tokens = s.split(" ").filter(Boolean);
  const cleanTokens = tokens.filter((token) => {
    const letters = (token.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g) || []).length;
    const digits = (token.match(/\d/g) || []).length;
    return letters > 0 && digits === 0;
  });
  if (cleanTokens.length) s = cleanTokens.join(" ");

  const letters = (s.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g) || []).length;
  if (letters < 2) return "";
  if (/^(?:Para|CPF|CNPJ|Celular|Telefone|Fone|WhatsApp|Data|Proposta|Vendedor|Itens?)\b/i.test(s)) return "";
  return s;
}

function clientFrom(text: string): string {
  const all = lines(text);

  // Nome imediatamente antes de CPF/CNPJ na mesma linha.
  for (const row of all) {
    const marker = row.match(/\b(?:CPF|CNPJ)\b/i);
    if (marker?.index !== undefined) {
      const before = cleanClientCandidate(row.slice(0, marker.index));
      if (before) return before;
    }
  }

  // Nome na linha anterior a CPF/CNPJ.
  for (let i = 1; i < all.length; i++) {
    if (/^(?:CPF|CNPJ)\b/i.test(all[i] ?? "")) {
      const candidate = cleanClientCandidate(all[i - 1] ?? "");
      if (candidate) return candidate;
    }
  }

  // Nome após "Para".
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

  // Último fallback: primeira sequência alfabética em caixa alta.
  const candidates = all.map(cleanClientCandidate).filter((v) => v.length >= 3);
  const upper = candidates.find((v) => {
    const onlyLetters = v.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, "");
    return onlyLetters.length >= 3 && onlyLetters === onlyLetters.toUpperCase();
  });
  return upper || "";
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

function phoneFrom(text: string): string {
  const all = lines(text);
  const preferred = all.filter((row) => /\b(?:Celular|Telefone|Fone|WhatsApp|Tel)\b/i.test(row));
  const ordered = [...preferred, ...all.filter((row) => !preferred.includes(row))];

  for (const row of ordered) {
    const afterLabel = row.replace(/^.*?\b(?:Celular|Telefone|Fone|WhatsApp|Tel)\b\s*[:=\-]?\s*/i, "");
    const normalized = numericOCR(afterLabel);
    const match = normalized.match(/(?:\+?55\D*)?\(?\d{2}\)?\D*\d{4,5}\D*\d{4}/);
    const value = match ? formatBrazilianPhone(match[0]) : formatBrazilianPhone(normalized);
    if (value) return value;
  }
  return "";
}

export function extractAndValidateDate(raw: string): string {
  const normalized = numericOCR(raw).replace(/\|/g, "/").replace(/[.\-]/g, "/");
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

function dateFrom(text: string): string {
  for (const row of lines(text)) {
    const date = extractAndValidateDate(row);
    if (date) return date;
  }
  return extractAndValidateDate(text);
}

function moneyNumber(raw: string): number {
  const cleaned = numericOCR(raw)
    .replace(/\s(?=\d{3}(?:\D|$))/g, ".")
    .replace(/[^\d.,]/g, "");

  const decimalPosition = Math.max(cleaned.lastIndexOf(","), cleaned.lastIndexOf("."));
  if (decimalPosition <= 0 || cleaned.length - decimalPosition - 1 !== 2) return 0;

  const value = Number(`${cleaned.slice(0, decimalPosition).replace(/[.,]/g, "")}.${cleaned.slice(decimalPosition + 1)}`);
  return Number.isFinite(value) ? value : 0;
}

function amountFrom(text: string): { formatted: string; numeric: number; raw: string } {
  const all = lines(text);

  // Só considera valores monetários em linhas que tenham âncoras financeiras.
  const financialLines = all.filter((row) =>
    /(?:VALOR\s+(?:A|À)\s+VISTA|Valor\s+(?:a|à)\s+Vista|Valor\s+Total|Total\s+da\s+Proposta|Pre[cç]o\s+total|Total\s+Proposta)/i.test(row),
  );

  const ordered = financialLines.length ? financialLines : all;
  for (const row of ordered) {
    const matches = numericOCR(row).match(/\d{1,3}(?:[.\s]\d{3})*[,.]\d{2}|\d+[,.]\d{2}/g) ?? [];
    const values = matches.map(moneyNumber).filter((n) => n >= 1 && n < 100_000_000);
    if (!values.length) continue;

    // Na mesma linha financeira, o maior valor normalmente é o total da proposta.
    const numeric = Math.max(...values);
    return {
      formatted: numeric.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      numeric,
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
    : { regionName, label, rawTextFound: raw || "(vazio)", extractedValue: "", status: "empty", failureReason: fail };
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

  const rowRatio = new Array<number>(height).fill(0);
  const colRatio = new Array<number>(width).fill(0);

  for (let y = 0; y < height; y++) {
    let bright = 0;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const lum = (pixels[i] ?? 0) * 0.299 + (pixels[i + 1] ?? 0) * 0.587 + (pixels[i + 2] ?? 0) * 0.114;
      if (lum > 190) bright++;
    }
    rowRatio[y] = bright / Math.max(1, width);
  }

  for (let x = 0; x < width; x++) {
    let bright = 0;
    for (let y = 0; y < height; y++) {
      const i = (y * width + x) * 4;
      const lum = (pixels[i] ?? 0) * 0.299 + (pixels[i + 1] ?? 0) * 0.587 + (pixels[i + 2] ?? 0) * 0.114;
      if (lum > 190) bright++;
    }
    colRatio[x] = bright / Math.max(1, height);
  }

  const ys = rowRatio.map((v, i) => (v > 0.5 ? i : -1)).filter((i) => i >= 0);
  const xs = colRatio.map((v, i) => (v > 0.5 ? i : -1)).filter((i) => i >= 0);

  if (!xs.length || !ys.length) return { x0: 0, y0: 0, x1: width, y1: height };

  const box = {
    x0: Math.min(...xs),
    y0: Math.min(...ys),
    x1: Math.max(...xs) + 1,
    y1: Math.max(...ys) + 1,
  };

  if (box.x1 - box.x0 < width * 0.4 || box.y1 - box.y0 < height * 0.4) {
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

  for (let y = pageBox.y0; y < pageBox.y1; y++) {
    for (let x = pageBox.x0; x < pageBox.x1; x++) {
      const i = (y * width + x) * 4;
      const r = pixels[i] ?? 255;
      const g = pixels[i + 1] ?? 255;
      const b = pixels[i + 2] ?? 255;
      const lum = r * 0.299 + g * 0.587 + b * 0.114;

      // Considera texto, linhas e logo; ignora o fundo branco da folha.
      if (lum < 220) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
        found = true;
      }
    }
  }

  if (!found) return pageBox;

  const padX = Math.max(2, Math.round((maxX - minX) * 0.01));
  const padY = Math.max(2, Math.round((maxY - minY) * 0.01));
  return {
    x0: Math.max(pageBox.x0, minX - padX),
    y0: Math.max(pageBox.y0, minY - padY),
    x1: Math.min(pageBox.x1, maxX + 1 + padX),
    y1: Math.min(pageBox.y1, maxY + 1 + padY),
  };
}

function boxFromRatio(roi: RatioRect, base: Box): Box {
  const width = Math.max(1, base.x1 - base.x0);
  const height = Math.max(1, base.y1 - base.y0);
  return {
    x0: Math.round(base.x0 + roi.x * width),
    y0: Math.round(base.y0 + roi.y * height),
    x1: Math.round(base.x0 + (roi.x + roi.width) * width),
    y1: Math.round(base.y0 + (roi.y + roi.height) * height),
  };
}

function cropBox(
  image: HTMLImageElement,
  box: Box,
  scaleTarget = 1300,
  enhance = true,
): { dataUrl: string; bbox: Box } {
  const imageWidth = image.naturalWidth || image.width;
  const imageHeight = image.naturalHeight || image.height;
  const bbox: Box = {
    x0: Math.max(0, Math.min(imageWidth - 1, box.x0)),
    y0: Math.max(0, Math.min(imageHeight - 1, box.y0)),
    x1: Math.max(1, Math.min(imageWidth, box.x1)),
    y1: Math.max(1, Math.min(imageHeight, box.y1)),
  };

  const sourceWidth = Math.max(1, bbox.x1 - bbox.x0);
  const sourceHeight = Math.max(1, bbox.y1 - bbox.y0);
  const scale = Math.max(3, Math.min(10, scaleTarget / sourceWidth));

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(sourceWidth * scale);
  canvas.height = Math.round(sourceHeight * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return { dataUrl: image.src, bbox };

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, bbox.x0, bbox.y0, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height);

  if (enhance) {
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < imageData.data.length; i += 4) {
      const gray = (imageData.data[i] ?? 0) * 0.299 + (imageData.data[i + 1] ?? 0) * 0.587 + (imageData.data[i + 2] ?? 0) * 0.114;
      const value = gray > 240 ? 255 : Math.max(0, Math.min(255, (gray - 128) * 1.45 + 128));
      imageData.data[i] = value;
      imageData.data[i + 1] = value;
      imageData.data[i + 2] = value;
    }
    ctx.putImageData(imageData, 0, 0);
  }

  return { dataUrl: canvas.toDataURL("image/png"), bbox };
}

function cropRatio(
  image: HTMLImageElement,
  roi: RatioRect,
  base: Box,
  scaleTarget = 1300,
  enhance = true,
) {
  return cropBox(image, boxFromRatio(roi, base), scaleTarget, enhance);
}

export async function preprocessCasaDoAcoDocument(
  source: string | File | Blob,
): Promise<{ dataUrl: string; width: number; height: number; rawUrl: string }> {
  const loaded = await loadImage(source);
  const page = findBrightPage(loaded.image);
  const content = findPrintedContent(loaded.image, page);
  const prepared = cropBox(loaded.image, content, 1500, true);
  return {
    dataUrl: prepared.dataUrl,
    width: content.x1 - content.x0,
    height: content.y1 - content.y0,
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
    ctx.lineWidth = 2;
    ctx.strokeStyle = item.color;
    ctx.fillStyle = `${item.color}20`;
    ctx.fillRect(item.bbox.x0, item.bbox.y0, item.bbox.x1 - item.bbox.x0, item.bbox.y1 - item.bbox.y0);
    ctx.strokeRect(item.bbox.x0, item.bbox.y0, item.bbox.x1 - item.bbox.x0, item.bbox.y1 - item.bbox.y0);
  }

  const result = canvas.toDataURL("image/png");
  if (loaded.revoke) URL.revokeObjectURL(loaded.url);
  return result;
}

async function read(worker: Worker, dataUrl: string, psm: PSM, whitelist = ""): Promise<string> {
  await worker.setParameters({
    tessedit_pageseg_mode: psm,
    tessedit_char_whitelist: whitelist,
  });
  const result = await worker.recognize(dataUrl);
  await worker.setParameters({ tessedit_char_whitelist: "" });
  return lines(result.data.text ?? "").join("\n");
}

export async function performCasaDoAcoOCR(
  source: string | File | Blob,
  onProgress?: (progress: number) => void,
): Promise<ParsedOCRResult> {
  let worker: Worker | null = null;
  let loaded: Awaited<ReturnType<typeof loadImage>> | null = null;

  try {
    onProgress?.(3);
    loaded = await loadImage(source);

    const pageBox = findBrightPage(loaded.image);
    const contentBox = findPrintedContent(loaded.image, pageBox);

    // Apenas as 4 áreas necessárias + uma leitura geral da área impressa.
    const fullContent = cropBox(loaded.image, contentBox, 1550, false);
    const clientBlock = cropRatio(loaded.image, ROI.clientBlock, contentBox, 1500, true);
    const clientNameCrop = cropRatio(loaded.image, ROI.clientName, contentBox, 1500, true);
    const phoneCrop = cropRatio(loaded.image, ROI.phone, contentBox, 1700, false);
    const dateCrop = cropRatio(loaded.image, ROI.date, contentBox, 1500, true);
    const vistaCrop = cropRatio(loaded.image, ROI.vista, contentBox, 1500, false);
    const footerAmountCrop = cropRatio(loaded.image, ROI.footerAmount, contentBox, 1500, false);

    let base = 5;
    let span = 15;
    worker = await createWorker(["por", "eng"], 1, {
      logger: (message) => {
        if (message.status === "recognizing text" && typeof message.progress === "number") {
          onProgress?.(Math.min(99, Math.round(base + message.progress * span)));
        }
      },
    });

    // Leitura geral: usada principalmente para encontrar VALOR A VISTA / VALOR TOTAL.
    base = 5;
    span = 20;
    const fullText = await read(worker, fullContent.dataUrl, PSM.SPARSE_TEXT);

    // Cliente.
    base = 25;
    span = 15;
    const clientText = await read(worker, clientBlock.dataUrl, PSM.SINGLE_BLOCK);
    let clientName = clientFrom(clientText) || clientFrom(fullText);
    if (!clientName) {
      const nameText = await read(worker, clientNameCrop.dataUrl, PSM.SINGLE_LINE);
      clientName = clientFrom(nameText);
    }

    // Telefone: região exclusiva, sem o contraste agressivo que estava confundindo 9 com 8.
    base = 40;
    span = 18;
    const phoneText = await read(
      worker,
      phoneCrop.dataUrl,
      PSM.SINGLE_BLOCK,
      "0123456789()+-.,: CelularTelefoneFoneWhatsApp",
    );
    let phone = phoneFrom(phoneText);
    if (!phone) phone = phoneFrom(clientText) || phoneFrom(fullText);

    // Data.
    base = 58;
    span = 14;
    const dateText = await read(worker, dateCrop.dataUrl, PSM.SINGLE_BLOCK);
    let budgetDate = dateFrom(dateText) || dateFrom(fullText);

    // Valor: PRIMEIRO procura no OCR geral, porque "VALOR A VISTA" é grande e muito mais confiável.
    base = 72;
    span = 12;
    let amount = amountFrom(fullText);
    let amountText = fullText;
    let amountBox = vistaCrop.bbox;

    if (!amount.formatted) {
      const vistaText = await read(worker, vistaCrop.dataUrl, PSM.SINGLE_BLOCK);
      amount = amountFrom(vistaText);
      amountText = vistaText;
      amountBox = vistaCrop.bbox;
    }

    if (!amount.formatted) {
      base = 84;
      span = 13;
      const footerText = await read(worker, footerAmountCrop.dataUrl, PSM.SINGLE_BLOCK);
      amount = amountFrom(footerText);
      amountText = footerText;
      amountBox = footerAmountCrop.bbox;
    }

    const rawText = [
      `[PÁGINA] ${pageBox.x0},${pageBox.y0} → ${pageBox.x1},${pageBox.y1}`,
      `[CONTEÚDO] ${contentBox.x0},${contentBox.y0} → ${contentBox.x1},${contentBox.y1}`,
      "[GERAL]",
      fullText,
      "[CLIENTE]",
      clientText,
      "[TELEFONE]",
      phoneText,
      "[DATA]",
      dateText,
      "[VALOR]",
      amountText,
    ].join("\n");

    const boxes: DetectedBoundingBox[] = [];
    if (clientName) boxes.push({ field: "client", label: "Cliente", color: "#2563eb", bbox: clientBlock.bbox, value: clientName });
    if (phone) boxes.push({ field: "phone", label: "Celular", color: "#0ea5e9", bbox: phoneCrop.bbox, value: phone });
    if (budgetDate) boxes.push({ field: "date", label: "Data", color: "#f97316", bbox: dateCrop.bbox, value: budgetDate });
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
        log("Cliente", "Cliente", clientText, clientName, "Cliente extraído.", "Cliente não encontrado."),
        log("Telefone", "Celular", phoneText, phone, "Telefone extraído.", "Telefone não encontrado."),
        log("Data", "Data", dateText, budgetDate, "Data extraída.", "Data não encontrada."),
        log("Valor", "Valor", amountText, amount.formatted ? `R$ ${amount.formatted}` : "", "Valor extraído.", "Valor não encontrado."),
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
