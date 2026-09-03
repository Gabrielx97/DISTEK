import { createWorker } from "tesseract.js";
import type { FollowUpReason } from "./follow-up-types";

export interface RegionLogItem {
  regionName: string;
  label: string;
  rawTextFound: string;
  extractedValue: string;
  status: "success" | "empty";
  notes?: string;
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
}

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

/**
 * Validates date strictly into DD/MM/AAAA format.
 * Rejects invalid dates, proposal numbers, hours or malformed text.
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
 * Casa do Aço Template Parser:
 * - Telefone: não usa OCR na página toda. Localiza a linha que contém exatamente o texto 'Celular:' e captura somente o número logo após.
 * - Data: no quadro superior direito, acha o rótulo 'Data' e lê somente o campo ao lado (aceitando apenas DD/MM/AAAA).
 * - Cliente e Valor: preservados sem alterações.
 * - Registra logs detalhados do texto bruto encontrado em cada região.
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
      regionLogs: [
        { regionName: "Quadro Superior Direito (Data)", label: "Data:", rawTextFound: "(nenhum texto lido)", extractedValue: "", status: "empty", notes: "Região vazia" },
        { regionName: "Linha Celular (Telefone)", label: "Celular:", rawTextFound: "(nenhum texto lido)", extractedValue: "", status: "empty", notes: "Linha não encontrada" },
        { regionName: "Bloco Para (Cliente)", label: "Para:", rawTextFound: "(nenhum texto lido)", extractedValue: "", status: "empty" },
        { regionName: "Bloco Financeiro (Valor)", label: "Valor à Vista / Total", rawTextFound: "(nenhum texto lido)", extractedValue: "", status: "empty" },
      ],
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

  // Logging variables
  let rawDateFound = "";
  let rawPhoneFound = "";
  let rawClientFound = "";
  let rawAmountFound = "";

  // -------------------------------------------------------------------------
  // 1. DATA: No quadro superior direito, achar o rótulo 'Data' e ler somente o campo ao lado (DD/MM/AAAA)
  // -------------------------------------------------------------------------
  // Strategy A: Bounding box in top-right quadrant (x >= 35%, y <= 35%)
  if (linesWithBbox && linesWithBbox.length > 0) {
    const topRightLines = linesWithBbox.filter((l) => {
      const isTop = l.bbox.y0 <= docHeight * 0.35;
      const isRight = l.bbox.x0 >= docWidth * 0.35;
      return isTop && isRight;
    });

    for (const l of topRightLines) {
      if (/Data/i.test(l.text)) {
        rawDateFound = l.text;
        const dataMatch = l.text.match(/(?:Data|DATA|Dt|Emiss[aã]o)[\s:=]*(.*)/i);
        if (dataMatch && dataMatch[1]) {
          const candidate = dataMatch[1].trim();
          const validated = extractAndValidateDate(candidate);
          if (validated) {
            budgetDate = validated;
            break;
          }
        }
      } else if (!rawDateFound) {
        // Check if top-right line is purely a date
        const validated = extractAndValidateDate(l.text);
        if (validated) {
          rawDateFound = l.text;
          budgetDate = validated;
          break;
        }
      }
    }
  }

  // Strategy B: Search for label 'Data' in top header lines
  if (!budgetDate) {
    for (let i = 0; i < Math.min(rawLines.length, 12); i++) {
      const line = rawLines[i];
      if (/Data/i.test(line)) {
        rawDateFound = line;
        const dataMatch = line.match(/(?:Data|DATA|Data\s+Emiss[aã]o)[\s:=]+([^\n,;]+)/i);
        if (dataMatch && dataMatch[1]) {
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
  }

  // -------------------------------------------------------------------------
  // 2. TELEFONE: Localizar a linha que contém exatamente 'Celular:' e capturar o número logo após
  // -------------------------------------------------------------------------
  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];

    // Check for line containing 'Celular:' or 'Celular' with colon/separator
    if (/Celular[\s:]*/i.test(line)) {
      rawPhoneFound = line;

      // Capture whatever is immediately after 'Celular:'
      const afterMatch = line.match(/Celular[\s:]*(.+)/i);
      let candidateNumber = "";

      if (afterMatch && afterMatch[1].trim()) {
        candidateNumber = afterMatch[1].trim();
      } else if (i + 1 < rawLines.length) {
        // If empty on same line, take next immediate line
        candidateNumber = rawLines[i + 1].trim();
        rawPhoneFound += " (linha seguinte: " + candidateNumber + ")";
      }

      if (candidateNumber) {
        // Extract phone pattern (e.g. (92) 99962-7813)
        const phoneRegex = /(?:\+?55\s?)?(?:\(?\d{2}\)?[\s.-]?)?\b9?\d{4}[\s.-]?\d{4}\b/;
        const match = candidateNumber.match(phoneRegex);
        if (match) {
          phone = formatBrazilianPhone(match[0]);
          break;
        } else {
          const digits = candidateNumber.replace(/\D/g, "");
          if (digits.length >= 8) {
            phone = formatBrazilianPhone(candidateNumber);
            break;
          }
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // 3. CLIENTE: Inalterado (Texto abaixo de "Para")
  // -------------------------------------------------------------------------
  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    const paraMatch = line.match(/^(?:Para|PARA)[\s:=]*(.*)$/i);
    if (paraMatch) {
      let candidate = paraMatch[1].trim();
      if (!candidate && i + 1 < rawLines.length) {
        candidate = rawLines[i + 1].trim();
        rawClientFound = `Para: (linha seguinte: "${candidate}")`;
      } else {
        rawClientFound = line;
      }

      if (candidate) {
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

  // -------------------------------------------------------------------------
  // 4. VALOR: Inalterado (Prioridade Valor à Vista R$, senão Valor Total)
  // -------------------------------------------------------------------------
  let foundAmountStr = "";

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
      rawAmountFound = match[0];
      break;
    }
  }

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
        rawAmountFound = match[0];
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

  // -------------------------------------------------------------------------
  // Build Diagnostic Region Logs
  // -------------------------------------------------------------------------
  const regionLogs: RegionLogItem[] = [
    {
      regionName: "Quadro Superior Direito (Data)",
      label: "Rótulo 'Data'",
      rawTextFound: rawDateFound || "(nenhum rótulo Data localizado no quadro superior direito)",
      extractedValue: budgetDate || "(não identificada)",
      status: budgetDate ? "success" : "empty",
      notes: budgetDate ? "Formato válido DD/MM/AAAA" : "Preencha manualmente",
    },
    {
      regionName: "Linha 'Celular:' (Telefone)",
      label: "Texto 'Celular:'",
      rawTextFound: rawPhoneFound || "(nenhuma linha com 'Celular:' localizada)",
      extractedValue: phone || "(não identificado)",
      status: phone ? "success" : "empty",
      notes: phone ? "Número capturado após Celular:" : "Preencha manualmente",
    },
    {
      regionName: "Bloco 'Para:' (Cliente)",
      label: "Rótulo 'Para'",
      rawTextFound: rawClientFound || "(nenhum rótulo Para localizado)",
      extractedValue: clientName || "(não identificado)",
      status: clientName ? "success" : "empty",
      notes: clientName ? "Nome isolado abaixo de Para" : "Preencha manualmente",
    },
    {
      regionName: "Bloco Financeiro (Valor)",
      label: "Valor à Vista / Total",
      rawTextFound: rawAmountFound || "(nenhum valor à vista ou total localizado)",
      extractedValue: budgetAmount ? `R$ ${budgetAmount}` : "(não identificado)",
      status: budgetAmount ? "success" : "empty",
      notes: budgetAmount ? "Prioridade Valor à Vista / Total" : "Preencha manualmente",
    },
  ];

  console.log("=== [LOGS DE EXTRAÇÃO OCR CASA DO AÇO] ===");
  console.log("1. Data:", budgetDate || "VAZIO", "| Texto bruto:", rawDateFound);
  console.log("2. Telefone:", phone || "VAZIO", "| Texto bruto:", rawPhoneFound);
  console.log("3. Cliente:", clientName || "VAZIO", "| Texto bruto:", rawClientFound);
  console.log("4. Valor:", budgetAmount || "VAZIO", "| Texto bruto:", rawAmountFound);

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
  };
}

/**
 * Runs a single-pass Casa do Aço Template OCR engine.
 * Fast, accurate, zero fake data, with detailed region logs.
 */
export async function performCasaDoAcoOCR(
  imageSource: string | File | Blob,
  onProgress?: (progress: number) => void
): Promise<ParsedOCRResult> {
  try {
    const { dataUrl, width, height } = await preprocessCasaDoAcoDocument(imageSource);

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

    const linesWithBbox = (ret.data.lines || []).map((l) => ({
      text: l.text,
      bbox: l.bbox,
    }));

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
      regionLogs: [
        { regionName: "Quadro Superior Direito (Data)", label: "Data:", rawTextFound: "Erro no processamento da imagem", extractedValue: "", status: "empty" },
        { regionName: "Linha Celular (Telefone)", label: "Celular:", rawTextFound: "Erro no processamento da imagem", extractedValue: "", status: "empty" },
        { regionName: "Bloco Para (Cliente)", label: "Para:", rawTextFound: "Erro no processamento da imagem", extractedValue: "", status: "empty" },
        { regionName: "Bloco Financeiro (Valor)", label: "Valor à Vista / Total", rawTextFound: "Erro no processamento da imagem", extractedValue: "", status: "empty" },
      ],
    };
  }
}
