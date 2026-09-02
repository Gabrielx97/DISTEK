import * as XLSX from "xlsx";
import Papa from "papaparse";
import type {
  RawSheetData,
  ColumnMapping,
  ContactFormattingOptions,
  ProcessedContact,
  ContactStats,
} from "./types";

// Default formatting options
export const defaultFormattingOptions: ContactFormattingOptions = {
  defaultDDI: "55",
  defaultDDD: "",
  autoAddDDI: true,
  autoAddNinthDigit: true,
  removeDuplicates: true,
  nameCapitalize: true,
  namePrefix: "",
  nameSuffix: "",
  filterInvalidPhones: false,
  vcardVersion: "3.0",
  batchSize: 0,
};

/**
 * Format string to Title Case in Portuguese (handles particles like da, de, do, dos, das, e)
 */
export function toTitleCase(str: string): string {
  if (!str) return "";
  const lowercaseWords = new Set([
    "da",
    "de",
    "do",
    "das",
    "dos",
    "e",
    "em",
    "com",
    "por",
    "para",
    "a",
    "o",
    "as",
    "os",
  ]);

  return str
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .map((word, index) => {
      if (word.length === 0) return "";
      if (index > 0 && lowercaseWords.has(word)) {
        return word;
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(" ");
}

/**
 * Clean and normalize phone number
 */
export function cleanPhoneNumber(
  rawPhone: string | number | undefined | null,
  options: Pick<
    ContactFormattingOptions,
    "defaultDDI" | "defaultDDD" | "autoAddDDI" | "autoAddNinthDigit"
  >
): {
  formattedPhone: string;
  isValid: boolean;
  type: "mobile" | "landline" | "unknown" | "invalid";
} {
  if (rawPhone === undefined || rawPhone === null) {
    return { formattedPhone: "", isValid: false, type: "invalid" };
  }

  let str = String(rawPhone).trim();
  // Remove non-digit characters except leading plus if any
  const hasLeadingPlus = str.startsWith("+");
  let digits = str.replace(/\D/g, "");

  if (!digits || digits.length < 7) {
    return { formattedPhone: digits, isValid: false, type: "invalid" };
  }

  const ddi = options.defaultDDI ? options.defaultDDI.replace(/\D/g, "") : "55";
  const ddd = options.defaultDDD ? options.defaultDDD.replace(/\D/g, "") : "";

  // If default DDI is 55 (Brazil)
  if (ddi === "55") {
    // If it starts with 55 and has 12 or 13 digits (55 + DDD + 8/9 digits)
    if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) {
      // It already has 55
      const rest = digits.slice(2);
      const dddPart = rest.slice(0, 2);
      let numberPart = rest.slice(2);

      // Check if 8-digit mobile missing 9
      if (
        options.autoAddNinthDigit &&
        numberPart.length === 8 &&
        /^[6-9]/.test(numberPart)
      ) {
        numberPart = "9" + numberPart;
        digits = "55" + dddPart + numberPart;
      }

      const isMobile = numberPart.length === 9 && numberPart.startsWith("9");
      const isLandline =
        numberPart.length === 8 && /^[2-5]/.test(numberPart);

      return {
        formattedPhone: "+" + digits,
        isValid: true,
        type: isMobile ? "mobile" : isLandline ? "landline" : "unknown",
      };
    }

    // If starts with 0 (e.g. 011987654321 or 0800)
    if (digits.startsWith("0")) {
      digits = digits.replace(/^0+/, "");
    }

    // If 10 or 11 digits: DDD + 8 or 9 digits
    if (digits.length === 10 || digits.length === 11) {
      const dddPart = digits.slice(0, 2);
      let numberPart = digits.slice(2);

      if (
        options.autoAddNinthDigit &&
        numberPart.length === 8 &&
        /^[6-9]/.test(numberPart)
      ) {
        numberPart = "9" + numberPart;
      }

      const isMobile = numberPart.length === 9 && numberPart.startsWith("9");
      const isLandline =
        numberPart.length === 8 && /^[2-5]/.test(numberPart);

      const finalDigits = options.autoAddDDI
        ? `${ddi}${dddPart}${numberPart}`
        : `${dddPart}${numberPart}`;

      return {
        formattedPhone: options.autoAddDDI ? "+" + finalDigits : finalDigits,
        isValid: true,
        type: isMobile ? "mobile" : isLandline ? "landline" : "unknown",
      };
    }

    // If 8 or 9 digits (no DDD provided)
    if (digits.length === 8 || digits.length === 9) {
      let numberPart = digits;
      if (
        options.autoAddNinthDigit &&
        numberPart.length === 8 &&
        /^[6-9]/.test(numberPart)
      ) {
        numberPart = "9" + numberPart;
      }

      const isMobile = numberPart.length === 9 && numberPart.startsWith("9");
      const isLandline =
        numberPart.length === 8 && /^[2-5]/.test(numberPart);

      if (ddd) {
        const finalDigits = options.autoAddDDI
          ? `${ddi}${ddd}${numberPart}`
          : `${ddd}${numberPart}`;
        return {
          formattedPhone: options.autoAddDDI ? "+" + finalDigits : finalDigits,
          isValid: true,
          type: isMobile ? "mobile" : isLandline ? "landline" : "unknown",
        };
      } else {
        // Missing DDD
        return {
          formattedPhone: numberPart,
          isValid: true,
          type: isMobile ? "mobile" : isLandline ? "landline" : "unknown",
        };
      }
    }
  }

  // Generic international fallback
  if (digits.length >= 8 && digits.length <= 15) {
    if (options.autoAddDDI && !digits.startsWith(ddi) && !hasLeadingPlus) {
      digits = ddi + digits;
    }
    return {
      formattedPhone: "+" + digits,
      isValid: true,
      type: "unknown",
    };
  }

  return {
    formattedPhone: digits,
    isValid: digits.length >= 8,
    type: "unknown",
  };
}

/**
 * Validate email address
 */
export function isValidEmail(email: string | undefined | null): boolean {
  if (!email) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim());
}

/**
 * Auto-detect column mappings based on headers and sample row values
 */
export function autoDetectColumns(
  headers: string[],
  sampleRows: Record<string, any>[]
): ColumnMapping {
  const mapping: ColumnMapping = {
    name: "",
    phone: "",
    secondaryPhone: "",
    email: "",
    company: "",
    jobTitle: "",
    notes: "",
    groupOrTag: "",
  };

  const normalize = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]/g, "");

  const nameKeywords = [
    "nome",
    "nomecompleto",
    "fullname",
    "name",
    "cliente",
    "contato",
    "pessoa",
    "lead",
    "razaosocial",
    "primeironome",
    "first_name",
    "firstname",
  ];
  const phoneKeywords = [
    "telefone",
    "celular",
    "whatsapp",
    "tel",
    "cel",
    "phone",
    "mobile",
    "fone",
    "contato",
    "numero",
    "wa",
    "wpp",
    "cell",
  ];
  const secondaryPhoneKeywords = [
    "telefone2",
    "telefonefixo",
    "fixo",
    "tel2",
    "cel2",
    "outrotelefone",
    "phone2",
    "workphone",
    "comercial",
    "residencial",
  ];
  const emailKeywords = ["email", "e-mail", "mail", "correio", "eletronico"];
  const companyKeywords = [
    "empresa",
    "organizacao",
    "company",
    "organization",
    "firma",
    "corporacao",
    "loja",
    "estabelecimento",
  ];
  const jobTitleKeywords = [
    "cargo",
    "funcao",
    "profissao",
    "jobtitle",
    "position",
    "role",
    "titulo",
  ];
  const notesKeywords = [
    "observacao",
    "observacoes",
    "obs",
    "nota",
    "notas",
    "notes",
    "detalhes",
    "comentario",
    "comentarios",
    "mensagem",
    "descricao",
  ];
  const groupKeywords = [
    "grupo",
    "tag",
    "etiqueta",
    "categoria",
    "status",
    "segmento",
    "classificacao",
    "origem",
  ];

  for (const header of headers) {
    const norm = normalize(header);

    // Check Phone 2
    if (!mapping.secondaryPhone && secondaryPhoneKeywords.some((k) => norm.includes(k))) {
      mapping.secondaryPhone = header;
      continue;
    }

    // Check Phone 1
    if (!mapping.phone && phoneKeywords.some((k) => norm.includes(k))) {
      mapping.phone = header;
      continue;
    }

    // Check Name
    if (!mapping.name && nameKeywords.some((k) => norm.includes(k))) {
      mapping.name = header;
      continue;
    }

    // Check Email
    if (!mapping.email && emailKeywords.some((k) => norm.includes(k))) {
      mapping.email = header;
      continue;
    }

    // Check Company
    if (!mapping.company && companyKeywords.some((k) => norm.includes(k))) {
      mapping.company = header;
      continue;
    }

    // Check Job Title
    if (!mapping.jobTitle && jobTitleKeywords.some((k) => norm.includes(k))) {
      mapping.jobTitle = header;
      continue;
    }

    // Check Notes
    if (!mapping.notes && notesKeywords.some((k) => norm.includes(k))) {
      mapping.notes = header;
      continue;
    }

    // Check Group
    if (!mapping.groupOrTag && groupKeywords.some((k) => norm.includes(k))) {
      mapping.groupOrTag = header;
      continue;
    }
  }

  // Fallback: If phone is not mapped, inspect sample rows values for digits looking like phone
  if (!mapping.phone && sampleRows.length > 0) {
    for (const header of headers) {
      if (header === mapping.name || header === mapping.email) continue;
      const matchCount = sampleRows.filter((r) => {
        const val = String(r[header] || "").replace(/\D/g, "");
        return val.length >= 8 && val.length <= 14;
      }).length;

      if (matchCount / sampleRows.length >= 0.5) {
        mapping.phone = header;
        break;
      }
    }
  }

  // Fallback: If name is not mapped, pick the first text column with length > 2
  if (!mapping.name && headers.length > 0) {
    for (const header of headers) {
      if (header !== mapping.phone && header !== mapping.email) {
        mapping.name = header;
        break;
      }
    }
  }

  return mapping;
}

/**
 * Parse an uploaded file (ArrayBuffer or text) into RawSheetData
 */
export async function parseSpreadsheetFile(
  file: File
): Promise<RawSheetData> {
  const fileName = file.name;
  const ext = fileName.split(".").pop()?.toLowerCase();

  if (ext === "csv" || ext === "tsv" || ext === "txt") {
    const text = await file.text();
    return parseDelimitedText(text, fileName);
  }

  // Excel (.xlsx, .xls)
  const arrayBuffer = await file.arrayBuffer();
  const workbook = XLSX.read(arrayBuffer, { type: "array" });
  const sheetNames = workbook.SheetNames;
  const selectedSheet = sheetNames[0] || "Planilha1";
  const worksheet = workbook.Sheets[selectedSheet];
  const jsonData = XLSX.utils.sheet_to_json<Record<string, any>>(worksheet, {
    defval: "",
  });

  const headers = jsonData.length > 0 ? Object.keys(jsonData[0]) : [];

  return {
    fileName,
    sheetNames,
    selectedSheet,
    headers,
    rows: jsonData,
  };
}

/**
 * Change active sheet in an Excel workbook
 */
export function switchExcelSheet(
  workbook: XLSX.WorkBook,
  sheetName: string,
  fileName: string
): RawSheetData {
  const worksheet = workbook.Sheets[sheetName];
  const jsonData = XLSX.utils.sheet_to_json<Record<string, any>>(worksheet, {
    defval: "",
  });
  const headers = jsonData.length > 0 ? Object.keys(jsonData[0]) : [];

  return {
    fileName,
    sheetNames: workbook.SheetNames,
    selectedSheet: sheetName,
    headers,
    rows: jsonData,
  };
}

/**
 * Parse CSV / TSV text or pasted data
 */
export function parseDelimitedText(
  text: string,
  fileName: string = "colado_area_transferencia.csv"
): RawSheetData {
  const parsed = Papa.parse<Record<string, any>>(text.trim(), {
    header: true,
    skipEmptyLines: true,
    dynamicTyping: false,
  });

  const headers = parsed.meta.fields || [];
  const rows = parsed.data || [];

  return {
    fileName,
    sheetNames: ["Planilha1"],
    selectedSheet: "Planilha1",
    headers,
    rows,
  };
}

/**
 * Process raw rows with mapping and formatting options into normalized contacts
 */
export function processContacts(
  rawRows: Record<string, any>[],
  mapping: ColumnMapping,
  options: ContactFormattingOptions
): {
  contacts: ProcessedContact[];
  stats: ContactStats;
} {
  const contacts: ProcessedContact[] = [];
  const seenPhones = new Set<string>();
  const seenEmails = new Set<string>();

  let validPhones = 0;
  let invalidPhones = 0;
  let mobilePhones = 0;
  let landlinePhones = 0;
  let withEmail = 0;
  let duplicates = 0;

  for (let i = 0; i < rawRows.length; i++) {
    const row = rawRows[i];
    let rawName = mapping.name ? String(row[mapping.name] || "").trim() : "";
    const rawPhone = mapping.phone ? row[mapping.phone] : "";
    const rawSecondaryPhone = mapping.secondaryPhone
      ? row[mapping.secondaryPhone]
      : "";
    const rawEmail = mapping.email ? String(row[mapping.email] || "").trim() : "";
    const company = mapping.company
      ? String(row[mapping.company] || "").trim()
      : "";
    const jobTitle = mapping.jobTitle
      ? String(row[mapping.jobTitle] || "").trim()
      : "";
    const notes = mapping.notes ? String(row[mapping.notes] || "").trim() : "";
    const groupOrTag = mapping.groupOrTag
      ? String(row[mapping.groupOrTag] || "").trim()
      : "";

    // Clean Phone
    const { formattedPhone, isValid: hasValidPhone, type: phoneType } =
      cleanPhoneNumber(rawPhone, options);

    // Clean Secondary Phone
    const secondaryClean = rawSecondaryPhone
      ? cleanPhoneNumber(rawSecondaryPhone, options).formattedPhone
      : undefined;

    // Clean Email
    const hasValidEmail = isValidEmail(rawEmail);

    // Clean Name
    if (options.nameCapitalize && rawName) {
      rawName = toTitleCase(rawName);
    }
    if (options.namePrefix) {
      rawName = `${options.namePrefix}${rawName}`;
    }
    if (options.nameSuffix) {
      rawName = `${rawName}${options.nameSuffix}`;
    }

    // Default name if blank
    if (!rawName) {
      rawName = formattedPhone
        ? `Contato ${formattedPhone}`
        : `Contato #${i + 1}`;
    }

    // Check Duplicates
    let isDuplicate = false;
    const phoneKey = formattedPhone.replace(/\D/g, "");
    if (phoneKey && seenPhones.has(phoneKey)) {
      isDuplicate = true;
      duplicates++;
    } else if (phoneKey) {
      seenPhones.add(phoneKey);
    }

    if (rawEmail && seenEmails.has(rawEmail.toLowerCase())) {
      if (!isDuplicate) {
        isDuplicate = true;
        duplicates++;
      }
    } else if (rawEmail) {
      seenEmails.add(rawEmail.toLowerCase());
    }

    // Update counters
    if (hasValidPhone) {
      validPhones++;
      if (phoneType === "mobile") mobilePhones++;
      else if (phoneType === "landline") landlinePhones++;
    } else {
      invalidPhones++;
    }

    if (hasValidEmail) {
      withEmail++;
    }

    // Skip duplicate if option is set
    if (options.removeDuplicates && isDuplicate) {
      continue;
    }

    // Skip invalid phone if option is set
    if (options.filterInvalidPhones && !hasValidPhone) {
      continue;
    }

    contacts.push({
      id: `contact-${i}-${Date.now()}`,
      originalRowIndex: i,
      fullName: rawName,
      originalPhone: String(rawPhone || ""),
      formattedPhone,
      hasValidPhone,
      phoneType,
      secondaryPhone: secondaryClean,
      email: rawEmail || undefined,
      hasValidEmail,
      company: company || undefined,
      jobTitle: jobTitle || undefined,
      notes: notes || undefined,
      groupOrTag: groupOrTag || undefined,
      isDuplicate,
      originalData: row,
    });
  }

  const stats: ContactStats = {
    totalRows: rawRows.length,
    validPhones,
    invalidPhones,
    mobilePhones,
    landlinePhones,
    withEmail,
    duplicates,
    readyToExport: contacts.length,
  };

  return { contacts, stats };
}

/**
 * Generate vCard (.vcf) v3.0 / v4.0 formatted text string
 */
export function generateVCardString(
  contacts: ProcessedContact[],
  version: "3.0" | "4.0" = "3.0"
): string {
  const lines: string[] = [];

  for (const c of contacts) {
    lines.push("BEGIN:VCARD");
    lines.push(`VERSION:${version}`);

    // Full Name (FN) and Structured Name (N)
    const escapedName = (c.fullName || "").replace(/;/g, "\\;");
    lines.push(`FN;CHARSET=UTF-8:${escapedName}`);
    lines.push(`N;CHARSET=UTF-8:${escapedName};;;;`);

    // Primary Phone
    if (c.formattedPhone) {
      const type =
        c.phoneType === "mobile"
          ? "CELL;TYPE=VOICE;TYPE=PREF"
          : c.phoneType === "landline"
          ? "WORK;TYPE=VOICE"
          : "CELL;TYPE=VOICE";
      lines.push(`TEL;TYPE=${type}:${c.formattedPhone}`);
    }

    // Secondary Phone
    if (c.secondaryPhone) {
      lines.push(`TEL;TYPE=WORK;TYPE=VOICE:${c.secondaryPhone}`);
    }

    // Email
    if (c.email) {
      lines.push(`EMAIL;TYPE=INTERNET;TYPE=HOME:${c.email}`);
    }

    // Organization / Company
    if (c.company) {
      lines.push(`ORG;CHARSET=UTF-8:${c.company.replace(/;/g, "\\;")}`);
    }

    // Job Title
    if (c.jobTitle) {
      lines.push(`TITLE;CHARSET=UTF-8:${c.jobTitle.replace(/;/g, "\\;")}`);
    }

    // Categories / Tags
    if (c.groupOrTag) {
      lines.push(`CATEGORIES:${c.groupOrTag.replace(/;/g, "\\;")}`);
    }

    // Notes
    if (c.notes) {
      // Escape newlines in notes for vCard
      const escapedNotes = c.notes.replace(/\r?\n/g, "\\n").replace(/;/g, "\\;");
      lines.push(`NOTE;CHARSET=UTF-8:${escapedNotes}`);
    }

    lines.push("END:VCARD");
  }

  return lines.join("\r\n");
}

/**
 * Generate Google Contacts compatible CSV string
 */
export function generateGoogleContactsCSV(
  contacts: ProcessedContact[]
): string {
  const headers = [
    "Name",
    "Given Name",
    "Family Name",
    "Group Membership",
    "E-mail 1 - Type",
    "E-mail 1 - Value",
    "Phone 1 - Type",
    "Phone 1 - Value",
    "Phone 2 - Type",
    "Phone 2 - Value",
    "Organization 1 - Name",
    "Organization 1 - Title",
    "Notes",
  ];

  const rows = contacts.map((c) => {
    const parts = c.fullName.split(" ");
    const firstName = parts[0] || "";
    const lastName = parts.slice(1).join(" ") || "";

    return [
      c.fullName,
      firstName,
      lastName,
      c.groupOrTag || "* myContacts",
      c.email ? "Home" : "",
      c.email || "",
      c.formattedPhone ? (c.phoneType === "mobile" ? "Mobile" : "Work") : "",
      c.formattedPhone || "",
      c.secondaryPhone ? "Work" : "",
      c.secondaryPhone || "",
      c.company || "",
      c.jobTitle || "",
      c.notes || "",
    ];
  });

  const csv = Papa.unparse({
    fields: headers,
    data: rows,
  });

  // UTF-8 BOM for Excel / Google compatibility
  return "\uFEFF" + csv;
}

/**
 * Generate Clean CSV string
 */
export function generateCleanCSV(contacts: ProcessedContact[]): string {
  const headers = [
    "Nome",
    "Telefone",
    "Telefone Secundário",
    "Email",
    "Empresa",
    "Cargo",
    "Etiqueta/Grupo",
    "Observações",
    "Tipo Telefone",
  ];

  const rows = contacts.map((c) => [
    c.fullName,
    c.formattedPhone,
    c.secondaryPhone || "",
    c.email || "",
    c.company || "",
    c.jobTitle || "",
    c.groupOrTag || "",
    c.notes || "",
    c.phoneType === "mobile"
      ? "Celular"
      : c.phoneType === "landline"
      ? "Fixo"
      : "Outro",
  ]);

  const csv = Papa.unparse({
    fields: headers,
    data: rows,
  });

  return "\uFEFF" + csv;
}

/**
 * Generate WhatsApp Numbers TXT List (clean numbers list or name + number)
 */
export function generateWhatsAppListTXT(
  contacts: ProcessedContact[],
  includeNames: boolean = false
): string {
  return contacts
    .filter((c) => c.formattedPhone)
    .map((c) => {
      const cleanNum = c.formattedPhone.replace(/\D/g, "");
      return includeNames ? `${c.fullName},${cleanNum}` : cleanNum;
    })
    .join("\r\n");
}

/**
 * Generate Clean Excel Workbook (.xlsx)
 */
export function generateExcelWorkbook(
  contacts: ProcessedContact[]
): Uint8Array {
  const data = contacts.map((c) => ({
    Nome: c.fullName,
    Telefone: c.formattedPhone,
    "Telefone Secundário": c.secondaryPhone || "",
    Email: c.email || "",
    Empresa: c.company || "",
    Cargo: c.jobTitle || "",
    "Grupo / Tag": c.groupOrTag || "",
    Observações: c.notes || "",
    "Tipo de Linha":
      c.phoneType === "mobile"
        ? "Celular / WhatsApp"
        : c.phoneType === "landline"
        ? "Fixo"
        : "Outro",
  }));

  const worksheet = XLSX.utils.json_to_sheet(data);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Contatos Limpos");

  const wbout = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
  return new Uint8Array(wbout);
}

/**
 * Download a file in browser
 */
export function triggerFileDownload(
  blob: Blob,
  filename: string
) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Sample dataset for 1-click test
 */
export const SAMPLE_CONTACTS_SPREADSHEET: RawSheetData = {
  fileName: "exemplo_leads_clientes.xlsx",
  sheetNames: ["Clientes e Leads 2026", "Fornecedores"],
  selectedSheet: "Clientes e Leads 2026",
  headers: [
    "Nome Completo",
    "WhatsApp / Celular",
    "Telefone Fixo",
    "E-mail",
    "Empresa",
    "Cargo",
    "Etiqueta",
    "Observações",
  ],
  rows: [
    {
      "Nome Completo": "MARCOS SILVA PEREIRA",
      "WhatsApp / Celular": "11998765432",
      "Telefone Fixo": "1132221100",
      "E-mail": "marcos.pereira@techsolutions.com.br",
      "Empresa": "Tech Solutions Brasil",
      "Cargo": "Diretor Comercial",
      "Etiqueta": "VIP",
      "Observações": "Interessado na proposta Enterprise. Retornar na terça.",
    },
    {
      "Nome Completo": "ana claudia de souza",
      "WhatsApp / Celular": "(21) 98765-1234",
      "Telefone Fixo": "",
      "E-mail": "ana.souza@agenciadigital.com",
      "Empresa": "Agência Criativa",
      "Cargo": "Gerente de Marketing",
      "Etiqueta": "Lead Quente",
      "Observações": "Contato vindo pelo Instagram. Pediu catálogo de preços.",
    },
    {
      "Nome Completo": "ROBERTO CARLOS ALVES",
      "WhatsApp / Celular": "5531988887777",
      "Telefone Fixo": "3133334444",
      "E-mail": "roberto.alves@consultoriabh.com.br",
      "Empresa": "Consultoria BH",
      "Cargo": "CEO",
      "Etiqueta": "Cliente Ativo",
      "Observações": "Renovação contratual prevista para próximo mês.",
    },
    {
      "Nome Completo": "Juliana Martins",
      "WhatsApp / Celular": "41 97123-4567",
      "Telefone Fixo": "",
      "E-mail": "juliana@martinsadv.com.br",
      "Empresa": "Martins Advocacia",
      "Cargo": "Sócia Fundadora",
      "Etiqueta": "VIP",
      "Observações": "Reunião de alinhamento agendada.",
    },
    {
      "Nome Completo": "FERNANDO HENRIQUE COSTA",
      "WhatsApp / Celular": "19981239999",
      "Telefone Fixo": "",
      "E-mail": "fernando@logisticaexpress.com",
      "Empresa": "Logística Express",
      "Cargo": "Coordenador de Frotas",
      "Etiqueta": "Prospecção",
      "Observações": "Precisa de cotação para 50 veículos.",
    },
    {
      "Nome Completo": "Beatriz Lima e Santos",
      "WhatsApp / Celular": "71 98877-6655",
      "Telefone Fixo": "",
      "E-mail": "beatriz.santos@salvadortour.com.br",
      "Empresa": "Salvador Tour Viagens",
      "Cargo": "Gerente Geral",
      "Etiqueta": "Cliente Ativo",
      "Observações": "Parceiro de eventos corporativos.",
    },
    {
      "Nome Completo": "LUCAS GABRIEL OLIVEIRA",
      "WhatsApp / Celular": "61992223344",
      "Telefone Fixo": "6130304040",
      "E-mail": "lucas.oliveira@inovabsb.com.br",
      "Empresa": "Inova BSB Tecnologia",
      "Cargo": "CTO",
      "Etiqueta": "Lead Quente",
      "Observações": "Avaliou demo e adorou a velocidade do sistema.",
    },
    {
      "Nome Completo": "CAMILA RODRIGUES",
      "WhatsApp / Celular": "85996655443",
      "Telefone Fixo": "",
      "E-mail": "camila.rodrigues@nordestecommerce.com",
      "Empresa": "Nordeste E-commerce",
      "Cargo": "Head de Vendas",
      "Etiqueta": "VIP",
      "Observações": "Pediu integração com WhatsApp API.",
    },
  ],
};
