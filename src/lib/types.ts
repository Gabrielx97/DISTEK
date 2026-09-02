export interface RawSheetData {
  fileName: string;
  sheetNames: string[];
  selectedSheet: string;
  headers: string[];
  rows: Record<string, any>[];
}

export interface ColumnMapping {
  name: string;
  phone: string;
  secondaryPhone?: string;
  email?: string;
  company?: string;
  jobTitle?: string;
  notes?: string;
  groupOrTag?: string;
}

export interface ContactFormattingOptions {
  defaultDDI: string; // e.g. "55"
  defaultDDD: string; // e.g. ""
  autoAddDDI: boolean;
  autoAddNinthDigit: boolean; // For BR 8-digit mobile to 9-digit
  removeDuplicates: boolean;
  nameCapitalize: boolean; // Title case
  namePrefix: string; // e.g. "Cliente - "
  nameSuffix: string; // e.g. " [VIP]"
  filterInvalidPhones: boolean;
  vcardVersion: '3.0' | '4.0';
  batchSize: number; // 0 = all in one file, or e.g. 500
}

export interface ProcessedContact {
  id: string;
  originalRowIndex: number;
  fullName: string;
  originalPhone: string;
  formattedPhone: string;
  hasValidPhone: boolean;
  phoneType: 'mobile' | 'landline' | 'unknown' | 'invalid';
  secondaryPhone?: string;
  email?: string;
  hasValidEmail: boolean;
  company?: string;
  jobTitle?: string;
  notes?: string;
  groupOrTag?: string;
  isDuplicate?: boolean;
  originalData: Record<string, any>;
}

export interface ContactStats {
  totalRows: number;
  validPhones: number;
  invalidPhones: number;
  mobilePhones: number;
  landlinePhones: number;
  withEmail: number;
  duplicates: number;
  readyToExport: number;
}
