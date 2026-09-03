import { createWorker } from "tesseract.js";
import type { FollowUpReason } from "./follow-up-types";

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
}

/**
 * Normalizes Brazilian phone numbers
 */
export function formatBrazilianPhone(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, "");

  // If starts with 55 and length >= 12, strip country code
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

/**
 * Preprocesses an image via HTML5 Canvas (contrast, grayscale, thresholding)
 * to vastly improve Tesseract OCR accuracy on screenshots.
 */
export async function preprocessImageForOCR(imageSource: string | File | Blob): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";

    const loadHandler = () => {
      try {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(typeof imageSource === "string" ? imageSource : URL.createObjectURL(imageSource));
          return;
        }

        // Upscale small screenshots for sharper OCR
        const scale = img.width < 1000 ? 2 : 1;
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;

        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imgData.data;

        // Apply contrast & grayscale filter
        const contrast = 1.25; // +25% contrast
        const factor = (259 * (contrast + 255)) / (255 * (259 - contrast));

        for (let i = 0; i < data.length; i += 4) {
          // Grayscale luminance
          const gray = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;

          // Contrast adjustment
          const adjusted = factor * (gray - 128) + 128;
          const finalVal = Math.min(255, Math.max(0, adjusted));

          data[i] = finalVal;
          data[i + 1] = finalVal;
          data[i + 2] = finalVal;
        }

        ctx.putImageData(imgData, 0, 0);
        resolve(canvas.toDataURL("image/png"));
      } catch {
        resolve(typeof imageSource === "string" ? imageSource : URL.createObjectURL(imageSource));
      }
    };

    if (typeof imageSource === "string") {
      img.src = imageSource;
      if (img.complete) {
        loadHandler();
      } else {
        img.onload = loadHandler;
        img.onerror = () => resolve(imageSource);
      }
    } else {
      const url = URL.createObjectURL(imageSource);
      img.src = url;
      img.onload = () => {
        loadHandler();
      };
      img.onerror = () => resolve(url);
    }
  });
}

/**
 * Extracts ONLY real structured fields from OCR text.
 * NEVER creates fake or simulated data.
 */
export function parseTextFromBudget(text: string): ParsedOCRResult {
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
    };
  }

  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  let clientName = "";
  let phone = "";
  let budgetAmount = "";
  let numericAmount = 0;
  let budgetDate = "";
  let inferredReason: FollowUpReason | undefined;

  // -------------------------------------------------------------
  // 1. Phone Extraction (Strict regex for Brazilian formats)
  // -------------------------------------------------------------
  const phoneRegexes = [
    /(?:\+?55\s?)?(?:\(?([1-9]{2})\)?\s?)?(?:9\s?)?([1-9]\d{3})[\s.-]?(\d{4})\b/g,
    /(?:\(?([1-9]{2})\)?\s?)?\b(9\d{4})[\s.-]?(\d{4})\b/g,
    /\b(\d{2})[\s.-]?(\d{4,5})[\s.-]?(\d{4})\b/g,
  ];

  for (const regex of phoneRegexes) {
    const matches = [...text.matchAll(regex)];
    for (const match of matches) {
      const digits = match[0].replace(/\D/g, "");
      // Valid phone length: 8, 9, 10, 11, or 12/13 with country code
      if (digits.length >= 8 && digits.length <= 13 && !digits.startsWith("0000")) {
        phone = formatBrazilianPhone(match[0]);
        break;
      }
    }
    if (phone) break;
  }

  // -------------------------------------------------------------
  // 2. Budget Amount Extraction (Strict extraction of R$ / Total)
  // -------------------------------------------------------------
  const currencyRegexes = [
    /(?:TOTAL|VALOR(?:\s+TOTAL)?|ORÇAMENTO|PROPOSTA|SUBTOTAL|VALOR\s+FINAL|VALOR|R\$)[\s:=R$]*([\d]{1,3}(?:\.[\d]{3})*,\d{2})/i,
    /(?:TOTAL|VALOR(?:\s+TOTAL)?|ORÇAMENTO|PROPOSTA|SUBTOTAL|VALOR\s+FINAL|VALOR)[\s:=R$]*([\d]+,\d{2})/i,
    /R\$\s*([\d]{1,3}(?:\.[\d]{3})*,\d{2})/i,
    /R\$\s*([\d]+,\d{2})/i,
    /R\$\s*([\d]{1,3}(?:\.[\d]{3})+)/i,
    /\b([\d]{1,3}(?:\.[\d]{3})+,\d{2})\b/g,
    /\b([\d]+,\d{2})\b/g,
  ];

  let foundAmounts: number[] = [];

  for (const regex of currencyRegexes) {
    if (regex.global) {
      const matches = [...text.matchAll(regex)];
      for (const m of matches) {
        if (m[1]) {
          const cleanNum = parseFloat(m[1].replace(/\./g, "").replace(",", "."));
          if (!isNaN(cleanNum) && cleanNum > 0 && cleanNum < 10000000) {
            foundAmounts.push(cleanNum);
          }
        }
      }
    } else {
      const match = text.match(regex);
      if (match && match[1]) {
        const cleanNum = parseFloat(match[1].replace(/\./g, "").replace(",", "."));
        if (!isNaN(cleanNum) && cleanNum > 0 && cleanNum < 10000000) {
          foundAmounts.push(cleanNum);
        }
      }
    }
    if (foundAmounts.length > 0) break;
  }

  if (foundAmounts.length > 0) {
    numericAmount = Math.max(...foundAmounts);
    budgetAmount = numericAmount.toLocaleString("pt-BR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  // -------------------------------------------------------------
  // 3. Date Extraction (Strict format DD/MM/YYYY, DD-MM-YYYY)
  // -------------------------------------------------------------
  const dateRegex = /\b([0-3]?[0-9])[\/\.-]([0-1]?[0-9])[\/\.-](20\d{2}|\d{2})\b/;
  const dateMatch = text.match(dateRegex);

  if (dateMatch) {
    const day = dateMatch[1].padStart(2, "0");
    const month = dateMatch[2].padStart(2, "0");
    let year = dateMatch[3];
    if (year.length === 2) year = "20" + year;
    budgetDate = `${day}/${month}/${year}`;
  }

  // -------------------------------------------------------------
  // 4. Client Name Extraction (Strict pattern for names/headers)
  // -------------------------------------------------------------
  const nameExplicitRegex = /(?:CLIENTE|NOME|PARA|DESTINAT[AÁ]RIO|CONTATO|RAZÃO\s+SOCIAL|SR[A]?\.?)[\s:=]+([A-Za-zÀ-ÖØ-öø-ÿ0-9\s&.-]{3,40})/i;
  const nameMatch = text.match(nameExplicitRegex);

  if (nameMatch && nameMatch[1]) {
    const cleaned = nameMatch[1].trim().replace(/[\n\r]/g, " ");
    if (cleaned.length >= 3 && !/^\d+$/.test(cleaned)) {
      clientName = cleaned;
    }
  } else {
    // Check WhatsApp contact header or first title line
    for (const line of lines.slice(0, 8)) {
      const trimmed = line.trim();
      // Skip status lines, timestamps, currency or system words
      if (
        trimmed.length >= 3 &&
        trimmed.length <= 40 &&
        !/\b(?:ONLINE|DIGITANDO|VISTO|HOJE|ONTEM|MENSAGEM|ORÇAMENTO|PROPOSTA|TOTAL|R\$|VALOR|PÁGINA|DATA|HORA|CNPJ|CPF|TELEFONE|EMAIL)\b/i.test(trimmed) &&
        !/^\d+[:\/\.-]\d+/.test(trimmed) &&
        !/^[\d\s.,\-+()]+$/.test(trimmed)
      ) {
        clientName = trimmed;
        break;
      }
    }
  }

  // -------------------------------------------------------------
  // 5. Inferred Reason
  // -------------------------------------------------------------
  const lower = text.toLowerCase();
  if (lower.includes("desconto") || lower.includes("descontinho") || lower.includes("negociar")) {
    inferredReason = "Pediu desconto";
  } else if (lower.includes("esposa") || lower.includes("marido") || lower.includes("socio") || lower.includes("sócio")) {
    inferredReason = "Vai falar com a esposa";
  } else if (lower.includes("dinheiro") || lower.includes("caro") || lower.includes("grana") || lower.includes("sem limite") || lower.includes("sem verba")) {
    inferredReason = "Sem dinheiro";
  } else if (lower.includes("não atendeu") || lower.includes("sem resposta") || lower.includes("chamou")) {
    inferredReason = "Não atendeu";
  } else if (lower.includes("pensar") || lower.includes("avaliar") || lower.includes("analisar")) {
    inferredReason = "Vai pensar";
  }

  return {
    clientName: clientName.trim(),
    phone: phone.trim(),
    budgetAmount: budgetAmount.trim(),
    numericAmount,
    budgetDate: budgetDate.trim(),
    inferredReason,
    rawText: text,
    fieldsDetected: {
      clientName: Boolean(clientName.trim()),
      phone: Boolean(phone.trim()),
      budgetAmount: Boolean(budgetAmount.trim()),
      budgetDate: Boolean(budgetDate.trim()),
    },
  };
}

/**
 * Runs OCR directly on an image Data URL / Blob / File using Tesseract.js.
 * Strictly extracts real data and never invents mock values.
 */
export async function performImageOCR(
  imageSource: string | File | Blob,
  onProgress?: (progress: number) => void
): Promise<ParsedOCRResult> {
  try {
    // 1. Preprocess image on canvas to enhance contrast and lines
    const preprocessedDataUrl = await preprocessImageForOCR(imageSource);

    // 2. Initialize Tesseract worker with Portuguese & English dictionaries
    const worker = await createWorker(["por", "eng"], 1, {
      logger: (m) => {
        if (m.status === "recognizing text" && onProgress && typeof m.progress === "number") {
          onProgress(Math.round(m.progress * 100));
        }
      },
    });

    const ret = await worker.recognize(preprocessedDataUrl);
    await worker.terminate();

    const rawText = ret.data.text || "";
    return parseTextFromBudget(rawText);
  } catch (error) {
    console.error("Erro na execução do OCR Tesseract:", error);

    // Return empty fields strictly, no fake simulation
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
    };
  }
}
