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
 * Validates and normalizes date into strict DD/MM/AAAA format.
 * Rejects invalid dates, timestamps, proposal numbers or malformed text.
 */
export function extractAndValidateDate(rawCandidate: string): string {
  if (!rawCandidate) return "";

  // 1. Clean common OCR distortions on delimiters (e.g. '.', '-', '|', 'l', 'I', spaces, ':')
  const normalized = rawCandidate
    .replace(/[|Il!]/g, "/")
    .replace(/[\.\-]/g, "/")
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

/**
 * Prepares image for Casa do Aço template OCR
 * using high-contrast adaptive scaling on HTML5 Canvas.
 */
export async function preprocessCasaDoAcoDocument(
  imageSource: string | File | Blob
): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";

    const process = () => {
      try {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve({
            dataUrl: typeof imageSource === "string" ? imageSource : URL.createObjectURL(imageSource),
            width: img.width,
            height: img.height,
          });
          return;
        }

        // Scale up document if needed for sharp text definition
        const scale = img.width < 1200 ? 2 : 1.2;
        canvas.width = Math.floor(img.width * scale);
        canvas.height = Math.floor(img.height * scale);

        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imgData.data;

        // Binarization & contrast enhancement for document forms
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
        });
      } catch {
        resolve({
          dataUrl: typeof imageSource === "string" ? imageSource : URL.createObjectURL(imageSource),
          width: img.width || 1000,
          height: img.height || 1000,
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
        });
    }
  });
}

/**
 * Casa do Aço Single-Template Parser:
 * 1. Cliente: texto abaixo de "Para" (somente o nome)
 * 2. Telefone: linha que começa com "Celular" (somente o número)
 * 3. Data: bloco superior direito ao lado do rótulo "Data" (formato DD/MM/AAAA)
 * 4. Valor do orçamento: priorize depois de 'Valor à Vista R$', senão use 'Valor Total da Proposta'
 * Ignora CNPJ, códigos, descrições, quantidades e outros textos.
 * Não inventa dados.
 */
export function parseCasaDoAcoTemplate(
  text: string,
  linesWithBbox?: Array<{ text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }>,
  docWidth: number = 1000,
  docHeight: number = 1000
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
    };
  }

  const rawLines = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  let clientName = "";
  let phone = "";
  let budgetAmount = "";
  let numericAmount = 0;
  let budgetDate = "";

  // -------------------------------------------------------------------------
  // 1. DATA: Bloco Superior Direito ao lado do rótulo "Data" (DD/MM/AAAA)
  // -------------------------------------------------------------------------
  // Strategy A: If linesWithBbox is available, inspect the top-right ROI lines (x > 35%, y < 35%)
  if (linesWithBbox && linesWithBbox.length > 0) {
    const topRightLines = linesWithBbox.filter((l) => {
      const isTop = l.bbox.y0 <= docHeight * 0.35;
      const isRight = l.bbox.x0 >= docWidth * 0.35;
      return isTop && isRight;
    });

    for (const l of topRightLines) {
      // Look for line with "Data" label
      const dataLabelMatch = l.text.match(/(?:Data|DATA|Dt|Emiss[aã]o)[\s:=]*(.*)/i);
      if (dataLabelMatch) {
        // Candidate is the text beside "Data"
        const candidate = dataLabelMatch[1].trim();
        const validated = extractAndValidateDate(candidate);
        if (validated) {
          budgetDate = validated;
          break;
        }
      } else {
        // Check if line is purely a date in the top-right quadrant
        const validated = extractAndValidateDate(l.text);
        if (validated) {
          budgetDate = validated;
          break;
        }
      }
    }
  }

  // Strategy B: Text-based regex matching for "Data:" in header
  if (!budgetDate) {
    // Look for lines containing "Data" in the first 10 lines
    for (let i = 0; i < Math.min(rawLines.length, 12); i++) {
      const line = rawLines[i];
      const dataMatch = line.match(/(?:Data|DATA|Data\s+Emiss[aã]o)[\s:=]+([^\n,;]+)/i);
      if (dataMatch && dataMatch[1]) {
        // Strip out proposal numbers, hours or validade if attached
        const cleanCandidate = dataMatch[1]
          .replace(/(?:Proposta|N[ºo]|Hora|Validade|Vendedor|N[úu]mero)[\s:=].*$/i, "")
          .trim();
        const validated = extractAndValidateDate(cleanCandidate);
        if (validated) {
          budgetDate = validated;
          break;
        }
      }
    }
  }

  // Strategy C: Fallback search for any explicitly formatted DD/MM/AAAA in top header
  if (!budgetDate) {
    const topHeaderText = rawLines.slice(0, 8).join(" ");
    const matches = topHeaderText.match(/\b([0-3]?\d[\/\.-][0-1]?\d[\/\.-]20\d{2})\b/g);
    if (matches && matches.length > 0) {
      for (const m of matches) {
        const validated = extractAndValidateDate(m);
        if (validated) {
          budgetDate = validated;
          break;
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // 2. CLIENTE: Texto abaixo de "Para" (somente o nome)
  // -------------------------------------------------------------------------
  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];

    // Check if line matches "Para:", "Para", "PARA:", "PARA"
    const paraMatch = line.match(/^(?:Para|PARA)[\s:=]*(.*)$/i);
    if (paraMatch) {
      let candidate = paraMatch[1].trim();

      // If nothing on the same line after "Para:", take the line directly below
      if (!candidate && i + 1 < rawLines.length) {
        candidate = rawLines[i + 1].trim();
      }

      if (candidate) {
        // Strip out labels like CNPJ, CPF, Endereço, Celular, Cidade, IE
        candidate = candidate
          .replace(/(?:CNPJ|CPF|Inscri[cç][aã]o|Endere[cç]o|Tel|Celular|Cidade|E-mail|Ref|Bairro|CEP|IE|UF)[\s:=].*$/i, "")
          .trim();
        candidate = candidate.replace(/[;:,.\-+]+$/, "").trim();

        if (
          candidate.length >= 2 &&
          !/^\d+$/.test(candidate) &&
          !/^(?:CNPJ|CPF|DATA|ORÇAMENTO|PROPOSTA)/i.test(candidate)
        ) {
          clientName = candidate;
          break;
        }
      }
    }
  }

  // Fallback for Cliente
  if (!clientName) {
    const paraBlockRegex = /(?:Para|PARA)[\s:=]*\n*([A-Za-zÀ-ÖØ-öø-ÿ0-9\s&.-]{2,45})(?=\n|CNPJ|CPF|Endere[cç]o|Tel|Celular|Cidade|E-mail|IE|$)/i;
    const blockMatch = text.match(paraBlockRegex);
    if (blockMatch && blockMatch[1]) {
      let candidate = blockMatch[1].trim().replace(/[;:,.\-+]+$/, "");
      if (candidate.length >= 2 && !/^\d+$/.test(candidate)) {
        clientName = candidate;
      }
    }
  }

  // -------------------------------------------------------------------------
  // 3. TELEFONE: Linha que começa com "Celular" (somente o número)
  // -------------------------------------------------------------------------
  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];

    // Line starting with Celular / Celular: / Cel: / Whatsapp:
    const celMatch = line.match(/^(?:Celular|CELULAR|Cel|WhatsApp|Whatsapp)[\s:=]*(.*)$/i);
    if (celMatch) {
      let rawNumber = celMatch[1].trim();

      // If empty on same line, check next line
      if (!rawNumber && i + 1 < rawLines.length) {
        rawNumber = rawLines[i + 1].trim();
      }

      const digits = rawNumber.replace(/\D/g, "");
      if (digits.length >= 8) {
        phone = formatBrazilianPhone(rawNumber);
        break;
      }
    }
  }

  if (!phone) {
    const celInlineRegex = /(?:Celular|CELULAR|Cel)[\s:=]*([\d\s().-]+)/i;
    const celInlineMatch = text.match(celInlineRegex);
    if (celInlineMatch && celInlineMatch[1]) {
      const digits = celInlineMatch[1].replace(/\D/g, "");
      if (digits.length >= 8) {
        phone = formatBrazilianPhone(celInlineMatch[1]);
      }
    }
  }

  // -------------------------------------------------------------------------
  // 4. VALOR DO ORÇAMENTO:
  // Priorize depois de 'Valor à Vista R$', senão use 'Valor Total da Proposta'
  // -------------------------------------------------------------------------
  let foundAmountStr = "";

  // Priority 1: 'Valor à Vista R$' / 'Valor a Vista R$'
  const valorAVistaRegexes = [
    /(?:Valor\s+[aà]\s+Vista(?:\s+R\$)?|VALOR\s+[AÀ]\s+VISTA(?:\s+R\$)?|Vl\.?\s+[aà]\s+Vista|Valor\s+[aà]\s+vista)[\s:=R$]*([\d]{1,3}(?:\.[\d]{3})*,\d{2})/i,
    /(?:Valor\s+[aà]\s+Vista(?:\s+R\$)?|VALOR\s+[AÀ]\s+VISTA(?:\s+R\$)?|Vl\.?\s+[aà]\s+Vista|Valor\s+[aà]\s+vista)[\s:=R$]*([\d]+,\d{2})/i,
    /(?:Valor\s+[aà]\s+Vista(?:\s+R\$)?|VALOR\s+[AÀ]\s+VISTA(?:\s+R\$)?|Vl\.?\s+[aà]\s+Vista|Valor\s+[aà]\s+vista)[\s:=R$]*([\d]{1,3}(?:\.[\d]{3})+)/i,
    /(?:[ÀA]\s+Vista|a\s+vista)[\s:=R$]*([\d]{1,3}(?:\.[\d]{3})*,\d{2})/i,
  ];

  for (const regex of valorAVistaRegexes) {
    const match = text.match(regex);
    if (match && match[1]) {
      foundAmountStr = match[1];
      break;
    }
  }

  // Priority 2 (Fallback): 'Valor Total da Proposta' / 'Total da Proposta'
  if (!foundAmountStr) {
    const valorTotalRegexes = [
      /(?:Valor\s+Total\s+da\s+Proposta|VALOR\s+TOTAL\s+DA\s+PROPOSTA|Total\s+da\s+Proposta|TOTAL\s+DA\s+PROPOSTA)[\s:=R$]*([\d]{1,3}(?:\.[\d]{3})*,\d{2})/i,
      /(?:Valor\s+Total\s+da\s+Proposta|VALOR\s+TOTAL\s+DA\s+PROPOSTA|Total\s+da\s+Proposta|TOTAL\s+DA\s+PROPOSTA)[\s:=R$]*([\d]+,\d{2})/i,
      /(?:Valor\s+Total|VALOR\s+TOTAL|Total\s+Geral|TOTAL\s+GERAL|Valor\s+Geral)[\s:=R$]*([\d]{1,3}(?:\.[\d]{3})*,\d{2})/i,
      /(?:Valor\s+Total|VALOR\s+TOTAL|Total\s+Geral|TOTAL\s+GERAL|Valor\s+Geral)[\s:=R$]*([\d]+,\d{2})/i,
    ];

    for (const regex of valorTotalRegexes) {
      const match = text.match(regex);
      if (match && match[1]) {
        foundAmountStr = match[1];
        break;
      }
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
    }
  }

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
  };
}

/**
 * Runs a single-pass Casa do Aço Template OCR engine.
 * Fast, accurate, zero fake data.
 */
export async function performCasaDoAcoOCR(
  imageSource: string | File | Blob,
  onProgress?: (progress: number) => void
): Promise<ParsedOCRResult> {
  try {
    // 1. Single high-resolution preprocessed document
    const { dataUrl, width, height } = await preprocessCasaDoAcoDocument(imageSource);

    // 2. Initialize unified Tesseract worker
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

    // Extract line bounding boxes for accurate quadrant parsing (like top-right for Data)
    const linesWithBbox = (ret.data.lines || []).map((l) => ({
      text: l.text,
      bbox: l.bbox,
    }));

    // Parse according to Casa do Aço template rules
    return parseCasaDoAcoTemplate(rawText, linesWithBbox, width, height);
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
    };
  }
}
