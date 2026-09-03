import { createWorker } from "tesseract.js";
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

// ---------------------------------------------------------------------------
// Internal types
// ---------------------------------------------------------------------------

interface LineWithBbox {
  text: string;
  bbox: { x0: number; y0: number; x1: number; y1: number };
}

interface WordWithBbox {
  text: string;
  bbox: { x0: number; y0: number; x1: number; y1: number };
  /** Index of the parent line in the linesWithBbox array (approximated by Y overlap) */
  lineIdx: number;
}

// ---------------------------------------------------------------------------
// Anchor-based spatial search result
// ---------------------------------------------------------------------------

interface AnchorSearchResult {
  /** The word that matched the anchor regex */
  anchorWord: WordWithBbox;
  /** Words found immediately to the right on the same line */
  valueWords: WordWithBbox[];
  /** Concatenated raw text of valueWords (or line below if same-line is empty) */
  rawText: string;
  anchorBbox: { x0: number; y0: number; x1: number; y1: number };
  valueBbox: { x0: number; y0: number; x1: number; y1: number } | null;
}

// ---------------------------------------------------------------------------
// Utility: build WordWithBbox[] from Tesseract word data and assign lineIdx
// ---------------------------------------------------------------------------

function buildWordsWithLineIdx(
  rawWords: Array<{ text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }>,
  lines: LineWithBbox[]
): WordWithBbox[] {
  return rawWords
    .filter((w) => w.text && w.text.trim().length > 0)
    .map((w) => {
      // Find which line this word belongs to by Y-center overlap
      const wCenterY = (w.bbox.y0 + w.bbox.y1) / 2;
      let lineIdx = -1;
      let bestOverlap = -1;

      for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        // Check if word's Y-center falls within line's Y range (with 10px tolerance)
        if (wCenterY >= l.bbox.y0 - 10 && wCenterY <= l.bbox.y1 + 10) {
          const overlap = Math.min(w.bbox.y1, l.bbox.y1) - Math.max(w.bbox.y0, l.bbox.y0);
          if (overlap > bestOverlap) {
            bestOverlap = overlap;
            lineIdx = i;
          }
        }
      }

      return { text: w.text.trim(), bbox: w.bbox, lineIdx };
    });
}

// ---------------------------------------------------------------------------
// Core: find value words immediately to the right of an anchor word
// ---------------------------------------------------------------------------

/**
 * Locates the first word matching `anchorRegex` in the full word list and
 * returns all words on the **same line** that appear to the right of it
 * (x0 > anchor.x1). If no value words are found on the same line, falls back
 * to words on the **next line** (closest Y below) within a 60px gap.
 *
 * @param words        Full list of words with bbox and lineIdx
 * @param anchorRegex  Regex to identify the label word (e.g. /^Celular$/i)
 * @param skipWords    Optional words to skip when collecting value tokens
 *                     (e.g. skip ":" or the anchor itself)
 * @returns AnchorSearchResult or null if anchor not found
 */
function findValueNextToAnchor(
  words: WordWithBbox[],
  anchorRegex: RegExp,
  skipWords: RegExp[] = []
): AnchorSearchResult | null {
  // 1. Find anchor word
  const anchorIdx = words.findIndex((w) => anchorRegex.test(w.text));
  if (anchorIdx === -1) return null;

  const anchorWord = words[anchorIdx];
  const anchorBbox = anchorWord.bbox;
  const anchorLineIdx = anchorWord.lineIdx;

  // 2. Collect words to the RIGHT on the same line (by lineIdx or Y proximity)
  const sameLineYCenter = (anchorBbox.y0 + anchorBbox.y1) / 2;
  const lineHeightApprox = Math.max(12, anchorBbox.y1 - anchorBbox.y0);

  const sameLine = words.filter((w, i) => {
    if (i <= anchorIdx) return false; // only words after anchor in document order
    // Same line: either same lineIdx, or Y-center within 0.7 line-height of anchor
    const wCenterY = (w.bbox.y0 + w.bbox.y1) / 2;
    const sameLineByIdx = anchorLineIdx !== -1 && w.lineIdx === anchorLineIdx;
    const sameLineByY = Math.abs(wCenterY - sameLineYCenter) < lineHeightApprox * 0.7;
    return (sameLineByIdx || sameLineByY) && w.bbox.x0 > anchorBbox.x0;
  });

  // Filter out skip tokens (e.g. ":", separator chars)
  const valueWords = sameLine.filter((w) => {
    const trimmed = w.text.trim();
    if (!trimmed || /^[:=\-|]+$/.test(trimmed)) return false;
    return !skipWords.some((r) => r.test(trimmed));
  });

  // 3. If same-line has value words, return them
  if (valueWords.length > 0) {
    const rawText = valueWords.map((w) => w.text).join(" ");
    const allX0 = valueWords.map((w) => w.bbox.x0);
    const allX1 = valueWords.map((w) => w.bbox.x1);
    const allY0 = valueWords.map((w) => w.bbox.y0);
    const allY1 = valueWords.map((w) => w.bbox.y1);
    const valueBbox = {
      x0: Math.min(...allX0),
      y0: Math.min(...allY0),
      x1: Math.max(...allX1),
      y1: Math.max(...allY1),
    };
    return { anchorWord, valueWords, rawText, anchorBbox, valueBbox };
  }

  // 4. Fallback: check words on the NEXT line below (within 60px gap)
  const belowWords = words.filter((w, i) => {
    if (i <= anchorIdx) return false;
    const wCenterY = (w.bbox.y0 + w.bbox.y1) / 2;
    const gap = wCenterY - sameLineYCenter;
    // Must be below anchor and within 60px gap
    return gap > lineHeightApprox * 0.3 && gap < lineHeightApprox * 3.5;
  });

  // Find the closest line below
  if (belowWords.length > 0) {
    const closestY = Math.min(...belowWords.map((w) => (w.bbox.y0 + w.bbox.y1) / 2));
    const nextLineWords = belowWords.filter((w) => {
      const wCenterY = (w.bbox.y0 + w.bbox.y1) / 2;
      return Math.abs(wCenterY - closestY) < lineHeightApprox * 0.6;
    });

    const validNextLine = nextLineWords.filter((w) => {
      const trimmed = w.text.trim();
      if (!trimmed || /^[:=\-|]+$/.test(trimmed)) return false;
      return !skipWords.some((r) => r.test(trimmed));
    });

    if (validNextLine.length > 0) {
      const rawText = validNextLine.map((w) => w.text).join(" ");
      const allX0 = validNextLine.map((w) => w.bbox.x0);
      const allX1 = validNextLine.map((w) => w.bbox.x1);
      const allY0 = validNextLine.map((w) => w.bbox.y0);
      const allY1 = validNextLine.map((w) => w.bbox.y1);
      const valueBbox = {
        x0: Math.min(...allX0),
        y0: Math.min(...allY0),
        x1: Math.max(...allX1),
        y1: Math.max(...allY1),
      };
      return { anchorWord, valueWords: validNextLine, rawText, anchorBbox, valueBbox };
    }
  }

  // Anchor found but no value words located
  return {
    anchorWord,
    valueWords: [],
    rawText: "",
    anchorBbox,
    valueBbox: null,
  };
}

// ---------------------------------------------------------------------------
// Phone number utilities
// ---------------------------------------------------------------------------

/**
 * Normalizes Brazilian phone numbers into (XX) 9XXXX-XXXX or (XX) XXXXX-XXXX
 */
export function formatBrazilianPhone(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, "");

  let clean = digits;
  if (clean.startsWith("55") && clean.length >= 12) {
    clean = clean.slice(2);
  }

  if (clean.length === 11) {
    return `(${clean.slice(0, 2)}) ${clean.slice(2, 7)}-${clean.slice(7)}`;
  } else if (clean.length === 10) {
    return `(${clean.slice(0, 2)}) ${clean.slice(2, 6)}-${clean.slice(6)}`;
  } else if (clean.length === 9) {
    return `(11) ${clean.slice(0, 5)}-${clean.slice(5)}`;
  } else if (clean.length === 8) {
    return `(11) ${clean.slice(0, 4)}-${clean.slice(4)}`;
  }

  return rawPhone.trim();
}

// ---------------------------------------------------------------------------
// Date utilities
// ---------------------------------------------------------------------------

/**
 * Validates date strictly into DD/MM/AAAA format.
 * Rejects invalid dates, proposal numbers, hours or malformed text.
 */
export function extractAndValidateDate(rawCandidate: string): string {
  if (!rawCandidate) return "";

  // 1. Clean common OCR distortions on delimiters (e.g. '.', '-', '|', 'l', 'I', spaces, ':', ';')
  const normalized = rawCandidate
    .replace(/[|Il!]/g, "/")
    .replace(/[\.\-\:;,]/g, "/")
    .replace(/\s+/g, "/")
    .replace(/\/+/g, "/");

  // 2. Match standard DD/MM/YYYY or DD/MM/YY
  const match = normalized.match(/\b([0-3]?\d)\/([0-1]?\d)\/(20\d{2}|\d{2})\b/);
  if (!match) return "";

  const day = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  let year = parseInt(match[3], 10);
  if (year < 100) year += 2000;

  // Strict Calendar Validation
  if (month < 1 || month > 12) return "";
  if (day < 1 || day > 31) return "";
  if (year < 2020 || year > 2035) return "";

  const daysInMonth = new Date(year, month, 0).getDate();
  if (day > daysInMonth) return "";

  return `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
}

// ---------------------------------------------------------------------------
// Debug overlay
// ---------------------------------------------------------------------------

/**
 * Draws colored bounding box rectangles and labels over the original image for visual debugging.
 */
export async function drawDebugBoundingBoxes(
  imageSource: string | File | Blob,
  boxes: DetectedBoundingBox[]
): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";

    const draw = () => {
      try {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(typeof imageSource === "string" ? imageSource : URL.createObjectURL(imageSource));
          return;
        }

        canvas.width = img.width;
        canvas.height = img.height;

        // Draw base image
        ctx.drawImage(img, 0, 0);

        // Draw each detected region with distinct color and badge tag
        for (const b of boxes) {
          const { x0, y0, x1, y1 } = b.bbox;
          const width = Math.max(30, x1 - x0);
          const height = Math.max(18, y1 - y0);

          if (b.field === "anchor") {
            // Anchor words: dashed border, lighter fill
            ctx.setLineDash([5, 3]);
            ctx.fillStyle = b.color + "1A"; // ~10% opacity
            ctx.fillRect(x0, y0, width, height);
            ctx.lineWidth = 2;
            ctx.strokeStyle = b.color;
            ctx.strokeRect(x0, y0, width, height);
            ctx.setLineDash([]);

            // Small label tag
            ctx.font = "bold 11px sans-serif";
            const tagText = `▶ ${b.label}`;
            const textMetrics = ctx.measureText(tagText);
            const tagWidth = textMetrics.width + 10;
            const tagHeight = 18;
            const tagY = Math.max(0, y0 - tagHeight);

            ctx.fillStyle = b.color + "CC";
            ctx.fillRect(x0, tagY, tagWidth, tagHeight);
            ctx.fillStyle = "#ffffff";
            ctx.fillText(tagText, x0 + 5, tagY + 13);
          } else {
            // Value regions: solid fill with badge
            ctx.fillStyle = b.color + "26"; // ~15% opacity
            ctx.fillRect(x0, y0, width, height);
            ctx.lineWidth = 3;
            ctx.strokeStyle = b.color;
            ctx.strokeRect(x0, y0, width, height);

            ctx.font = "bold 13px sans-serif";
            const tagText = `${b.label}: ${b.value || "detectado"}`;
            const textMetrics = ctx.measureText(tagText);
            const tagWidth = textMetrics.width + 14;
            const tagHeight = 22;
            const tagY = Math.max(0, y0 - tagHeight);

            ctx.fillStyle = b.color;
            ctx.fillRect(x0, tagY, tagWidth, tagHeight);
            ctx.fillStyle = "#ffffff";
            ctx.fillText(tagText, x0 + 7, tagY + 16);
          }
        }

        resolve(canvas.toDataURL("image/png"));
      } catch {
        resolve(typeof imageSource === "string" ? imageSource : URL.createObjectURL(imageSource));
      }
    };

    if (typeof imageSource === "string") {
      img.src = imageSource;
      if (img.complete) draw();
      else {
        img.onload = draw;
        img.onerror = () => resolve(imageSource);
      }
    } else {
      const url = URL.createObjectURL(imageSource);
      img.src = url;
      img.onload = draw;
      img.onerror = () => resolve(url);
    }
  });
}

// ---------------------------------------------------------------------------
// Image preprocessing
// ---------------------------------------------------------------------------

/**
 * Prepares image for Casa do Aço template OCR
 * using high-contrast adaptive scaling on HTML5 Canvas.
 */
export async function preprocessCasaDoAcoDocument(
  imageSource: string | File | Blob
): Promise<{ dataUrl: string; width: number; height: number; rawUrl: string }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";

    const process = () => {
      try {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        const rawUrl = typeof imageSource === "string" ? imageSource : URL.createObjectURL(imageSource);

        if (!ctx) {
          resolve({
            dataUrl: rawUrl,
            width: img.width,
            height: img.height,
            rawUrl,
          });
          return;
        }

        const scale = img.width < 1200 ? 2 : 1.2;
        canvas.width = Math.floor(img.width * scale);
        canvas.height = Math.floor(img.height * scale);

        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imgData.data;

        // Contrast enhancement
        const contrast = 1.3;
        const factor = (259 * (contrast + 255)) / (255 * (259 - contrast));

        for (let i = 0; i < data.length; i += 4) {
          const gray = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
          const adjusted = factor * (gray - 128) + 128;
          const finalVal = Math.min(255, Math.max(0, adjusted));

          data[i] = finalVal;
          data[i + 1] = finalVal;
          data[i + 2] = finalVal;
        }

        ctx.putImageData(imgData, 0, 0);
        resolve({
          dataUrl: canvas.toDataURL("image/png"),
          width: canvas.width,
          height: canvas.height,
          rawUrl,
        });
      } catch {
        const rawUrl = typeof imageSource === "string" ? imageSource : URL.createObjectURL(imageSource);
        resolve({
          dataUrl: rawUrl,
          width: img.width || 1000,
          height: img.height || 1000,
          rawUrl,
        });
      }
    };

    if (typeof imageSource === "string") {
      img.src = imageSource;
      if (img.complete) process();
      else {
        img.onload = process;
        img.onerror = () =>
          resolve({
            dataUrl: imageSource,
            width: 1000,
            height: 1000,
            rawUrl: imageSource,
          });
      }
    } else {
      const url = URL.createObjectURL(imageSource);
      img.src = url;
      img.onload = process;
      img.onerror = () =>
        resolve({
          dataUrl: url,
          width: 1000,
          height: 1000,
          rawUrl: url,
        });
    }
  });
}

// ---------------------------------------------------------------------------
// Main template parser
// ---------------------------------------------------------------------------

/**
 * Casa do Aço Anchor-Based Template Parser (v2 — Spatial Word Search):
 *
 * - CELULAR: Localiza a palavra "Celular" (e variações OCR) no array de palavras
 *   com bbox. Captura as palavras à direita na mesma linha (ou linha abaixo se
 *   a label estiver sozinha). Valida como número telefônico.
 *
 * - DATA: Localiza a palavra "Data" (e variações OCR) no array de palavras com
 *   bbox. Captura as palavras à direita na mesma linha (ou linha abaixo). Valida
 *   formato DD/MM/AAAA.
 *
 * - CLIENTE e VALOR: mantidos com a lógica de âncora por linha (já funcionam).
 *
 * - Logs `[OCR-DEBUG]` detalhados com texto bruto de cada região.
 * - Retângulos de debug separados: âncora (dashed) e valor (solid).
 */
export function parseCasaDoAcoTemplate(
  text: string,
  linesWithBbox?: LineWithBbox[],
  wordsWithBbox?: WordWithBbox[]
): ParsedOCRResult {
  if (!text || text.trim().length === 0) {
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
        { regionName: "Localização Espacial 'Data'", label: "Data:", rawTextFound: "(nenhum texto lido)", extractedValue: "", status: "empty", failureReason: "Nenhum texto detectado na imagem." },
        { regionName: "Localização Espacial 'Celular'", label: "Celular:", rawTextFound: "(nenhum texto lido)", extractedValue: "", status: "empty", failureReason: "Nenhum texto detectado na imagem." },
        { regionName: "Âncora 'Para' -> Nome do Cliente", label: "Para:", rawTextFound: "(nenhum texto lido)", extractedValue: "", status: "empty", failureReason: "Nenhum texto detectado na imagem." },
        { regionName: "Bloco Financeiro (Valor)", label: "Valor à Vista / Total", rawTextFound: "(nenhum texto lido)", extractedValue: "", status: "empty", failureReason: "Nenhum texto detectado na imagem." },
      ],
      detectedBoxes: [],
    };
  }

  const linesList: LineWithBbox[] =
    linesWithBbox && linesWithBbox.length > 0
      ? linesWithBbox
      : text.split("\n").map((t) => ({ text: t.trim(), bbox: { x0: 0, y0: 0, x1: 0, y1: 0 } })).filter((l) => l.text.length > 0);

  // Use provided wordsWithBbox OR fall back to an empty array (triggers line-based fallback below)
  const words: WordWithBbox[] = wordsWithBbox ?? [];
  const hasWords = words.length > 0;

  let clientName = "";
  let phone = "";
  let budgetAmount = "";
  let numericAmount = 0;
  let budgetDate = "";

  const detectedBoxes: DetectedBoundingBox[] = [];

  let rawDateFound = "";
  let rawDateFailureReason = "";

  let rawPhoneFound = "";
  let rawPhoneFailureReason = "";

  let rawClientFound = "";
  let rawAmountFound = "";

  const phonePatternRegex = /(?:\+?55\s?)?(?:\(?([1-9]{2})\)?\s?)?(?:9\s?)?([1-9]\d{3})[\s.-]?(\d{4})\b/;

  // =========================================================================
  // 1. CLIENTE — Âncora 'Para' por linha (INALTERADO, já funciona)
  // =========================================================================
  let idxPara = -1;
  for (let i = 0; i < linesList.length; i++) {
    if (/^(?:Para|PARA)[\s:=]*/i.test(linesList[i].text)) {
      idxPara = i;
      break;
    }
  }

  if (idxPara !== -1) {
    const paraLine = linesList[idxPara];
    const paraMatch = paraLine.text.match(/^(?:Para|PARA)[\s:=]*(.*)$/i);
    let candidateName = paraMatch && paraMatch[1] ? paraMatch[1].trim() : "";
    let clientBbox = paraLine.bbox;

    if (!candidateName && idxPara + 1 < linesList.length) {
      candidateName = linesList[idxPara + 1].text.trim();
      clientBbox = linesList[idxPara + 1].bbox;
      rawClientFound = `Para: (linha abaixo: "${candidateName}")`;
    } else {
      rawClientFound = paraLine.text;
    }

    if (candidateName) {
      candidateName = candidateName
        .replace(/(?:CNPJ|CPF|Inscri[cç][aã]o|Endere[cç]o|Tel|Celular|Cidade|E-mail|Ref|Bairro|CEP|IE|UF)[\s:=].*$/i, "")
        .trim()
        .replace(/[;:,.\-+]+$/, "")
        .trim();

      if (candidateName.length >= 2 && !/^\d+$/.test(candidateName)) {
        clientName = candidateName;
        detectedBoxes.push({
          field: "client",
          label: "Cliente",
          color: "#3b82f6",
          bbox: clientBbox,
          value: clientName,
        });
      }
    }
  }

  if (!clientName) {
    const paraBlockRegex = /(?:Para|PARA)[\s:=]*\n*([A-Za-zÀ-ÖØ-öø-ÿ0-9\s&.-]{2,45})(?=\n|CNPJ|CPF|Endere[cç]o|Tel|Celular|Cidade|E-mail|IE|$)/i;
    const blockMatch = text.match(paraBlockRegex);
    if (blockMatch && blockMatch[1]) {
      let candidate = blockMatch[1].trim().replace(/[;:,.\-+]+$/, "");
      if (candidate.length >= 2 && !/^\d+$/.test(candidate)) {
        clientName = candidate;
        rawClientFound = blockMatch[0];
      }
    }
  }

  // =========================================================================
  // 2. CELULAR — Localização Espacial de Palavra (v2)
  // =========================================================================

  // OCR variations for "Celular" label word
  const celularAnchorRegex = /^(?:Celular|Celuiar|Cellular|CeIuIar|CeIuiar|Celulari|Celulart|Cetular|Celuiarr|WhatsApp|Whatsapp|Fone|Telefone|Tel)$/i;
  // Also accept "Celular:" as a single token from OCR
  const celularAnchorRegexWithColon = /^(?:Celular|Celuiar|Cellular|CeIuIar|CeIuiar|Celulari|Celulart|Cetular|Celuiarr|WhatsApp|Whatsapp|Fone|Telefone|Tel)[:\s]*/i;

  console.log("[OCR-DEBUG] === EXTRAÇÃO CELULAR ===");

  if (hasWords) {
    // --- Strategy 1: Spatial word search ---
    const celularResult = findValueNextToAnchor(words, celularAnchorRegex);

    if (celularResult) {
      const { anchorBbox, valueBbox, rawText, anchorWord } = celularResult;

      console.log(`[OCR-DEBUG] Âncora "Celular" encontrada: "${anchorWord.text}" @ bbox`, anchorBbox);
      console.log(`[OCR-DEBUG] Texto bruto ao lado: "${rawText}"`);
      console.log(`[OCR-DEBUG] Palavras capturadas: [${celularResult.valueWords.map((w) => `"${w.text}"`).join(", ")}]`);

      // Register anchor debug box
      detectedBoxes.push({
        field: "anchor",
        label: "Âncora Celular",
        color: "#8b5cf6",
        bbox: anchorBbox,
        value: anchorWord.text,
      });

      if (rawText) {
        rawPhoneFound = `Palavra âncora "${anchorWord.text}" @ (${anchorBbox.x0},${anchorBbox.y0}) → texto ao lado: "${rawText}"`;

        const match = rawText.match(phonePatternRegex);
        if (match) {
          phone = formatBrazilianPhone(match[0]);
          console.log(`[OCR-DEBUG] Celular validado (regex): "${phone}"`);
        } else {
          const digits = rawText.replace(/\D/g, "");
          if (digits.length >= 8) {
            phone = formatBrazilianPhone(rawText);
            console.log(`[OCR-DEBUG] Celular validado (dígitos >= 8): "${phone}"`);
          } else {
            console.log(`[OCR-DEBUG] Celular: texto "${rawText}" não passou validação (dígitos=${digits.length})`);
          }
        }

        if (phone && valueBbox) {
          detectedBoxes.push({
            field: "phone",
            label: "Celular",
            color: "#8b5cf6",
            bbox: valueBbox,
            value: phone,
          });
        }
      } else {
        console.log(`[OCR-DEBUG] Âncora "Celular" localizada mas sem texto ao lado/abaixo.`);
        rawPhoneFailureReason = `Âncora "${anchorWord.text}" encontrada em (${anchorBbox.x0},${anchorBbox.y0}), mas nenhuma palavra de valor foi capturada à direita nem abaixo.`;
      }
    } else {
      console.log("[OCR-DEBUG] Nenhuma âncora 'Celular' (e variações) encontrada no array de palavras.");
    }
  }

  // --- Strategy 2 (line-based fallback) --- used when wordsWithBbox unavailable OR spatial failed
  if (!phone) {
    console.log("[OCR-DEBUG] Celular: iniciando fallback por linha...");
    const celularLineRegex = /(?:Celular|Celuiar|Cellular|CeIuIar|CeIuiar|Celulari|Celulart|Cetular|Celuiarr|Cel\b|WhatsApp|Whatsapp|Fone|Telefone|Tel)[\s:=]*(.*)/i;

    // A: below 'Para' block
    if (idxPara !== -1) {
      for (let j = idxPara + 1; j <= Math.min(linesList.length - 1, idxPara + 8); j++) {
        const lineObj = linesList[j];
        const textLine = lineObj.text;

        if (celularLineRegex.test(textLine) || phonePatternRegex.test(textLine)) {
          rawPhoneFound = `[Fallback linha] Abaixo de 'Para' (L${j}): "${textLine}"`;
          console.log(`[OCR-DEBUG] Celular fallback linha ${j}: "${textLine}"`);

          const afterMatch = textLine.match(celularLineRegex);
          let candidateStr = afterMatch && afterMatch[1] ? afterMatch[1].trim() : textLine;

          if (!candidateStr && j + 1 < linesList.length) {
            candidateStr = linesList[j + 1].text.trim();
            rawPhoneFound += ` → "${candidateStr}"`;
          }

          const match = candidateStr.match(phonePatternRegex) || textLine.match(phonePatternRegex);
          if (match) {
            phone = formatBrazilianPhone(match[0]);
            detectedBoxes.push({ field: "phone", label: "Celular", color: "#8b5cf6", bbox: lineObj.bbox, value: phone });
            break;
          } else {
            const digits = candidateStr.replace(/\D/g, "");
            if (digits.length >= 8) {
              phone = formatBrazilianPhone(candidateStr);
              detectedBoxes.push({ field: "phone", label: "Celular", color: "#8b5cf6", bbox: lineObj.bbox, value: phone });
              break;
            }
          }
        }
      }
    }

    // B: global line scan
    if (!phone) {
      for (let i = 0; i < linesList.length; i++) {
        const lineObj = linesList[i];
        if (celularLineRegex.test(lineObj.text)) {
          rawPhoneFound = `[Fallback global linha ${i}]: "${lineObj.text}"`;
          console.log(`[OCR-DEBUG] Celular fallback global linha ${i}: "${lineObj.text}"`);
          const afterMatch = lineObj.text.match(celularLineRegex);
          let target = afterMatch && afterMatch[1] ? afterMatch[1].trim() : lineObj.text;

          if (!target && i + 1 < linesList.length) {
            target = linesList[i + 1].text.trim();
          }

          const match = target.match(phonePatternRegex);
          if (match) {
            phone = formatBrazilianPhone(match[0]);
            detectedBoxes.push({ field: "phone", label: "Celular", color: "#8b5cf6", bbox: lineObj.bbox, value: phone });
            break;
          } else {
            const digits = target.replace(/\D/g, "");
            if (digits.length >= 8) {
              phone = formatBrazilianPhone(target);
              detectedBoxes.push({ field: "phone", label: "Celular", color: "#8b5cf6", bbox: lineObj.bbox, value: phone });
              break;
            }
          }
        }
      }
    }
  }

  if (!phone) {
    if (!rawPhoneFailureReason) {
      if (idxPara === -1 && !hasWords) {
        rawPhoneFailureReason = "Âncora 'Para' não detectada e sem dados de palavras para busca espacial.";
      } else if (rawPhoneFound) {
        rawPhoneFailureReason = `Texto encontrado ("${rawPhoneFound}"), mas não continha formato de telefone válido com DDD.`;
      } else {
        rawPhoneFailureReason = "Nenhuma palavra âncora 'Celular' (e variações) localizada na imagem.";
      }
    }
    console.log("[OCR-DEBUG] Celular: NÃO EXTRAÍDO. Motivo:", rawPhoneFailureReason);
  }

  // =========================================================================
  // 3. DATA — Localização Espacial de Palavra (v2)
  // =========================================================================

  // OCR variations for "Data" label word
  const dataAnchorRegex = /^(?:Data|DATA|Dt|Emiss[aã]o|Emissao)$/i;

  console.log("[OCR-DEBUG] === EXTRAÇÃO DATA ===");

  if (hasWords) {
    // --- Strategy 1: Spatial word search ---
    // We look for all occurrences of "Data" and try each one
    const allDataWords = words.filter((w) => dataAnchorRegex.test(w.text));
    console.log(`[OCR-DEBUG] Palavras âncora 'Data' encontradas: ${allDataWords.length}`, allDataWords.map((w) => `"${w.text}" @ (${w.bbox.x0},${w.bbox.y0})`));

    for (const dataAnchorWord of allDataWords) {
      // Build a single-anchor search from this specific word
      const anchorIdx = words.indexOf(dataAnchorWord);
      const anchorBbox = dataAnchorWord.bbox;
      const anchorLineIdx = dataAnchorWord.lineIdx;
      const sameLineYCenter = (anchorBbox.y0 + anchorBbox.y1) / 2;
      const lineHeightApprox = Math.max(12, anchorBbox.y1 - anchorBbox.y0);

      console.log(`[OCR-DEBUG] Testando âncora "Data" @ bbox`, anchorBbox);

      // Register anchor debug box
      detectedBoxes.push({
        field: "anchor",
        label: "Âncora Data",
        color: "#f59e0b",
        bbox: anchorBbox,
        value: dataAnchorWord.text,
      });

      // Collect words to the right on the same line
      const sameLine = words.filter((w, i) => {
        if (i <= anchorIdx) return false;
        const wCenterY = (w.bbox.y0 + w.bbox.y1) / 2;
        const sameLineByIdx = anchorLineIdx !== -1 && w.lineIdx === anchorLineIdx;
        const sameLineByY = Math.abs(wCenterY - sameLineYCenter) < lineHeightApprox * 0.7;
        return (sameLineByIdx || sameLineByY) && w.bbox.x0 > anchorBbox.x0;
      }).filter((w) => !/^[:=\-|]+$/.test(w.text.trim()));

      let candidateRaw = sameLine.map((w) => w.text).join(" ");
      let candidateBbox: { x0: number; y0: number; x1: number; y1: number } | null = null;

      if (sameLine.length > 0) {
        candidateBbox = {
          x0: Math.min(...sameLine.map((w) => w.bbox.x0)),
          y0: Math.min(...sameLine.map((w) => w.bbox.y0)),
          x1: Math.max(...sameLine.map((w) => w.bbox.x1)),
          y1: Math.max(...sameLine.map((w) => w.bbox.y1)),
        };
      }

      console.log(`[OCR-DEBUG] Palavras à direita na mesma linha: [${sameLine.map((w) => `"${w.text}"`).join(", ")}]`);
      console.log(`[OCR-DEBUG] Texto bruto candidato (mesma linha): "${candidateRaw}"`);

      // If empty same-line, try line below
      if (!candidateRaw) {
        const belowWords = words.filter((w, i) => {
          if (i <= anchorIdx) return false;
          const wCenterY = (w.bbox.y0 + w.bbox.y1) / 2;
          const gap = wCenterY - sameLineYCenter;
          return gap > lineHeightApprox * 0.3 && gap < lineHeightApprox * 3.5;
        });

        if (belowWords.length > 0) {
          const closestY = Math.min(...belowWords.map((w) => (w.bbox.y0 + w.bbox.y1) / 2));
          const nextLineWords = belowWords.filter((w) => {
            const wCenterY = (w.bbox.y0 + w.bbox.y1) / 2;
            return Math.abs(wCenterY - closestY) < lineHeightApprox * 0.6;
          }).filter((w) => !/^[:=\-|]+$/.test(w.text.trim()));

          candidateRaw = nextLineWords.map((w) => w.text).join(" ");
          if (nextLineWords.length > 0) {
            candidateBbox = {
              x0: Math.min(...nextLineWords.map((w) => w.bbox.x0)),
              y0: Math.min(...nextLineWords.map((w) => w.bbox.y0)),
              x1: Math.max(...nextLineWords.map((w) => w.bbox.x1)),
              y1: Math.max(...nextLineWords.map((w) => w.bbox.y1)),
            };
          }
          console.log(`[OCR-DEBUG] Fallback linha abaixo: [${nextLineWords.map((w) => `"${w.text}"`).join(", ")}] → "${candidateRaw}"`);
        }
      }

      if (candidateRaw) {
        rawDateFound = `Âncora "Data" @ (${anchorBbox.x0},${anchorBbox.y0}) → texto bruto: "${candidateRaw}"`;

        // Strip labels that could bleed in (e.g. "Proposta Hora Validade")
        const cleanCandidate = candidateRaw
          .replace(/(?:Proposta|N[ºo°.]|Hora|Validade|Vendedor|N[úu]mero|Emiss[aã]o)[\s:=].*$/i, "")
          .trim();

        const validated = extractAndValidateDate(cleanCandidate) || extractAndValidateDate(candidateRaw);
        console.log(`[OCR-DEBUG] Data candidato limpo: "${cleanCandidate}" → validado: "${validated}"`);

        if (validated) {
          budgetDate = validated;
          if (candidateBbox) {
            detectedBoxes.push({
              field: "date",
              label: "Data",
              color: "#f59e0b",
              bbox: candidateBbox,
              value: budgetDate,
            });
          }
          console.log(`[OCR-DEBUG] Data extraída com sucesso: "${budgetDate}"`);
          break; // Found — stop iterating anchor occurrences
        }
      } else {
        console.log(`[OCR-DEBUG] Âncora "Data" @ (${anchorBbox.x0},${anchorBbox.y0}) sem texto ao lado.`);
      }
    }

    if (!budgetDate && allDataWords.length === 0) {
      console.log("[OCR-DEBUG] Nenhuma palavra 'Data' encontrada no array de palavras.");
    }
  }

  // --- Strategy 2 (line-based fallback) ---
  if (!budgetDate) {
    console.log("[OCR-DEBUG] Data: iniciando fallback por linha...");

    // A: below 'Número da Proposta'
    const propostaAnchorRegex = /(?:N[úu]mero\s+da\s+Proposta|Numero\s+da\s+Proposta|N[ºo°.]\s+da\s+Proposta|Proposta\s+N[ºo°.]|Proposta|N[úu]m[.]?\s+Proposta|N[ºo]\s+Proposta)/i;
    let idxProposta = -1;
    for (let i = 0; i < linesList.length; i++) {
      if (propostaAnchorRegex.test(linesList[i].text)) {
        idxProposta = i;
        break;
      }
    }

    if (idxProposta !== -1) {
      for (let k = idxProposta; k <= Math.min(linesList.length - 1, idxProposta + 4); k++) {
        const lineObj = linesList[k];
        const textLine = lineObj.text;

        if (/(?:Data|DATA|Dt|Emiss[aã]o)/i.test(textLine)) {
          rawDateFound = `[Fallback linha] Abaixo de Proposta (L${k}): "${textLine}"`;
          console.log(`[OCR-DEBUG] Data fallback linha ${k}: "${textLine}"`);
          const dataMatch = textLine.match(/(?:Data|DATA|Dt|Emiss[aã]o)[\s:=]*(.*)/i);
          const candidate = dataMatch && dataMatch[1] ? dataMatch[1].trim() : textLine;

          const cleanCandidate = candidate
            .replace(/(?:Proposta|N[ºo°.]|Hora|Validade|Vendedor|N[úu]mero|Emiss[aã]o)[\s:=].*$/i, "")
            .trim();

          const validated = extractAndValidateDate(cleanCandidate) || extractAndValidateDate(textLine);
          if (validated) {
            budgetDate = validated;
            detectedBoxes.push({ field: "date", label: "Data", color: "#f59e0b", bbox: lineObj.bbox, value: budgetDate });
            break;
          }
        } else {
          const validated = extractAndValidateDate(textLine);
          if (validated) {
            rawDateFound = `[Fallback linha direta] Linha ${k}: "${textLine}"`;
            budgetDate = validated;
            detectedBoxes.push({ field: "date", label: "Data", color: "#f59e0b", bbox: lineObj.bbox, value: budgetDate });
            break;
          }
        }
      }
    }

    // B: global first 14 lines with 'Data:' label
    if (!budgetDate) {
      for (let i = 0; i < Math.min(linesList.length, 14); i++) {
        const lineObj = linesList[i];
        if (/(?:Data|DATA)[\s:=]*/i.test(lineObj.text)) {
          rawDateFound = `[Fallback global linha ${i}]: "${lineObj.text}"`;
          console.log(`[OCR-DEBUG] Data fallback global linha ${i}: "${lineObj.text}"`);
          const dataMatch = lineObj.text.match(/(?:Data|DATA|Dt|Emiss[aã]o)[\s:=]+([^\n,;]+)/i);
          const candidate = dataMatch && dataMatch[1] ? dataMatch[1].trim() : lineObj.text;

          const cleanCandidate = candidate
            .replace(/(?:Proposta|N[ºo°.]|Hora|Validade|Vendedor|N[úu]mero)[\s:=].*$/i, "")
            .trim();

          const validated = extractAndValidateDate(cleanCandidate) || extractAndValidateDate(lineObj.text);
          if (validated) {
            budgetDate = validated;
            detectedBoxes.push({ field: "date", label: "Data", color: "#f59e0b", bbox: lineObj.bbox, value: budgetDate });
            break;
          }
        }
      }
    }
  }

  if (!budgetDate) {
    if (!rawDateFailureReason) {
      rawDateFailureReason = rawDateFound
        ? `Texto encontrado ("${rawDateFound}"), mas não continha data válida em formato DD/MM/AAAA.`
        : "Nenhuma palavra âncora 'Data' (e variações) ou rótulo localizado na imagem.";
    }
    console.log("[OCR-DEBUG] Data: NÃO EXTRAÍDA. Motivo:", rawDateFailureReason);
  }

  // =========================================================================
  // 4. VALOR DO ORÇAMENTO (INALTERADO)
  // =========================================================================
  let foundAmountStr = "";
  let amountBbox = { x0: 0, y0: 0, x1: 0, y1: 0 };

  const valorAVistaRegexes = [
    /(?:Valor\s+[aà]\s+Vista(?:\s+R\$)?|VALOR\s+[AÀ]\s+VISTA(?:\s+R\$)?|Vl\.?\s+[aà]\s+Vista|Valor\s+[aà]\s+vista)[\s:=R$]*([\d]{1,3}(?:\.[\d]{3})*,\d{2})/i,
    /(?:Valor\s+[aà]\s+Vista(?:\s+R\$)?|VALOR\s+[AÀ]\s+VISTA(?:\s+R\$)?|Vl\.?\s+[aà]\s+Vista|Valor\s+[aà]\s+vista)[\s:=R$]*([\d]+,\d{2})/i,
    /(?:Valor\s+[aà]\s+Vista(?:\s+R\$)?|VALOR\s+[AÀ]\s+VISTA(?:\s+R\$)?|Vl\.?\s+[aà]\s+Vista|Valor\s+[aà]\s+vista)[\s:=R$]*([\d]{1,3}(?:\.[\d]{3})+)/i,
    /(?:[ÀA]\s+Vista|a\s+vista)[\s:=R$]*([\d]{1,3}(?:\.[\d]{3})*,\d{2})/i,
  ];

  for (const lineObj of linesList) {
    for (const regex of valorAVistaRegexes) {
      const match = lineObj.text.match(regex);
      if (match && match[1]) {
        foundAmountStr = match[1];
        rawAmountFound = lineObj.text;
        amountBbox = lineObj.bbox;
        break;
      }
    }
    if (foundAmountStr) break;
  }

  if (!foundAmountStr) {
    const valorTotalRegexes = [
      /(?:Valor\s+Total\s+da\s+Proposta|VALOR\s+TOTAL\s+DA\s+PROPOSTA|Total\s+da\s+Proposta|TOTAL\s+DA\s+PROPOSTA)[\s:=R$]*([\d]{1,3}(?:\.[\d]{3})*,\d{2})/i,
      /(?:Valor\s+Total\s+da\s+Proposta|VALOR\s+TOTAL\s+DA\s+PROPOSTA|Total\s+da\s+Proposta|TOTAL\s+DA\s+PROPOSTA)[\s:=R$]*([\d]+,\d{2})/i,
      /(?:Valor\s+Total|VALOR\s+TOTAL|Total\s+Geral|TOTAL\s+GERAL|Valor\s+Geral)[\s:=R$]*([\d]{1,3}(?:\.[\d]{3})*,\d{2})/i,
      /(?:Valor\s+Total|VALOR\s+TOTAL|Total\s+Geral|TOTAL\s+GERAL|Valor\s+Geral)[\s:=R$]*([\d]+,\d{2})/i,
    ];

    for (const lineObj of linesList) {
      for (const regex of valorTotalRegexes) {
        const match = lineObj.text.match(regex);
        if (match && match[1]) {
          foundAmountStr = match[1];
          rawAmountFound = lineObj.text;
          amountBbox = lineObj.bbox;
          break;
        }
      }
      if (foundAmountStr) break;
    }
  }

  if (foundAmountStr) {
    const cleanNum = parseFloat(foundAmountStr.replace(/\./g, "").replace(",", "."));
    if (!isNaN(cleanNum) && cleanNum > 0 && cleanNum < 100000000) {
      numericAmount = cleanNum;
      budgetAmount = numericAmount.toLocaleString("pt-BR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });

      detectedBoxes.push({
        field: "budget",
        label: "Valor",
        color: "#10b981",
        bbox: amountBbox,
        value: `R$ ${budgetAmount}`,
      });
    }
  }

  // =========================================================================
  // Region Logs
  // =========================================================================
  const regionLogs: RegionLogItem[] = [
    {
      regionName: "Localização Espacial por Palavra 'Data'",
      label: "Data:",
      rawTextFound: rawDateFound || "(palavra âncora 'Data' não localizada no OCR)",
      extractedValue: budgetDate || "(não identificada)",
      status: budgetDate ? "success" : "empty",
      failureReason: rawDateFailureReason,
      notes: budgetDate ? "Data válida DD/MM/AAAA extraída por posição espacial" : "Preencha manualmente",
    },
    {
      regionName: "Localização Espacial por Palavra 'Celular'",
      label: "Celular:",
      rawTextFound: rawPhoneFound || "(palavra âncora 'Celular' não localizada no OCR)",
      extractedValue: phone || "(não identificado)",
      status: phone ? "success" : "empty",
      failureReason: rawPhoneFailureReason,
      notes: phone ? "Número extraído e formatado com sucesso" : "Preencha manualmente",
    },
    {
      regionName: "Âncora 'Para' -> Nome do Cliente (Inalterado)",
      label: "Para:",
      rawTextFound: rawClientFound || "(nenhum rótulo 'Para' localizado)",
      extractedValue: clientName || "(não identificado)",
      status: clientName ? "success" : "empty",
      failureReason: clientName ? undefined : "Rótulo 'Para' ou nome do cliente não encontrado.",
      notes: clientName ? "Nome isolado após 'Para'" : "Preencha manualmente",
    },
    {
      regionName: "Bloco Financeiro (Valor Inalterado)",
      label: "Valor à Vista / Total",
      rawTextFound: rawAmountFound || "(nenhum valor à vista ou total localizado)",
      extractedValue: budgetAmount ? `R$ ${budgetAmount}` : "(não identificado)",
      status: budgetAmount ? "success" : "empty",
      failureReason: budgetAmount ? undefined : "Rótulo 'Valor à Vista' ou 'Valor Total' não localizado.",
      notes: budgetAmount ? "Prioridade Valor à Vista / Total" : "Preencha manualmente",
    },
  ];

  // =========================================================================
  // Summary logs
  // =========================================================================
  console.log("=== [EXTRAÇÃO OCR CASA DO AÇO — RESULTADO FINAL] ===");
  console.log("1. Cliente (âncora 'Para'):", clientName || "VAZIO", "| Log:", rawClientFound);
  console.log("2. Celular (localização espacial):", phone || "VAZIO", "| Log:", rawPhoneFound, "| Falha:", rawPhoneFailureReason || "Nenhuma");
  console.log("3. Data (localização espacial):", budgetDate || "VAZIO", "| Log:", rawDateFound, "| Falha:", rawDateFailureReason || "Nenhuma");
  console.log("4. Valor (financeiro):", budgetAmount || "VAZIO", "| Log:", rawAmountFound);
  console.log(`5. Retângulos de debug: ${detectedBoxes.length} caixas (${detectedBoxes.filter((b) => b.field === "anchor").length} âncoras + ${detectedBoxes.filter((b) => b.field !== "anchor").length} valores)`);

  return {
    clientName: clientName.trim(),
    phone: phone.trim(),
    budgetAmount: budgetAmount.trim(),
    numericAmount,
    budgetDate: budgetDate.trim(),
    rawText: text,
    fieldsDetected: {
      clientName: Boolean(clientName.trim()),
      phone: Boolean(phone.trim()),
      budgetAmount: Boolean(budgetAmount.trim()),
      budgetDate: Boolean(budgetDate.trim()),
    },
    regionLogs,
    detectedBoxes,
  };
}

// ---------------------------------------------------------------------------
// Main OCR runner
// ---------------------------------------------------------------------------

/**
 * Runs single-pass Casa do Aço Anchor OCR + generates visual debug overlays.
 * Now passes word-level bbox data to the parser for spatial anchor search.
 */
export async function performCasaDoAcoOCR(
  imageSource: string | File | Blob,
  onProgress?: (progress: number) => void
): Promise<ParsedOCRResult> {
  try {
    const { dataUrl, rawUrl } = await preprocessCasaDoAcoDocument(imageSource);

    const worker = await createWorker(["por", "eng"], 1, {
      logger: (m) => {
        if (m.status === "recognizing text" && onProgress && typeof m.progress === "number") {
          onProgress(Math.round(m.progress * 100));
        }
      },
    });

    const ret = await worker.recognize(dataUrl);
    await worker.terminate();

    const rawText = ret.data.text || "";

    const linesWithBbox: LineWithBbox[] = (ret.data.lines || []).map((l) => ({
      text: l.text,
      bbox: l.bbox,
    }));

    // Build word-level bbox list with line assignment
    const rawWords = (ret.data.words || []).map((w) => ({
      text: w.text,
      bbox: w.bbox,
    }));

    const wordsWithBbox = buildWordsWithLineIdx(rawWords, linesWithBbox);

    console.log(`[OCR-DEBUG] Tesseract retornou: ${linesWithBbox.length} linhas, ${wordsWithBbox.length} palavras`);
    console.log("[OCR-DEBUG] Primeiras 30 palavras:", wordsWithBbox.slice(0, 30).map((w) => `"${w.text}"@(${w.bbox.x0},${w.bbox.y0})`));

    const result = parseCasaDoAcoTemplate(rawText, linesWithBbox, wordsWithBbox);

    // Generate debug image with color-coded bounding boxes
    if (result.detectedBoxes.length > 0) {
      try {
        result.debugImageUrl = await drawDebugBoundingBoxes(rawUrl, result.detectedBoxes);
      } catch (drawErr) {
        console.warn("Erro ao gerar imagem de debug:", drawErr);
      }
    }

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
        { regionName: "Localização Espacial 'Data'", label: "Data:", rawTextFound: "Erro no processamento da imagem", extractedValue: "", status: "empty", failureReason: "Erro durante execução do worker OCR." },
        { regionName: "Localização Espacial 'Celular'", label: "Celular:", rawTextFound: "Erro no processamento da imagem", extractedValue: "", status: "empty", failureReason: "Erro durante execução do worker OCR." },
        { regionName: "Âncora 'Para' -> Nome do Cliente", label: "Para:", rawTextFound: "Erro no processamento da imagem", extractedValue: "", status: "empty", failureReason: "Erro durante execução do worker OCR." },
        { regionName: "Bloco Financeiro (Valor)", label: "Valor à Vista / Total", rawTextFound: "Erro no processamento da imagem", extractedValue: "", status: "empty", failureReason: "Erro durante execução do worker OCR." },
      ],
      detectedBoxes: [],
    };
  }
}
