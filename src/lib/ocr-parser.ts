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
  field: "client" | "phone" | "date" | "budget";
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

          // Fill with semi-transparent tint
          ctx.fillStyle = b.color + "26"; // ~15% opacity
          ctx.fillRect(x0, y0, width, height);

          // Draw solid stroke border
          ctx.lineWidth = 3;
          ctx.strokeStyle = b.color;
          ctx.strokeRect(x0, y0, width, height);

          // Draw header badge tag
          ctx.font = "bold 13px sans-serif";
          const tagText = `${b.label}: ${b.value || "detectado"}`;
          const textMetrics = ctx.measureText(tagText);
          const tagWidth = textMetrics.width + 14;
          const tagHeight = 22;

          const tagY = Math.max(0, y0 - tagHeight);

          // Badge background
          ctx.fillStyle = b.color;
          ctx.fillRect(x0, tagY, tagWidth, tagHeight);

          // Badge text
          ctx.fillStyle = "#ffffff";
          ctx.fillText(tagText, x0 + 7, tagY + 16);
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

/**
 * Casa do Aço Anchor-Based Template Parser:
 * - Cliente e Valor: INALTERADOS (já funcionam perfeitamente).
 * - CELULAR: Localiza o bloco 'Para', pega a linha logo abaixo aceitando variações OCR (ex: Celular, Celuiar, Cellular, etc.) e valida o número.
 * - DATA: Localiza a âncora 'Número da Proposta' e captura a caixa de data logo abaixo, aceitando apenas DD/MM/AAAA válido.
 * - Registra logs detalhados e motivos de falha de cada região.
 */
export function parseCasaDoAcoTemplate(
  text: string,
  linesWithBbox?: Array<{ text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }>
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
        { regionName: "Âncora 'Número da Proposta' -> Caixa de Data", label: "Data:", rawTextFound: "(nenhum texto lido)", extractedValue: "", status: "empty", failureReason: "Nenhum texto detectado na imagem." },
        { regionName: "Âncora 'Para' -> Linha Celular", label: "Celular:", rawTextFound: "(nenhum texto lido)", extractedValue: "", status: "empty", failureReason: "Nenhum texto detectado na imagem." },
        { regionName: "Âncora 'Para' -> Nome do Cliente", label: "Para:", rawTextFound: "(nenhum texto lido)", extractedValue: "", status: "empty", failureReason: "Nenhum texto detectado na imagem." },
        { regionName: "Bloco Financeiro (Valor)", label: "Valor à Vista / Total", rawTextFound: "(nenhum texto lido)", extractedValue: "", status: "empty", failureReason: "Nenhum texto detectado na imagem." },
      ],
      detectedBoxes: [],
    };
  }

  const linesList = linesWithBbox && linesWithBbox.length > 0
    ? linesWithBbox
    : text.split("\n").map((t) => ({ text: t.trim(), bbox: { x0: 0, y0: 0, x1: 0, y1: 0 } })).filter((l) => l.text.length > 0);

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

  // -------------------------------------------------------------------------
  // 1. ÂNCORA 'Para': CLIENTE (INALTERADO)
  // -------------------------------------------------------------------------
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
          color: "#3b82f6", // Blue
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

  // -------------------------------------------------------------------------
  // 2. CELULAR: Localizar no bloco 'Para' (aceitando variações OCR: Celular, Celuiar, etc.)
  // -------------------------------------------------------------------------
  // OCR Variations for "Celular": Celular, Celuiar, Cellular, Celuiarr, CeIuIar, CeIuiar, Celulart, Cel, Telefone, WhatsApp, Fone
  const celularOcrRegex = /(?:Celular|Celuiar|Cellular|CeIuIar|CeIuiar|Celulari|Celulart|Cetular|Celuiarr|Cel|WhatsApp|Whatsapp|Fone|Telefone|Tel)[\s:=]*(.*)/i;
  const phonePatternRegex = /(?:\+?55\s?)?(?:\(?([1-9]{2})\)?\s?)?(?:9\s?)?([1-9]\d{3})[\s.-]?(\d{4})\b/;

  // Strategy A: Search lines immediately below 'Para' (idxPara + 1 to idxPara + 8)
  if (idxPara !== -1) {
    for (let j = idxPara + 1; j <= Math.min(linesList.length - 1, idxPara + 8); j++) {
      const lineObj = linesList[j];
      const textLine = lineObj.text;

      // Check if line has Celular / Celuiar or a phone pattern
      if (celularOcrRegex.test(textLine) || phonePatternRegex.test(textLine)) {
        rawPhoneFound = `Abaixo de 'Para' (Linha ${j}): "${textLine}"`;

        const afterMatch = textLine.match(celularOcrRegex);
        let candidateStr = afterMatch && afterMatch[1] ? afterMatch[1].trim() : textLine;

        // If label was alone on line, check next line
        if (!candidateStr && j + 1 < linesList.length) {
          candidateStr = linesList[j + 1].text.trim();
          rawPhoneFound += ` -> "${candidateStr}"`;
        }

        const match = candidateStr.match(phonePatternRegex) || textLine.match(phonePatternRegex);
        if (match) {
          phone = formatBrazilianPhone(match[0]);
          detectedBoxes.push({
            field: "phone",
            label: "Celular",
            color: "#8b5cf6", // Purple
            bbox: lineObj.bbox,
            value: phone,
          });
          break;
        } else {
          const digits = candidateStr.replace(/\D/g, "");
          if (digits.length >= 8) {
            phone = formatBrazilianPhone(candidateStr);
            detectedBoxes.push({
              field: "phone",
              label: "Celular",
              color: "#8b5cf6",
              bbox: lineObj.bbox,
              value: phone,
            });
            break;
          }
        }
      }
    }
  }

  // Strategy B (Fallback): Global search across all lines for Celular / Celuiar
  if (!phone) {
    for (let i = 0; i < linesList.length; i++) {
      const lineObj = linesList[i];
      if (celularOcrRegex.test(lineObj.text)) {
        rawPhoneFound = `Linha com Celular/Celuiar (${i}): "${lineObj.text}"`;
        const afterMatch = lineObj.text.match(celularOcrRegex);
        let target = afterMatch && afterMatch[1] ? afterMatch[1].trim() : lineObj.text;

        if (!target && i + 1 < linesList.length) {
          target = linesList[i + 1].text.trim();
        }

        const match = target.match(phonePatternRegex);
        if (match) {
          phone = formatBrazilianPhone(match[0]);
          detectedBoxes.push({
            field: "phone",
            label: "Celular",
            color: "#8b5cf6",
            bbox: lineObj.bbox,
            value: phone,
          });
          break;
        } else {
          const digits = target.replace(/\D/g, "");
          if (digits.length >= 8) {
            phone = formatBrazilianPhone(target);
            detectedBoxes.push({
              field: "phone",
              label: "Celular",
              color: "#8b5cf6",
              bbox: lineObj.bbox,
              value: phone,
            });
            break;
          }
        }
      }
    }
  }

  if (!phone) {
    if (idxPara === -1) {
      rawPhoneFailureReason = "Âncora 'Para' não foi detectada na imagem para guiar a busca de Celular.";
    } else if (rawPhoneFound) {
      rawPhoneFailureReason = `Texto encontrado na linha ("${rawPhoneFound}"), mas não continha formato de telefone válido com DDD.`;
    } else {
      rawPhoneFailureReason = "Bloco 'Para' localizado, mas nenhuma linha com 'Celular' / 'Celuiar' ou números de telefone foi identificada abaixo dele.";
    }
  }

  // -------------------------------------------------------------------------
  // 3. DATA: Localizar 'Número da Proposta' e capturar caixa de data logo abaixo
  // -------------------------------------------------------------------------
  // OCR Variations for "Número da Proposta":
  const propostaAnchorRegex = /(?:N[úu]mero\s+da\s+Proposta|Numero\s+da\s+Proposta|N[ºo°.]\s+da\s+Proposta|Proposta\s+N[ºo°.]|Proposta|N[úu]m[.]?\s+Proposta|N[ºo]\s+Proposta)/i;

  let idxProposta = -1;
  for (let i = 0; i < linesList.length; i++) {
    if (propostaAnchorRegex.test(linesList[i].text)) {
      idxProposta = i;
      break;
    }
  }

  // Strategy A: Scan lines immediately below 'Número da Proposta' (idxProposta to idxProposta + 4)
  if (idxProposta !== -1) {
    for (let k = idxProposta; k <= Math.min(linesList.length - 1, idxProposta + 4); k++) {
      const lineObj = linesList[k];
      const textLine = lineObj.text;

      // Check for label 'Data' or date format
      if (/(?:Data|DATA|Dt|Emiss[aã]o)/i.test(textLine)) {
        rawDateFound = `Abaixo de Proposta (Linha ${k}): "${textLine}"`;
        const dataMatch = textLine.match(/(?:Data|DATA|Dt|Emiss[aã]o)[\s:=]*(.*)/i);
        const candidate = dataMatch && dataMatch[1] ? dataMatch[1].trim() : textLine;

        const cleanCandidate = candidate
          .replace(/(?:Proposta|N[ºo°.]|Hora|Validade|Vendedor|N[úu]mero|Emiss[aã]o)[\s:=].*$/i, "")
          .trim();

        const validated = extractAndValidateDate(cleanCandidate) || extractAndValidateDate(textLine);
        if (validated) {
          budgetDate = validated;
          detectedBoxes.push({
            field: "date",
            label: "Data",
            color: "#f59e0b", // Amber
            bbox: lineObj.bbox,
            value: budgetDate,
          });
          break;
        }
      } else {
        // Line directly below 'Número da Proposta' might be purely the date string
        const validated = extractAndValidateDate(textLine);
        if (validated) {
          rawDateFound = `Linha abaixo de Proposta (Linha ${k}): "${textLine}"`;
          budgetDate = validated;
          detectedBoxes.push({
            field: "date",
            label: "Data",
            color: "#f59e0b",
            bbox: lineObj.bbox,
            value: budgetDate,
          });
          break;
        }
      }
    }
  }

  // Strategy B (Fallback): Search lines containing 'Data:' across the top header (lines 0 to 14)
  if (!budgetDate) {
    for (let i = 0; i < Math.min(linesList.length, 14); i++) {
      const lineObj = linesList[i];
      if (/(?:Data|DATA)[\s:=]*/i.test(lineObj.text)) {
        rawDateFound = `Linha com rótulo Data (${i}): "${lineObj.text}"`;
        const dataMatch = lineObj.text.match(/(?:Data|DATA|Dt|Emiss[aã]o)[\s:=]+([^\n,;]+)/i);
        const candidate = dataMatch && dataMatch[1] ? dataMatch[1].trim() : lineObj.text;

        const cleanCandidate = candidate
          .replace(/(?:Proposta|N[ºo°.]|Hora|Validade|Vendedor|N[úu]mero)[\s:=].*$/i, "")
          .trim();

        const validated = extractAndValidateDate(cleanCandidate) || extractAndValidateDate(lineObj.text);
        if (validated) {
          budgetDate = validated;
          detectedBoxes.push({
            field: "date",
            label: "Data",
            color: "#f59e0b",
            bbox: lineObj.bbox,
            value: budgetDate,
          });
          break;
        }
      }
    }
  }

  if (!budgetDate) {
    if (idxProposta === -1) {
      rawDateFailureReason = "Âncora 'Número da Proposta' não foi localizada no cabeçalho.";
    } else if (rawDateFound) {
      rawDateFailureReason = `Texto encontrado abaixo da Proposta ("${rawDateFound}"), mas não continha uma data válida em formato DD/MM/AAAA.`;
    } else {
      rawDateFailureReason = "Âncora 'Número da Proposta' foi encontrada, mas nenhuma linha ou rótulo 'Data' com data válida (DD/MM/AAAA) foi detectado na caixa abaixo.";
    }
  }

  // -------------------------------------------------------------------------
  // 4. VALOR DO ORÇAMENTO: (INALTERADO - Prioridade Valor à Vista R$, senão Valor Total)
  // -------------------------------------------------------------------------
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
        color: "#10b981", // Emerald
        bbox: amountBbox,
        value: `R$ ${budgetAmount}`,
      });
    }
  }

  // -------------------------------------------------------------------------
  // Detailed Diagnostic Region Logs with Failure Reasons
  // -------------------------------------------------------------------------
  const regionLogs: RegionLogItem[] = [
    {
      regionName: "Âncora 'Número da Proposta' -> Caixa de Data",
      label: "Data:",
      rawTextFound: rawDateFound || "(âncora 'Número da Proposta' ou rótulo 'Data' não localizado)",
      extractedValue: budgetDate || "(não identificada)",
      status: budgetDate ? "success" : "empty",
      failureReason: rawDateFailureReason,
      notes: budgetDate ? "Data válida DD/MM/AAAA" : "Preencha manualmente",
    },
    {
      regionName: "Bloco 'Para' -> Linha Celular / Telefone",
      label: "Celular / Celuiar:",
      rawTextFound: rawPhoneFound || "(nenhuma linha com Celular/Celuiar encontrada abaixo de 'Para')",
      extractedValue: phone || "(não identificado)",
      status: phone ? "success" : "empty",
      failureReason: rawPhoneFailureReason,
      notes: phone ? "Número extraído e formatado com sucesso" : "Preencha manualmente",
    },
    {
      regionName: "Bloco 'Para' -> Nome do Cliente (Inalterado)",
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

  console.log("=== [LOGS DE EXTRAÇÃO POR ÂNCORA CASA DO AÇO] ===");
  console.log("1. Cliente (Âncora 'Para'):", clientName || "VAZIO", "| Log:", rawClientFound);
  console.log("2. Celular (Abaixo de 'Para'):", phone || "VAZIO", "| Log:", rawPhoneFound, "| Falha:", rawPhoneFailureReason || "Nenhuma");
  console.log("3. Data (Abaixo de 'Número da Proposta'):", budgetDate || "VAZIO", "| Log:", rawDateFound, "| Falha:", rawDateFailureReason || "Nenhuma");
  console.log("4. Valor (Financeiro):", budgetAmount || "VAZIO", "| Log:", rawAmountFound);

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

/**
 * Runs single-pass Casa do Aço Anchor OCR + generates visual debug overlays.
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

    const linesWithBbox = (ret.data.lines || []).map((l) => ({
      text: l.text,
      bbox: l.bbox,
    }));

    const result = parseCasaDoAcoTemplate(rawText, linesWithBbox);

    // Generate debug image with color-coded bounding boxes drawn over it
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
        { regionName: "Âncora 'Número da Proposta' -> Caixa de Data", label: "Data:", rawTextFound: "Erro no processamento da imagem", extractedValue: "", status: "empty", failureReason: "Erro durante execução do worker OCR." },
        { regionName: "Âncora 'Para' -> Linha Celular", label: "Celular:", rawTextFound: "Erro no processamento da imagem", extractedValue: "", status: "empty", failureReason: "Erro durante execução do worker OCR." },
        { regionName: "Âncora 'Para' -> Nome do Cliente", label: "Para:", rawTextFound: "Erro no processamento da imagem", extractedValue: "", status: "empty", failureReason: "Erro durante execução do worker OCR." },
        { regionName: "Bloco Financeiro (Valor)", label: "Valor à Vista / Total", rawTextFound: "Erro no processamento da imagem", extractedValue: "", status: "empty", failureReason: "Erro durante execução do worker OCR." },
      ],
      detectedBoxes: [],
    };
  }
}
