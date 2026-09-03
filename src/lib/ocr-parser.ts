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
 * Crops a specific Region of Interest (ROI) from an image canvas
 * and applies image filters (grayscale + high contrast binarization).
 */
export async function cropAndPreprocessROI(
  imageSource: string | File | Blob,
  roi?: { x: number; y: number; width: number; height: number } // percentages 0.0 - 1.0
): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";

    const process = () => {
      try {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(typeof imageSource === "string" ? imageSource : URL.createObjectURL(imageSource));
          return;
        }

        const sx = roi ? Math.floor(img.width * roi.x) : 0;
        const sy = roi ? Math.floor(img.height * roi.y) : 0;
        const sw = roi ? Math.floor(img.width * roi.width) : img.width;
        const sh = roi ? Math.floor(img.height * roi.height) : img.height;

        // Scale up small regions for higher OCR precision
        const scale = sw < 800 ? 2 : 1.5;
        canvas.width = Math.max(10, Math.floor(sw * scale));
        canvas.height = Math.max(10, Math.floor(sh * scale));

        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imgData.data;

        // High-contrast thresholding for clean document OCR
        const contrast = 1.35;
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
        resolve(canvas.toDataURL("image/png"));
      } catch {
        resolve(typeof imageSource === "string" ? imageSource : URL.createObjectURL(imageSource));
      }
    };

    if (typeof imageSource === "string") {
      img.src = imageSource;
      if (img.complete) process();
      else {
        img.onload = process;
        img.onerror = () => resolve(imageSource);
      }
    } else {
      const url = URL.createObjectURL(imageSource);
      img.src = url;
      img.onload = process;
      img.onerror = () => resolve(url);
    }
  });
}

/**
 * Exact parser tuned specifically for Casa do Aço proposal layout:
 * 1. Cliente: texto abaixo de "Para" (somente o nome)
 * 2. Telefone: linha que começa com Celular (somente o número)
 * 3. Data: no canto superior direito ao lado de Data (formato DD/MM/AAAA)
 * 4. Valor do orçamento: priorize depois de 'Valor à Vista R$', senão use 'Valor Total da Proposta'
 * Ignora CNPJ, códigos, descrições, quantidades e qualquer outro texto.
 * Não inventa dados.
 */
export function parseCasaDoAcoBudget(text: string): ParsedOCRResult {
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

  // -------------------------------------------------------------------------
  // 1. CLIENTE: texto abaixo de "Para" (somente o nome)
  // -------------------------------------------------------------------------
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Check if line matches "Para:", "Para", "PARA:", "PARA"
    const paraExactMatch = line.match(/^(?:Para|PARA)[\s:=]*(.*)$/i);
    if (paraExactMatch) {
      let candidate = paraExactMatch[1].trim();

      // If nothing on the same line after "Para:", take the line directly below
      if (!candidate && i + 1 < lines.length) {
        candidate = lines[i + 1].trim();
      }

      if (candidate) {
        // Strip out any trailing labels like CNPJ, CPF, Endereço, IE, Celular, etc.
        candidate = candidate
          .replace(/(?:CNPJ|CPF|Inscri[cç][aã]o|Endere[cç]o|Tel|Celular|Cidade|E-mail|Ref|Bairro|CEP|IE|UF)[\s:=].*$/i, "")
          .trim();
        // Remove trailing punctuation or symbols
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

  // Fallback for Cliente if "Para" was split across OCR blocks:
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
  // 2. TELEFONE: linha que começa com "Celular" (somente o número)
  // -------------------------------------------------------------------------
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Line starting with Celular / Celular: / Cel: / Whatsapp:
    const celMatch = line.match(/^(?:Celular|CELULAR|Cel|WhatsApp|Whatsapp)[\s:=]*(.*)$/i);
    if (celMatch) {
      let rawNumber = celMatch[1].trim();

      // If empty on same line, check next line
      if (!rawNumber && i + 1 < lines.length) {
        rawNumber = lines[i + 1].trim();
      }

      // Extract phone digits and format
      const digits = rawNumber.replace(/\D/g, "");
      if (digits.length >= 8) {
        phone = formatBrazilianPhone(rawNumber);
        break;
      }
    }
  }

  // Fallback for Telefone if label was followed by digits anywhere in line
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
  // 3. DATA: no canto superior direito ao lado de "Data", formato DD/MM/AAAA
  // -------------------------------------------------------------------------
  const dataRegexes = [
    /(?:Data|DATA|Data\s+da\s+Emiss[aã]o|Emiss[aã]o)[\s:=]*([0-3]?\d[\/\.-][0-1]?\d[\/\.-]20\d{2})/i,
    /(?:Data|DATA|Data\s+da\s+Emiss[aã]o|Emiss[aã]o)[\s:=]*([0-3]?\d[\/\.-][0-1]?\d[\/\.-]\d{2})/i,
  ];

  for (const regex of dataRegexes) {
    const match = text.match(regex);
    if (match && match[1]) {
      const rawDate = match[1].replace(/[\.-]/g, "/");
      const parts = rawDate.split("/");
      if (parts.length === 3) {
        const day = parts[0].padStart(2, "0");
        const month = parts[1].padStart(2, "0");
        let year = parts[2];
        if (year.length === 2) year = "20" + year;
        budgetDate = `${day}/${month}/${year}`;
        break;
      }
    }
  }

  // Fallback: search for top-right timestamp or first explicit DD/MM/AAAA in the header
  if (!budgetDate) {
    const headerLines = lines.slice(0, 8).join(" ");
    const generalDateMatch = headerLines.match(/\b([0-3]?\d\/[0-1]?\d\/20\d{2})\b/);
    if (generalDateMatch) {
      budgetDate = generalDateMatch[1];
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

  // Format valid numeric amount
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
 * Runs OCR directly using Casa do Aço Fixed Region of Interest (ROI) + full scan.
 * Strictly extracts real data and never invents mock values.
 */
export async function performCasaDoAcoOCR(
  imageSource: string | File | Blob,
  onProgress?: (progress: number) => void
): Promise<ParsedOCRResult> {
  try {
    // 1. Preprocess full image and ROI segments
    const fullPreprocessed = await cropAndPreprocessROI(imageSource);

    // 2. Initialize Tesseract worker
    const worker = await createWorker(["por", "eng"], 1, {
      logger: (m) => {
        if (m.status === "recognizing text" && onProgress && typeof m.progress === "number") {
          onProgress(Math.round(m.progress * 100));
        }
      },
    });

    // Run recognition on full preprocessed document
    const ret = await worker.recognize(fullPreprocessed);
    let fullText = ret.data.text || "";

    // Parse according to Casa do Aço layout rules
    let result = parseCasaDoAcoBudget(fullText);

    // If specific header fields were missed, run dedicated high-res ROI scan on top header
    if (!result.clientName || !result.phone || !result.budgetDate) {
      try {
        const headerROI = await cropAndPreprocessROI(imageSource, {
          x: 0.0,
          y: 0.0,
          width: 1.0,
          height: 0.45,
        });
        const headerRet = await worker.recognize(headerROI);
        const headerText = headerRet.data.text || "";
        const headerParsed = parseCasaDoAcoBudget(headerText);

        if (!result.clientName && headerParsed.clientName) {
          result.clientName = headerParsed.clientName;
          result.fieldsDetected.clientName = true;
        }
        if (!result.phone && headerParsed.phone) {
          result.phone = headerParsed.phone;
          result.fieldsDetected.phone = true;
        }
        if (!result.budgetDate && headerParsed.budgetDate) {
          result.budgetDate = headerParsed.budgetDate;
          result.fieldsDetected.budgetDate = true;
        }
        fullText += "\n\n--- [ROI Cabeçalho/Header] ---\n" + headerText;
      } catch (roiErr) {
        console.warn("Header ROI error:", roiErr);
      }
    }

    // If budget value was missed, run dedicated high-res ROI scan on footer/totals
    if (!result.budgetAmount) {
      try {
        const footerROI = await cropAndPreprocessROI(imageSource, {
          x: 0.2,
          y: 0.5,
          width: 0.8,
          height: 0.5,
        });
        const footerRet = await worker.recognize(footerROI);
        const footerText = footerRet.data.text || "";
        const footerParsed = parseCasaDoAcoBudget(footerText);

        if (footerParsed.budgetAmount) {
          result.budgetAmount = footerParsed.budgetAmount;
          result.numericAmount = footerParsed.numericAmount;
          result.fieldsDetected.budgetAmount = true;
        }
        fullText += "\n\n--- [ROI Rodapé/Totais] ---\n" + footerText;
      } catch (roiErr) {
        console.warn("Footer ROI error:", roiErr);
      }
    }

    await worker.terminate();

    result.rawText = fullText;
    return result;
  } catch (error) {
    console.error("Erro no OCR Casa do Aço:", error);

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
