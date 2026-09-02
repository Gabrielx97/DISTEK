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
  Zap,
  Flame,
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
  const [batchSize, setBatchSize] = useState<string>("0");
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
      let part = 1;
      for (let i = 0; i < contacts.length; i += batch) {
        const chunk = contacts.slice(i, i + batch);
        const vcfText = generateVCardString(chunk, "3.0");
        const blob = new Blob([vcfText], {
          type: "text/vcard;charset=utf-8",
        });
        triggerFileDownload(blob, `${baseFileName}_lote_${part}.vcf`);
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

  // 4. Export TXT WhatsApp numbers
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
    toast.success(`${contacts.length} números copiados com DDI para a área de transferência!`);
    setTimeout(() => setCopiedTxt(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-foreground font-mono flex items-center gap-2">
            <Download className="h-4 w-4 text-emerald-400" />
            CENTRAL DE EXPORTAÇÃO
          </h3>
          <p className="text-xs text-muted-foreground">
            Selecione o formato de saída para celular, WhatsApp, Google Contatos ou CRM
          </p>
        </div>

        {/* Batch split option */}
        <div className="flex items-center gap-2 font-mono">
          <Label className="text-xs text-muted-foreground whitespace-nowrap">
            DIVIDIR EM LOTES:
          </Label>
          <Select value={batchSize} onValueChange={setBatchSize}>
            <SelectTrigger className="w-[180px] text-xs font-mono bg-slate-900 border-border/60">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-slate-950 border-emerald-500/30 font-mono text-xs">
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
        <div className="relative group rounded-3xl border-2 border-emerald-500/50 bg-gradient-to-b from-emerald-950/40 via-slate-950 to-slate-950 p-5 shadow-[0_0_30px_rgba(16,185,129,0.15)] hover:shadow-[0_0_40px_rgba(16,185,129,0.25)] hover:border-emerald-400 transition-all duration-300 flex flex-col justify-between overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/10 rounded-full blur-2xl pointer-events-none" />

          <div className="space-y-3 relative z-10">
            <div className="flex items-center justify-between">
              <div className="h-11 w-11 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-500 text-slate-950 flex items-center justify-center font-bold shadow-lg shadow-emerald-500/30">
                <Smartphone className="h-6 w-6" />
              </div>
              <Badge className="bg-emerald-500 text-slate-950 text-[10px] font-mono font-bold tracking-wider uppercase">
                ★ RECOMENDADO
              </Badge>
            </div>

            <div>
              <h4 className="font-bold text-base text-foreground font-mono">
                vCard (.VCF 3.0)
              </h4>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                WhatsApp, iPhone (iOS), Android e iCloud. Salva todos os contatos diretamente na agenda do smartphone.
              </p>
            </div>
          </div>

          <div className="pt-4 relative z-10">
            <Button
              onClick={handleExportVCard}
              className="w-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-lg shadow-emerald-500/20 font-mono font-bold text-xs h-10 rounded-xl"
            >
              <Download className="mr-2 h-4 w-4" />
              BAIXAR VCARD (.VCF)
            </Button>
          </div>
        </div>

        {/* 2. Google Contacts CSV */}
        <div className="rounded-3xl border border-cyan-500/30 bg-gradient-to-b from-cyan-950/20 via-slate-950 to-slate-950 p-5 shadow-sm hover:shadow-[0_0_30px_rgba(6,182,212,0.15)] hover:border-cyan-400 transition-all duration-300 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="h-11 w-11 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 flex items-center justify-center shadow-md">
                <Share2 className="h-6 w-6" />
              </div>
              <Badge variant="outline" className="text-[10px] font-mono border-cyan-500/40 text-cyan-400">
                GOOGLE CLOUD
              </Badge>
            </div>

            <div>
              <h4 className="font-bold text-base text-foreground font-mono">
                Google Contatos (CSV)
              </h4>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                Formato oficial Google para importar em <strong>contacts.google.com</strong> e sincronizar com o Gmail e celulares Android.
              </p>
            </div>
          </div>

          <div className="pt-4">
            <Button
              variant="outline"
              onClick={handleExportGoogleContacts}
              className="w-full border-cyan-500/30 hover:border-cyan-400 hover:bg-cyan-500/10 text-cyan-300 font-mono font-bold text-xs h-10 rounded-xl"
            >
              <Download className="mr-2 h-4 w-4 text-cyan-400" />
              BAIXAR CSV GOOGLE
            </Button>
          </div>
        </div>

        {/* 3. Excel (.xlsx) */}
        <div className="rounded-3xl border border-teal-500/30 bg-gradient-to-b from-teal-950/20 via-slate-950 to-slate-950 p-5 shadow-sm hover:shadow-[0_0_30px_rgba(20,184,166,0.15)] hover:border-teal-400 transition-all duration-300 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="h-11 w-11 rounded-2xl bg-teal-500/10 border border-teal-500/30 text-teal-400 flex items-center justify-center shadow-md">
                <FileSpreadsheet className="h-6 w-6" />
              </div>
              <Badge variant="outline" className="text-[10px] font-mono border-teal-500/40 text-teal-400">
                PLANILHA EXCEL
              </Badge>
            </div>

            <div>
              <h4 className="font-bold text-base text-foreground font-mono">
                Excel Limpo (.XLSX)
              </h4>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                Tabela tratada e padronizada com DDI (+55), nomes em Title Case e colunas organizadas.
              </p>
            </div>
          </div>

          <div className="pt-4">
            <Button
              variant="outline"
              onClick={handleExportExcel}
              className="w-full border-teal-500/30 hover:border-teal-400 hover:bg-teal-500/10 text-teal-300 font-mono font-bold text-xs h-10 rounded-xl"
            >
              <Download className="mr-2 h-4 w-4 text-teal-400" />
              BAIXAR EXCEL (.XLSX)
            </Button>
          </div>
        </div>

        {/* 4. WhatsApp TXT / List */}
        <div className="rounded-3xl border border-purple-500/30 bg-gradient-to-b from-purple-950/20 via-slate-950 to-slate-950 p-5 shadow-sm hover:shadow-[0_0_30px_rgba(168,85,247,0.15)] hover:border-purple-400 transition-all duration-300 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="h-11 w-11 rounded-2xl bg-purple-500/10 border border-purple-500/30 text-purple-400 flex items-center justify-center shadow-md">
                <FileText className="h-6 w-6" />
              </div>
              <Badge variant="outline" className="text-[10px] font-mono border-purple-500/40 text-purple-400">
                STREAM TXT
              </Badge>
            </div>

            <div>
              <h4 className="font-bold text-base text-foreground font-mono">
                Lista de Números (TXT)
              </h4>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                Lista purificada de números com DDI para automações, disparadores e listas de transmissão.
              </p>
            </div>
          </div>

          <div className="pt-4 flex items-center gap-2">
            <Button
              variant="outline"
              onClick={() => handleExportTXT(false)}
              className="flex-1 border-purple-500/30 hover:border-purple-400 hover:bg-purple-500/10 text-purple-300 font-mono font-bold text-xs h-10 rounded-xl"
            >
              <Download className="mr-1.5 h-4 w-4 text-purple-400" />
              BAIXAR .TXT
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={handleCopyNumbers}
              className="h-10 w-10 border-purple-500/30 hover:border-purple-400 hover:bg-purple-500/10 rounded-xl"
              title="Copiar todos os números"
            >
              {copiedTxt ? (
                <Check className="h-4 w-4 text-emerald-400" />
              ) : (
                <Copy className="h-4 w-4 text-purple-400" />
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
