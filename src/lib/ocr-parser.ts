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

        // Draw each detected region with color and tag
        for (const b of boxes) {
          const { x0, y0, x1, y1 } = b.bbox;
          const width = Math.max(20, x1 - x0);
          const height = Math.max(15, y1 - y0);

          // Fill with semi-transparent color
          ctx.fillStyle = b.color + "22"; // 13% opacity
          ctx.fillRect(x0, y0, width, height);

          // Draw stroke border
          ctx.lineWidth = 3;
          ctx.strokeStyle = b.color;
          ctx.strokeRect(x0, y0, width, height);

          // Draw badge tag with label & value
          ctx.font = "bold 13px sans-serif";
          const tagText = `${b.label}: ${b.value || "detectado"}`;
          const textMetrics = ctx.measureText(tagText);
          const tagWidth = textMetrics.width + 12;
          const tagHeight = 22;

          const tagY = Math.max(0, y0 - tagHeight);

          // Badge background
          ctx.fillStyle = b.color;
          ctx.fillRect(x0, tagY, tagWidth, tagHeight);

          // Badge text
          ctx.fillStyle = "#ffffff";
          ctx.fillText(tagText, x0 + 6, tagY + 16);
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
 * Casa do Aço Anchor-Based Relative Template Parser:
 * 1. Cliente & Telefone: Localiza texto 'Para', pega cliente e captura telefone logo abaixo na mesma região.
 * 2. Data: Localiza texto 'Número da Proposta' e pega a caixa de 'Data' logo abaixo (apenas DD/MM/AAAA).
 * 3. Valor: Inalterado (Prioridade Valor à Vista R$, senão Valor Total da Proposta).
 * 4. Bounding boxes para conferência visual colorida no modo de depuração.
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
        { regionName: "Âncora 'Número da Proposta' -> Caixa de Data", label: "Data:", rawTextFound: "(nenhum texto lido)", extractedValue: "", status: "empty" },
        { regionName: "Âncora 'Para' -> Telefone logo abaixo", label: "Celular:", rawTextFound: "(nenhum texto lido)", extractedValue: "", status: "empty" },
        { regionName: "Âncora 'Para' -> Nome do Cliente", label: "Para:", rawTextFound: "(nenhum texto lido)", extractedValue: "", status: "empty" },
        { regionName: "Bloco Financeiro (Valor)", label: "Valor à Vista / Total", rawTextFound: "(nenhum texto lido)", extractedValue: "", status: "empty" },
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
  let rawPhoneFound = "";
  let rawClientFound = "";
  let rawAmountFound = "";

  // -------------------------------------------------------------------------
  // 1. ÂNCOra 'Para': CLIENTE e TELEFONE (Logo abaixo na mesma região)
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

    // If name is on line immediately below 'Para'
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

    // TELEFONE: Na mesma região logo abaixo de 'Para' (linhas idxPara + 1 até idxPara + 6)
    for (let j = idxPara + 1; j <= Math.min(linesList.length - 1, idxPara + 6); j++) {
      const lineObj = linesList[j];
      const textLine = lineObj.text;

      // Look for Celular:, Telefone:, or phone number in this customer block
      if (/Celular|Telefone|Cel|WhatsApp|Fone/i.test(textLine) || /(?:\(?\d{2}\)?\s?)?9?\d{4}[\s.-]?\d{4}/.test(textLine)) {
        rawPhoneFound = `Abaixo de Para (Linha ${j}): "${textLine}"`;

        const afterCel = textLine.match(/(?:Celular|Telefone|Cel|WhatsApp|Fone)[\s:=]*(.*)/i);
        const searchTarget = afterCel && afterCel[1] ? afterCel[1] : textLine;

        const phoneRegex = /(?:\+?55\s?)?(?:\(?\d{2}\)?[\s.-]?)?\b9?\d{4}[\s.-]?\d{4}\b/;
        const match = searchTarget.match(phoneRegex);

        if (match) {
          phone = formatBrazilianPhone(match[0]);
          detectedBoxes.push({
            field: "phone",
            label: "Telefone",
            color: "#8b5cf6", // Purple
            bbox: lineObj.bbox,
            value: phone,
          });
          break;
        } else {
          const digits = searchTarget.replace(/\D/g, "");
          if (digits.length >= 8) {
            phone = formatBrazilianPhone(searchTarget);
            detectedBoxes.push({
              field: "phone",
              label: "Telefone",
              color: "#8b5cf6", // Purple
              bbox: lineObj.bbox,
              value: phone,
            });
            break;
          }
        }
      }
    }
  }

  // Fallback for phone if 'Para' was missed: find line with Celular:
  if (!phone) {
    for (let i = 0; i < linesList.length; i++) {
      const lineObj = linesList[i];
      if (/Celular/i.test(lineObj.text)) {
        rawPhoneFound = lineObj.text;
        const afterMatch = lineObj.text.match(/Celular[\s:=]*(.+)/i);
        const target = afterMatch && afterMatch[1] ? afterMatch[1] : lineObj.text;
        const match = target.match(/(?:\(?\d{2}\)?[\s.-]?)?\b9?\d{4}[\s.-]?\d{4}\b/);
        if (match) {
          phone = formatBrazilianPhone(match[0]);
          detectedBoxes.push({
            field: "phone",
            label: "Telefone",
            color: "#8b5cf6",
            bbox: lineObj.bbox,
            value: phone,
          });
          break;
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // 2. ÂNCOra 'Número da Proposta': DATA (Caixa de Data logo abaixo/ao lado)
  // -------------------------------------------------------------------------
  let idxProposta = -1;
  for (let i = 0; i < linesList.length; i++) {
    if (/N[úu]mero\s+da\s+Proposta|N[ºo]\s+da\s+Proposta|Proposta\s+N[ºo]|Proposta/i.test(linesList[i].text)) {
      idxProposta = i;
      break;
    }
  }

  // Check lines immediately around 'Número da Proposta' (idxProposta to idxProposta + 4)
  if (idxProposta !== -1) {
    for (let k = idxProposta; k <= Math.min(linesList.length - 1, idxProposta + 4); k++) {
      const lineObj = linesList[k];
      const textLine = lineObj.text;

      if (/Data/i.test(textLine)) {
        rawDateFound = `Abaixo de Proposta (Linha ${k}): "${textLine}"`;
        const dataMatch = textLine.match(/Data[\s:=]*(.*)/i);
        if (dataMatch && dataMatch[1]) {
          const candidate = dataMatch[1]
            .replace(/(?:Proposta|N[ºo]|Hora|Validade|Vendedor|N[úu]mero)[\s:=].*$/i, "")
            .trim();
          const validated = extractAndValidateDate(candidate);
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
        }
      } else {
        // Line directly below Número da Proposta might be purely the date DD/MM/AAAA
        const validated = extractAndValidateDate(textLine);
        if (validated) {
          rawDateFound = `Linha abaixo de Proposta: "${textLine}"`;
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

  // Fallback for Data if 'Número da Proposta' was not found: search line containing 'Data'
  if (!budgetDate) {
    for (let i = 0; i < Math.min(linesList.length, 15); i++) {
      const lineObj = linesList[i];
      if (/Data/i.test(lineObj.text)) {
        rawDateFound = `Linha com Data: "${lineObj.text}"`;
        const dataMatch = lineObj.text.match(/Data[\s:=]+([^\n,;]+)/i);
        if (dataMatch && dataMatch[1]) {
          const cleanCandidate = dataMatch[1]
            .replace(/(?:Proposta|N[ºo]|Hora|Validade|Vendedor|N[úu]mero)[\s:=].*$/i, "")
            .trim();
          const validated = extractAndValidateDate(cleanCandidate);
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
  }

  // -------------------------------------------------------------------------
  // 3. VALOR DO ORÇAMENTO: Inalterado (Prioridade Valor à Vista R$, senão Valor Total)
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

  // Diagnostic Region Logs
  const regionLogs: RegionLogItem[] = [
    {
      regionName: "Âncora 'Número da Proposta' -> Caixa de Data",
      label: "Rótulo 'Data'",
      rawTextFound: rawDateFound || "(âncora 'Número da Proposta' ou 'Data' não localizada)",
      extractedValue: budgetDate || "(não identificada)",
      status: budgetDate ? "success" : "empty",
      notes: budgetDate ? "Data válida DD/MM/AAAA" : "Preencha manualmente",
    },
    {
      regionName: "Âncora 'Para' -> Linha de Telefone",
      label: "Linha 'Celular:' / Telefone",
      rawTextFound: rawPhoneFound || "(nenhum telefone encontrado abaixo de 'Para')",
      extractedValue: phone || "(não identificado)",
      status: phone ? "success" : "empty",
      notes: phone ? "Número capturado abaixo de 'Para'" : "Preencha manualmente",
    },
    {
      regionName: "Âncora 'Para' -> Nome do Cliente",
      label: "Rótulo 'Para:'",
      rawTextFound: rawClientFound || "(nenhum rótulo 'Para' localizado)",
      extractedValue: clientName || "(não identificado)",
      status: clientName ? "success" : "empty",
      notes: clientName ? "Nome isolado após 'Para'" : "Preencha manualmente",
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

  console.log("=== [LOGS DE EXTRAÇÃO POR ÂNCORA CASA DO AÇO] ===");
  console.log("1. Cliente (Âncora 'Para'):", clientName || "VAZIO", "| Log:", rawClientFound);
  console.log("2. Telefone (Abaixo de 'Para'):", phone || "VAZIO", "| Log:", rawPhoneFound);
  console.log("3. Data (Abaixo de 'Número da Proposta'):", budgetDate || "VAZIO", "| Log:", rawDateFound);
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
        { regionName: "Âncora 'Número da Proposta' -> Caixa de Data", label: "Data:", rawTextFound: "Erro no processamento da imagem", extractedValue: "", status: "empty" },
        { regionName: "Âncora 'Para' -> Telefone logo abaixo", label: "Celular:", rawTextFound: "Erro no processamento da imagem", extractedValue: "", status: "empty" },
        { regionName: "Âncora 'Para' -> Nome do Cliente", label: "Para:", rawTextFound: "Erro no processamento da imagem", extractedValue: "", status: "empty" },
        { regionName: "Bloco Financeiro (Valor)", label: "Valor à Vista / Total", rawTextFound: "Erro no processamento da imagem", extractedValue: "", status: "empty" },
      ],
      detectedBoxes: [],
    };
  }
}
