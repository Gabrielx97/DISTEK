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
type Worker = Awaited<ReturnType<typeof createWorker>>;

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
    /^(?:PARA|CPF|CNPJ|CELULAR|TELEFONE|FONE|WHATSAPP|DATA|PROPOSTA|VENDEDOR|ITENS?|NUMERO|NÚMERO|CASA|ACO|AÇO|COMERCIO|COMÉRCIO|RAMAL|ENTRADA)\b/i.test(
      candidate,
    )
  ) {
    return "";
  }

  return candidate;
}

function clientFromText(text: string): string {
  const rows = textLines(text);

  // Nome normalmente aparece antes de CPF/CNPJ.
  for (const row of rows) {
    const marker = row.search(/\b(?:CPF|CNPJ)\b/i);
    if (marker < 0) continue;
    let before = row.slice(0, marker);
    const paraIndex = before.search(/\bPara\b/i);
    if (paraIndex >= 0) before = before.slice(paraIndex + 4);
    const value = cleanClientCandidate(before);
    if (value) return value;
  }

  // Ou na linha imediatamente anterior a CPF/CNPJ.
  for (let index = 1; index < rows.length; index++) {
    if (!/^(?:CPF|CNPJ)\b/i.test(rows[index] ?? "")) continue;
    const value = cleanClientCandidate(rows[index - 1] ?? "");
    if (value) return value;
  }

  // O recorte contém somente o quadro Para, então a primeira linha curta
  // com aparência de nome é um fallback seguro.
  for (const row of rows) {
    const normalized = normalizeForMatch(row);
    if (
      normalized === "PARA" ||
      normalized.includes("CPF") ||
      normalized.includes("CNPJ") ||
      normalized.includes("CELULAR") ||
      normalized.includes("TELEFONE") ||
      normalized.includes("RAMAL") ||
      normalized.includes("ENTRADA")
    ) {
      continue;
    }

    const value = cleanClientCandidate(row);
    if (!value) continue;
    const words = value.split(/\s+/).filter(Boolean).length;
    const letters = value.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, "");
    if (letters.length >= 3 && words <= 6) return value;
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

  // Caso o OCR perca as barras: 14092026.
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

// Mantido para colagem de texto. A leitura de IMAGEM usa apenas as áreas fixas
// marcadas no layout Casa do Aço.
export function parseCasaDoAcoTemplate(text: string): ParsedOCRResult {
  const clientName = clientFromText(text);
  const phone = phoneFromText(text);
  const budgetDate = extractAndValidateDate(text);

  let amountValue = "";
  let numericAmount = 0;
  for (const row of textLines(text)) {
    if (!normalizeForMatch(row).includes("TOTAL DA PROPOSTA")) continue;
    const values = moneyValues(row);
    if (values.length) {
      numericAmount = values[values.length - 1] ?? 0;
      amountValue = numericAmount ? formatMoney(numericAmount) : "";
      break;
    }
  }

  return {
    clientName,
    phone,
    budgetAmount: amountValue,
    numericAmount,
    budgetDate,
    rawText: text,
    fieldsDetected: {
      clientName: !!clientName,
      phone: !!phone,
      budgetAmount: !!amountValue,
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

// A referência vertical é o primeiro conteúdo impresso (normalmente o topo do logo).
// Com isso os recortes continuam certos mesmo se o print tiver margem preta/branca.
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
  const left = Math.round(pageBox.x0 + (pageBox.x1 - pageBox.x0) * 0.03);
  const right = Math.round(pageBox.x0 + (pageBox.x1 - pageBox.x0) * 0.97);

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

// Coordenadas medidas diretamente na base marcada pelo usuário.
// Y é expresso como fração da LARGURA da página a partir do topo impresso.
function markedBox(
  pageBox: Box,
  printedTop: number,
  x0Ratio: number,
  x1Ratio: number,
  y0WidthRatio: number,
  y1WidthRatio: number,
): Box {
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
  targetWidth = 1800,
  contrast = 1.12,
): { dataUrl: string; scale: number } {
  const sourceWidth = Math.max(1, sourceBox.x1 - sourceBox.x0);
  const sourceHeight = Math.max(1, sourceBox.y1 - sourceBox.y0);
  const scale = Math.min(14, Math.max(3, targetWidth / sourceWidth));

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

async function recognizeRegion(
  worker: Worker,
  dataUrl: string,
  psm: PSM,
  whitelist = "",
): Promise<string> {
  await worker.setParameters({
    tessedit_pageseg_mode: psm,
    tessedit_char_whitelist: whitelist,
  });

  const result = await worker.recognize(dataUrl);
  await worker.setParameters({ tessedit_char_whitelist: "" });
  return result.data.text ?? "";
}

export async function preprocessCasaDoAcoDocument(
  source: string | File | Blob,
): Promise<{ dataUrl: string; width: number; height: number; rawUrl: string }> {
  const loaded = await loadImage(source);
  const pageBox = findBrightPage(loaded.image);
  const prepared = makeOcrImage(loaded.image, pageBox, 2400, 1.15);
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
    ctx.lineWidth = 3;
    ctx.strokeStyle = item.color;
    ctx.fillStyle = `${item.color}18`;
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

    // EXATAMENTE a base marcada:
    // 1) Quadro Para (cliente + telefone)
    // 2) Célula Data
    // 3) Célula Total da proposta
    const clientBox = markedBox(pageBox, printedTop, 0.04, 0.66, 0.18, 0.36);
    const dateBox = markedBox(pageBox, printedTop, 0.81, 0.96, 0.275, 0.365);
    const amountBox = markedBox(pageBox, printedTop, 0.83, 0.96, 0.63, 0.705);

    const clientPrepared = makeOcrImage(loaded.image, clientBox, 2100, 1.1);
    const datePrepared = makeOcrImage(loaded.image, dateBox, 1800, 1.05);
    const amountPrepared = makeOcrImage(loaded.image, amountBox, 1800, 1.05);

    worker = await createWorker(["por", "eng"], 1, {
      logger: (message) => {
        if (message.status === "recognizing text" && typeof message.progress === "number") {
          onProgress?.(Math.max(5, Math.min(96, Math.round(5 + message.progress * 82))));
        }
      },
    });

    // CLIENTE + TELEFONE: apenas quadro Para.
    onProgress?.(20);
    const clientText = await recognizeRegion(worker, clientPrepared.dataUrl, PSM.SINGLE_BLOCK);
    const clientName = clientFromText(clientText);
    const phone = phoneFromText(clientText);

    // DATA: apenas a célula marcada. PSM.SINGLE_BLOCK funciona melhor quando
    // as bordas da tabela aparecem no recorte.
    onProgress?.(50);
    let dateText = await recognizeRegion(
      worker,
      datePrepared.dataUrl,
      PSM.SINGLE_BLOCK,
      "0123456789/.-| ",
    );
    let budgetDate = extractAndValidateDate(dateText);

    // Segunda tentativa na MESMA célula, sem whitelist, caso a borda atrapalhe.
    if (!budgetDate) {
      const retry = await recognizeRegion(worker, datePrepared.dataUrl, PSM.SINGLE_LINE);
      dateText = `${dateText}\n${retry}`.trim();
      budgetDate = extractAndValidateDate(dateText);
    }

    // VALOR: somente a célula Total da proposta marcada.
    onProgress?.(72);
    let amountText = await recognizeRegion(
      worker,
      amountPrepared.dataUrl,
      PSM.SINGLE_BLOCK,
      "0123456789.,| ",
    );
    let amountValues = moneyValues(amountText);

    if (!amountValues.length) {
      const retry = await recognizeRegion(worker, amountPrepared.dataUrl, PSM.SINGLE_LINE);
      amountText = `${amountText}\n${retry}`.trim();
      amountValues = moneyValues(amountText);
    }

    const numericAmount = amountValues.length ? amountValues[amountValues.length - 1] ?? 0 : 0;
    const budgetAmount = numericAmount > 0 ? formatMoney(numericAmount) : "";

    const rawText = [
      `[QUADRO PARA]\n${clientText}`,
      `[CÉLULA DATA]\n${dateText}`,
      `[CÉLULA TOTAL DA PROPOSTA]\n${amountText}`,
    ].join("\n\n");

    const boxes: DetectedBoundingBox[] = [];
    if (clientName) {
      boxes.push({ field: "client", label: "Cliente — quadro Para", color: "#2563eb", bbox: clientBox, value: clientName });
    }
    if (phone) {
      boxes.push({ field: "phone", label: "Telefone — quadro Para", color: "#0ea5e9", bbox: clientBox, value: phone });
    }
    if (budgetDate) {
      boxes.push({ field: "date", label: "Data", color: "#f97316", bbox: dateBox, value: budgetDate });
    }
    if (budgetAmount) {
      boxes.push({
        field: "budget",
        label: "Total da proposta",
        color: "#10b981",
        bbox: amountBox,
        value: `R$ ${budgetAmount}`,
      });
    }

    const result: ParsedOCRResult = {
      clientName,
      phone,
      budgetAmount,
      numericAmount,
      budgetDate,
      rawText,
      fieldsDetected: {
        clientName: !!clientName,
        phone: !!phone,
        budgetAmount: !!budgetAmount,
        budgetDate: !!budgetDate,
      },
      regionLogs: [
        makeLog(
          "Quadro Para",
          "Cliente",
          clientText,
          clientName,
          "Cliente lido somente dentro do quadro Para marcado.",
          "Cliente não identificado dentro do quadro Para.",
        ),
        makeLog(
          "Quadro Para",
          "Telefone",
          clientText,
          phone,
          "Telefone lido somente dentro do quadro Para marcado.",
          "Telefone não identificado dentro do quadro Para.",
        ),
        makeLog(
          "Célula Data",
          "Data",
          dateText,
          budgetDate,
          "Data lida somente da célula Data marcada.",
          "Data não identificada dentro da célula Data.",
        ),
        makeLog(
          "Célula Total da proposta",
          "Valor",
          amountText,
          budgetAmount ? `R$ ${budgetAmount}` : "",
          "Valor lido somente da célula Total da proposta marcada.",
          "Valor não identificado dentro da célula Total da proposta.",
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
