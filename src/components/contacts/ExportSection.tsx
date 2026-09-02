import { useState } from "react";
import {
  Download,
  Smartphone,
  FileSpreadsheet,
  FileText,
  Copy,
  Check,
  Sparkles,
  Layers,
  Share2,
  ExternalLink,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import {
  generateVCardString,
  generateGoogleContactsCSV,
  generateCleanCSV,
  generateWhatsAppListTXT,
  generateExcelWorkbook,
  triggerFileDownload,
} from "@/lib/contact-parser";
import type { ProcessedContact } from "@/lib/types";

interface ExportSectionProps {
  contacts: ProcessedContact[];
  fileName?: string;
}

export function ExportSection({ contacts, fileName = "contatos" }: ExportSectionProps) {
  const [batchSize, setBatchSize] = useState<string>("0"); // 0 = all
  const [copiedTxt, setCopiedTxt] = useState(false);

  const baseFileName = fileName.replace(/\.[^/.]+$/, "");

  // 1. Export vCard (.vcf)
  const handleExportVCard = () => {
    if (contacts.length === 0) {
      toast.error("Nenhum contato disponível para exportar.");
      return;
    }

    const batch = parseInt(batchSize, 10);
    if (batch > 0 && contacts.length > batch) {
      // Split into batches
      let part = 1;
      for (let i = 0; i < contacts.length; i += batch) {
        const chunk = contacts.slice(i, i + batch);
        const vcfText = generateVCardString(chunk, "3.0");
        const blob = new Blob([vcfText], {
          type: "text/vcard;charset=utf-8",
        });
        triggerFileDownload(blob, `${baseFileName}_parte_${part}.vcf`);
        part++;
      }
      toast.success(
        `Gerados ${part - 1} arquivos vCard (.vcf) com lotes de ${batch} contatos!`
      );
    } else {
      const vcfText = generateVCardString(contacts, "3.0");
      const blob = new Blob([vcfText], {
        type: "text/vcard;charset=utf-8",
      });
      triggerFileDownload(blob, `${baseFileName}_contatos.vcf`);
      toast.success(
        `Arquivo vCard com ${contacts.length} contatos baixado com sucesso!`
      );
    }
  };

  // 2. Export Google Contacts CSV
  const handleExportGoogleContacts = () => {
    if (contacts.length === 0) {
      toast.error("Nenhum contato disponível para exportar.");
      return;
    }
    const csv = generateGoogleContactsCSV(contacts);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    triggerFileDownload(blob, `${baseFileName}_google_contacts.csv`);
    toast.success("Arquivo para o Google Contatos baixado com sucesso!");
  };

  // 3. Export Excel (.xlsx)
  const handleExportExcel = () => {
    if (contacts.length === 0) {
      toast.error("Nenhum contato disponível para exportar.");
      return;
    }
    const buffer = generateExcelWorkbook(contacts);
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    triggerFileDownload(blob, `${baseFileName}_limpos.xlsx`);
    toast.success("Planilha Excel (.xlsx) baixada com sucesso!");
  };

  // 4. Export Clean CSV
  const handleExportCSV = () => {
    if (contacts.length === 0) {
      toast.error("Nenhum contato disponível para exportar.");
      return;
    }
    const csv = generateCleanCSV(contacts);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    triggerFileDownload(blob, `${baseFileName}_contatos.csv`);
    toast.success("Arquivo CSV baixado com sucesso!");
  };

  // 5. Export TXT WhatsApp numbers
  const handleExportTXT = (includeNames: boolean = false) => {
    if (contacts.length === 0) {
      toast.error("Nenhum contato disponível para exportar.");
      return;
    }
    const txt = generateWhatsAppListTXT(contacts, includeNames);
    const blob = new Blob([txt], { type: "text/plain;charset=utf-8" });
    triggerFileDownload(
      blob,
      `${baseFileName}_whatsapp_${includeNames ? "nome_numero" : "numeros"}.txt`
    );
    toast.success("Lista de números (.txt) baixada com sucesso!");
  };

  // Copy WhatsApp numbers to clipboard
  const handleCopyNumbers = () => {
    if (contacts.length === 0) {
      toast.error("Nenhum contato disponível.");
      return;
    }
    const txt = generateWhatsAppListTXT(contacts, false);
    navigator.clipboard.writeText(txt);
    setCopiedTxt(true);
    toast.success(`${contacts.length} números copiados para a área de transferência!`);
    setTimeout(() => setCopiedTxt(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-foreground flex items-center gap-2">
            <Download className="h-4 w-4 text-emerald-600" />
            Opções de Exportação
          </h3>
          <p className="text-xs text-muted-foreground">
            Escolha o formato ideal para salvar no celular, WhatsApp, Google Contatos ou CRM
          </p>
        </div>

        {/* Batch split option */}
        <div className="flex items-center gap-2">
          <Label className="text-xs text-muted-foreground whitespace-nowrap">
            Dividir vCard em lotes:
          </Label>
          <Select value={batchSize} onValueChange={setBatchSize}>
            <SelectTrigger className="w-[170px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="0" className="text-xs">
                Arquivo Único (Todos)
              </SelectItem>
              <SelectItem value="250" className="text-xs">
                Lotes de 250 contatos
              </SelectItem>
              <SelectItem value="500" className="text-xs">
                Lotes de 500 contatos
              </SelectItem>
              <SelectItem value="1000" className="text-xs">
                Lotes de 1.000 contatos
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Export Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. vCard (.vcf) */}
        <div className="relative group rounded-2xl border-2 border-emerald-500/40 bg-gradient-to-b from-emerald-50/50 via-card to-card dark:from-emerald-950/20 dark:via-card dark:to-card p-5 shadow-sm hover:shadow-md hover:border-emerald-500 transition-all flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="h-10 w-10 rounded-xl bg-emerald-500 text-white flex items-center justify-center shadow-md shadow-emerald-500/20">
                <Smartphone className="h-5 w-5" />
              </div>
              <Badge className="bg-emerald-600 text-white text-[10px] font-semibold">
                ★ Recomendado
              </Badge>
            </div>

            <div>
              <h4 className="font-bold text-sm text-foreground">
                vCard (.VCF)
              </h4>
              <p className="text-xs text-muted-foreground mt-1">
                WhatsApp, iPhone (iOS), Android, iCloud e Outlook. Salva direto na agenda do celular!
              </p>
            </div>
          </div>

          <div className="pt-4">
            <Button
              onClick={handleExportVCard}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm font-semibold text-xs"
            >
              <Download className="mr-1.5 h-4 w-4" />
              Baixar vCard (.vcf)
            </Button>
          </div>
        </div>

        {/* 2. Google Contacts CSV */}
        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm hover:shadow-md hover:border-blue-400 transition-all flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="h-10 w-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 flex items-center justify-center">
                <Share2 className="h-5 w-5" />
              </div>
              <Badge variant="outline" className="text-[10px] border-blue-200 text-blue-700 dark:text-blue-300">
                Google
              </Badge>
            </div>

            <div>
              <h4 className="font-bold text-sm text-foreground">
                Google Contatos (CSV)
              </h4>
              <p className="text-xs text-muted-foreground mt-1">
                Estrutura oficial compatível para importar em <strong>contacts.google.com</strong> e sincronizar com o Gmail.
              </p>
            </div>
          </div>

          <div className="pt-4">
            <Button
              variant="outline"
              onClick={handleExportGoogleContacts}
              className="w-full border-border hover:border-blue-500 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 text-xs font-semibold"
            >
              <Download className="mr-1.5 h-4 w-4 text-blue-600" />
              Baixar CSV Google
            </Button>
          </div>
        </div>

        {/* 3. Excel (.xlsx) */}
        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm hover:shadow-md hover:border-teal-400 transition-all flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="h-10 w-10 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-600 flex items-center justify-center">
                <FileSpreadsheet className="h-5 w-5" />
              </div>
              <Badge variant="outline" className="text-[10px] border-teal-200 text-teal-700 dark:text-teal-300">
                Excel
              </Badge>
            </div>

            <div>
              <h4 className="font-bold text-sm text-foreground">
                Planilha Excel (.XLSX)
              </h4>
              <p className="text-xs text-muted-foreground mt-1">
                Tabela limpa com todos os telefones formatados, DDI e nomes padronizados em colunas separadas.
              </p>
            </div>
          </div>

          <div className="pt-4 flex flex-col gap-2">
            <Button
              variant="outline"
              onClick={handleExportExcel}
              className="w-full border-border hover:border-teal-500 hover:bg-teal-50/50 dark:hover:bg-teal-950/30 text-xs font-semibold"
            >
              <Download className="mr-1.5 h-4 w-4 text-teal-600" />
              Baixar Excel (.xlsx)
            </Button>
          </div>
        </div>

        {/* 4. WhatsApp TXT / List */}
        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm hover:shadow-md hover:border-purple-400 transition-all flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="h-10 w-10 rounded-xl bg-purple-50 dark:bg-purple-950/50 text-purple-600 flex items-center justify-center">
                <FileText className="h-5 w-5" />
              </div>
              <Badge variant="outline" className="text-[10px] border-purple-200 text-purple-700 dark:text-purple-300">
                Disparadores
              </Badge>
            </div>

            <div>
              <h4 className="font-bold text-sm text-foreground">
                Lista de Telefones (TXT)
              </h4>
              <p className="text-xs text-muted-foreground mt-1">
                Apenas os números limpos com DDI para automação, CRM ou lista de transmissão.
              </p>
            </div>
          </div>

          <div className="pt-4 flex items-center gap-2">
            <Button
              variant="outline"
              onClick={() => handleExportTXT(false)}
              className="flex-1 border-border hover:border-purple-500 hover:bg-purple-50/50 dark:hover:bg-purple-950/30 text-xs font-semibold"
            >
              <Download className="mr-1.5 h-4 w-4 text-purple-600" />
              Baixar .TXT
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={handleCopyNumbers}
              className="h-9 w-9 border-border hover:border-purple-500"
              title="Copiar todos os números"
            >
              {copiedTxt ? (
                <Check className="h-4 w-4 text-emerald-500" />
              ) : (
                <Copy className="h-4 w-4 text-purple-600" />
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
