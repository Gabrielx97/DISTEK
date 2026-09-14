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

// Regiões do modelo padrão Casa do Aço.
// O nome tem margem extra à esquerda para nunca cortar a primeira letra.
const ROI = {
  client: { x: 0.035, y: 0.19, width: 0.65, height: 0.155 },
  clientNameValue: { x: 0.02, y: 0.218, width: 0.65, height: 0.036 },
  phoneValue: { x: 0.095, y: 0.272, width: 0.26, height: 0.047 },
  date: { x: 0.883, y: 0.283, width: 0.096, height: 0.036 },
  dateFallback: { x: 0.69, y: 0.215, width: 0.30, height: 0.13 },
  amountFooter: { x: 0.72, y: 0.88, width: 0.27, height: 0.115 },
  amountVista: { x: 0.045, y: 0.64, width: 0.91, height: 0.105 },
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

  if (validTokens.length > 0) s = validTokens.join(" ");

  const letters = (s.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g) || []).length;
  if (letters < 2) return "";
  if (/^(?:Para|CPF|CNPJ|Celular|Telefone|Fone|WhatsApp|Data|Proposta|Vendedor)\b/i.test(s)) return "";
  return s.trim();
}

// No orçamento Casa do Aço, o nome aparece imediatamente antes de CPF/CNPJ.
// Pegamos a sequência alfabética final, ignorando sujeira que o OCR possa ler antes.
function nameBeforeDocumentLabel(text: string): string {
  for (const row of lines(text)) {
    const docMatch = row.match(/\b(?:CPF|CNPJ)\b/i);
    if (!docMatch || docMatch.index === undefined) continue;

    const before = row.slice(0, docMatch.index).trim();
    const rawTokens = before.split(/\s+/).filter(Boolean);

    const trailing: string[] = [];
    for (let i = rawTokens.length - 1; i >= 0 && trailing.length < 8; i--) {
      const cleaned = rawTokens[i]!.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ&.'\-]/g, "");
      if (!cleaned || !/^[A-Za-zÀ-ÖØ-öø-ÿ&.'\-]+$/.test(cleaned)) {
        if (trailing.length) break;
        continue;
      }

      // Quando já temos palavras de nome, um token curto minúsculo costuma ser sujeira OCR.
      if (trailing.length > 0 && cleaned.length <= 2 && cleaned !== cleaned.toUpperCase()) break;
      trailing.unshift(cleaned);
    }

    // Prefere a sequência final em maiúsculas, típica deste documento.
    const upperTail: string[] = [];
    for (let i = trailing.length - 1; i >= 0; i--) {
      const token = trailing[i]!;
      const letters = (token.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g) || []).length;
      if (letters >= 2 && token === token.toUpperCase()) upperTail.unshift(token);
      else if (upperTail.length) break;
    }

    const candidate = cleanClientCandidate((upperTail.length ? upperTail : trailing).join(" "));
    if (candidate) return candidate;
  }
  return "";
}

function clientFrom(text: string): string {
  const anchored = nameBeforeDocumentLabel(text);
  if (anchored) return anchored;

  const all = lines(text);
  const bad = /^(?:para|cpf|cnpj|celular|telefone|fone|whatsapp|data|proposta|vendedor|n[uú]mero\s+da\s+proposta)\b/i;

  const plausible = (v: string) => {
    const s = cleanClientCandidate(v);
    if (!s || bad.test(s)) return "";
    const letters = (s.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g) || []).length;
    return letters >= 2 ? s : "";
  };

  for (let i = 0; i < all.length; i++) {
    const m = (all[i] ?? "").match(/^Para\b\s*[:=\-]?\s*(.*)$/i);
    if (!m) continue;

    const same = plausible(m[1] ?? "");
    if (same) return same;

    for (let j = i + 1; j < Math.min(all.length, i + 4); j++) {
      if (/^(?:CPF|CNPJ|Celular|Telefone|Fone|WhatsApp)\b/i.test(all[j] ?? "")) break;
      const next = plausible(all[j] ?? "");
      if (next) return next;
    }
  }

  for (const row of all) {
    const v = plausible(row);
    if (v) return v;
  }
  return "";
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

  for (const row of [...marked, ...all.filter((v) => !marked.includes(v))]) {
    const part = row.replace(/^.*?\b(?:Celular|Telefone|Fone|WhatsApp|Tel)\b\s*[:=\-]?\s*/i, "");
    const m = numericOCR(part).match(/(?:\+?55\D*)?\(?\d{2}\)?\D*\d{4,5}\D*\d{4}/);
    const formatted = m ? formatBrazilianPhone(m[0]) : formatBrazilianPhone(part);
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
  ) {
    return "";
  }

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

  const value = Number(`${s.slice(0, pos).replace(/[.,]/g, "")}.${s.slice(pos + 1)}`);
  return Number.isFinite(value) ? value : 0;
}

function amountFrom(text: string): { formatted: string; numeric: number; raw: string } {
  const all = lines(text);
  const priority = all.filter((v) =>
    /\b(?:Valor\s+(?:a|à)\s+Vista|Valor\s+Total|Total\s+da\s+Proposta|Pre[cç]o\s+total)\b/i.test(v),
  );

  for (const row of [...priority, ...all.filter((v) => !priority.includes(v))]) {
    const matches = numericOCR(row).match(/\b\d{1,3}(?:[.\s]\d{3})*[,.]\d{2}\b|\b\d+[,.]\d{2}\b/g) ?? [];
    const values = matches.map(moneyNumber).filter((v) => v > 0 && v < 100_000_000);
    if (!values.length) continue;

    const n = Math.max(...values);
    return {
      formatted: n.toLocaleString("pt-BR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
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
    ? {
        regionName,
        label,
        rawTextFound: raw || "(vazio)",
        extractedValue: value,
        status: "success",
        notes: ok,
      }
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
      log("Texto — data", "Data", text, budgetDate, "Data DD/MM/AAAA validada.", "Data não localizada."),
      log(
        "Texto — valor",
        "Valor",
        amount.raw || text,
        amount.formatted ? `R$ ${amount.formatted}` : "",
        "Valor identificado.",
        "Valor não localizado.",
      ),
    ],
    detectedBoxes: [],
  };
}

function px(roi: RatioRect, width: number, height: number): Box {
  return {
    x0: Math.max(0, Math.round(roi.x * width)),
    y0: Math.max(0, Math.round(roi.y * height)),
    x1: Math.min(width, Math.round((roi.x + roi.width) * width)),
    y1: Math.min(height, Math.round((roi.y + roi.height) * height)),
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

function crop(image: HTMLImageElement, roi: RatioRect): { dataUrl: string; bbox: Box } {
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  const bbox = px(roi, width, height);
  const sw = Math.max(1, bbox.x1 - bbox.x0);
  const sh = Math.max(1, bbox.y1 - bbox.y0);
  const scale = Math.max(2.5, Math.min(8, 1200 / sw));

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
    const g = img.data[i]! * 0.299 + img.data[i + 1]! * 0.587 + img.data[i + 2]! * 0.114;
    const v = g > 232 ? 255 : Math.max(0, Math.min(255, (g - 128) * 1.9 + 128));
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
  const prepared = crop(loaded.image, { x: 0, y: 0, width: 1, height: 1 });

  return {
    dataUrl: prepared.dataUrl,
    width: loaded.image.naturalWidth || loaded.image.width,
    height: loaded.image.naturalHeight || loaded.image.height,
    rawUrl: loaded.url,
  };
}

export async function drawDebugBoundingBoxes(
  source: string | File | Blob,
  boxes: DetectedBoundingBox[],
): Promise<string> {
  const loaded = await loadImage(source);
  const w = loaded.image.naturalWidth || loaded.image.width;
  const h = loaded.image.naturalHeight || loaded.image.height;

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return loaded.url;

  ctx.drawImage(loaded.image, 0, 0, w, h);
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
  await worker.setParameters({
    tessedit_pageseg_mode: psm,
    tessedit_char_whitelist: "",
  });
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
    onProgress?.(5);
    loaded = await loadImage(source);

    const clientCrop = crop(loaded.image, ROI.client);
    const clientNameCrop = crop(loaded.image, ROI.clientNameValue);
    const phoneCrop = crop(loaded.image, ROI.phoneValue);
    const dateCrop = crop(loaded.image, ROI.date);
    const dateFallbackCrop = crop(loaded.image, ROI.dateFallback);
    const footerCrop = crop(loaded.image, ROI.amountFooter);
    const vistaCrop = crop(loaded.image, ROI.amountVista);

    let base = 10;
    let span = 20;
    worker = await createWorker(["por", "eng"], 1, {
      logger: (m) => {
        if (m.status === "recognizing text" && typeof m.progress === "number") {
          onProgress?.(Math.min(99, Math.round(base + m.progress * span)));
        }
      },
    });

    // PRIORIDADE DO NOME: primeiro o bloco completo, que contém a âncora CPF/CNPJ.
    // A linha estreita nunca substitui um nome que já foi encontrado corretamente.
    base = 10;
    span = 16;
    const clientText = await read(worker, clientCrop.dataUrl, PSM.SINGLE_BLOCK);
    let clientName = clientFrom(clientText);
    let phone = phoneFrom(clientText);

    base = 26;
    span = 12;
    const clientNameText = await read(worker, clientNameCrop.dataUrl, PSM.SINGLE_LINE);
    const preciseClientName = clientFrom(clientNameText);
    if (!clientName && preciseClientName) {
      clientName = preciseClientName;
    }

    // Reforço: se o bloco completo contiver um nome antes de CPF/CNPJ, ele sempre vence.
    const anchoredClientName = nameBeforeDocumentLabel(clientText);
    if (anchoredClientName) {
      clientName = anchoredClientName;
    }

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
      span = 7;
      dateText += `\n${await read(worker, dateFallbackCrop.dataUrl, PSM.SPARSE_TEXT)}`;
      budgetDate = dateFrom(dateText);
      dateBox = dateFallbackCrop.bbox;
    }

    base = 65;
    span = 20;
    const footerText = await read(worker, footerCrop.dataUrl, PSM.SINGLE_BLOCK);
    let amount = amountFrom(footerText);
    let amountText = footerText;
    let amountBox = footerCrop.bbox;
    let vistaText = "";

    if (!amount.formatted) {
      base = 85;
      span = 13;
      vistaText = await read(worker, vistaCrop.dataUrl, PSM.SINGLE_LINE);
      amount = amountFrom(vistaText);
      amountText = vistaText;
      amountBox = vistaCrop.bbox;
    }

    const rawText = [
      "[CLIENTE — BLOCO COMPLETO]",
      clientText,
      "[CLIENTE — LINHA RESERVA]",
      clientNameText,
      "[CELULAR — LEITURA EXCLUSIVA]",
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
        amount = {
          formatted: fallback.budgetAmount,
          numeric: fallback.numericAmount,
          raw: rawText,
        };
      }
    }

    const boxes: DetectedBoundingBox[] = [];
    if (clientName) {
      // Mostra o bloco completo como região do cliente para deixar clara a margem de segurança.
      boxes.push({
        field: "client",
        label: "Cliente",
        color: "#2563eb",
        bbox: clientCrop.bbox,
        value: clientName,
      });
    }
    if (phone) {
      boxes.push({
        field: "phone",
        label: "Celular",
        color: "#0ea5e9",
        bbox: phoneCrop.bbox,
        value: phone,
      });
    }
    if (budgetDate) {
      boxes.push({
        field: "date",
        label: "Data",
        color: "#f97316",
        bbox: dateBox,
        value: budgetDate,
      });
    }
    if (amount.formatted) {
      boxes.push({
        field: "budget",
        label: "Valor",
        color: "#10b981",
        bbox: amountBox,
        value: `R$ ${amount.formatted}`,
      });
    }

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
        log(
          "Bloco completo do cliente",
          "Cliente",
          clientText,
          clientName,
          "Nome priorizado pelo bloco completo/âncora CPF-CNPJ, sem cortar a primeira letra.",
          "Cliente não identificado.",
        ),
        log(
          "Região exclusiva do celular",
          "Celular",
          phoneText || clientText,
          phone,
          "Telefone relido isoladamente com OCR numérico.",
          "Celular não identificado.",
        ),
        log(
          "Região fixa da data",
          "Data",
          dateText,
          budgetDate,
          "Data lida no quadro superior direito.",
          "Data não identificada.",
        ),
        log(
          "Região fixa do valor",
          "Valor",
          amountText,
          amount.formatted ? `R$ ${amount.formatted}` : "",
          "Valor lido no rodapé; linha Valor à Vista é reserva.",
          "Valor não identificado.",
        ),
      ],
      detectedBoxes: boxes,
    };

    if (boxes.length) {
      result.debugImageUrl = await drawDebugBoundingBoxes(loaded.url, boxes);
    }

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
        log("OCR", "Leitura", "", "", "", "Erro ao processar o print."),
      ],
      detectedBoxes: [],
    };
  } finally {
    if (worker) await worker.terminate();
    if (loaded?.revoke) URL.revokeObjectURL(loaded.url);
  }
}
