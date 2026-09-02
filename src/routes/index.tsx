import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import {
  FileSpreadsheet,
  CheckCircle2,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  Zap,
  Smartphone,
  Download,
  Settings2,
  Eye,
  RefreshCw,
  Cpu,
  Terminal,
  Activity,
  Boxes,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "sonner";

import { Header } from "@/components/contacts/Header";
import { FileUploadZone } from "@/components/contacts/FileUploadZone";
import { ColumnMappingStep } from "@/components/contacts/ColumnMappingStep";
import { ContactSettingsStep } from "@/components/contacts/ContactSettingsStep";
import { ContactStatsBar } from "@/components/contacts/ContactStatsBar";
import { ContactPreviewTable } from "@/components/contacts/ContactPreviewTable";
import { ExportSection } from "@/components/contacts/ExportSection";

import {
  autoDetectColumns,
  processContacts,
  defaultFormattingOptions,
} from "@/lib/contact-parser";
import type {
  RawSheetData,
  ColumnMapping,
  ContactFormattingOptions,
} from "@/lib/types";

export const Route = createFileRoute("/")({
  component: IndexPage,
});

function IndexPage() {
  const [sheetData, setSheetData] = useState<RawSheetData | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>({
    name: "",
    phone: "",
    secondaryPhone: "",
    email: "",
    company: "",
    jobTitle: "",
    notes: "",
    groupOrTag: "",
  });
  const [options, setOptions] = useState<ContactFormattingOptions>(
    defaultFormattingOptions
  );
  const [activeTab, setActiveTab] = useState<string>("export");

  // When sheet data changes, run auto-detection
  const handleDataLoaded = (data: RawSheetData) => {
    setSheetData(data);
    const detected = autoDetectColumns(data.headers, data.rows.slice(0, 15));
    setMapping(detected);
    setActiveTab("export");
  };

  const handleReset = () => {
    setSheetData(null);
    setMapping({
      name: "",
      phone: "",
      secondaryPhone: "",
      email: "",
      company: "",
      jobTitle: "",
      notes: "",
      groupOrTag: "",
    });
    toast.info("Pronto para decodificar uma nova planilha!");
  };

  // Re-process contacts whenever sheetData, mapping, or formatting options change
  const { contacts, stats } = useMemo(() => {
    if (!sheetData || sheetData.rows.length === 0) {
      return {
        contacts: [],
        stats: {
          totalRows: 0,
          validPhones: 0,
          invalidPhones: 0,
          mobilePhones: 0,
          landlinePhones: 0,
          withEmail: 0,
          duplicates: 0,
          readyToExport: 0,
        },
      };
    }
    return processContacts(sheetData.rows, mapping, options);
  }, [sheetData, mapping, options]);

  return (
    <div className="min-h-screen bg-slate-950 text-foreground flex flex-col relative overflow-hidden cyber-grid">
      {/* Ambient Neon Glow Orbs in Background */}
      <div className="absolute top-0 left-1/4 w-[600px] h-[400px] bg-emerald-500/10 rounded-full blur-[140px] pointer-events-none animate-pulse-glow" />
      <div className="absolute top-1/3 right-1/4 w-[500px] h-[400px] bg-cyan-500/10 rounded-full blur-[140px] pointer-events-none animate-pulse-glow" />
      <div className="absolute bottom-10 left-1/3 w-[600px] h-[350px] bg-purple-500/10 rounded-full blur-[160px] pointer-events-none" />

      {/* Top Futuristic Header */}
      <Header onReset={handleReset} hasData={Boolean(sheetData)} />

      <main className="flex-1 container mx-auto max-w-7xl px-4 sm:px-6 py-8 sm:py-12 space-y-10 relative z-10">
        {!sheetData ? (
          /* Initial Futuristic Hero & Upload Section */
          <div className="max-w-4xl mx-auto space-y-10">
            {/* Hero Header */}
            <div className="text-center space-y-4">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-950/60 border border-emerald-500/30 text-emerald-400 text-xs font-mono tracking-wider shadow-[0_0_20px_rgba(16,185,129,0.2)]">
                <Sparkles className="h-3.5 w-3.5 text-emerald-400 animate-spin" style={{ animationDuration: '8s' }} />
                <span>AI CONTACT SYNCHRONIZER // V2.6 PRO</span>
              </div>

              <h2 className="text-3xl sm:text-6xl font-extrabold tracking-tight text-foreground leading-[1.1] font-sans">
                Transforme Planilhas em{" "}
                <span className="bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-400 bg-clip-text text-transparent drop-shadow-[0_0_35px_rgba(16,185,129,0.4)]">
                  Contatos no Celular
                </span>
              </h2>

              <p className="text-sm sm:text-base text-muted-foreground max-w-2xl mx-auto leading-relaxed">
                Carregue matrizes <strong>Excel (.xlsx)</strong> ou <strong>CSV</strong>, sanitize números com DDI (+55), remova duplicados e gere arquivos <strong>vCard (.vcf 3.0)</strong>, <strong>Google Contatos</strong> e <strong>WhatsApp</strong> em milissegundos.
              </p>

              {/* Futuristic Security & Compatibility Tags */}
              <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6 pt-2 text-xs font-mono text-muted-foreground">
                <div className="flex items-center gap-2 px-3 py-1 rounded-lg bg-slate-900/60 border border-emerald-500/20 text-emerald-300">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  <span>100% LOCAL & SEGURO</span>
                </div>
                <div className="flex items-center gap-2 px-3 py-1 rounded-lg bg-slate-900/60 border border-cyan-500/20 text-cyan-300">
                  <Smartphone className="h-4 w-4 text-cyan-400" />
                  <span>WHATSAPP / IOS / ANDROID</span>
                </div>
                <div className="flex items-center gap-2 px-3 py-1 rounded-lg bg-slate-900/60 border border-purple-500/20 text-purple-300">
                  <Zap className="h-4 w-4 text-purple-400" />
                  <span>PROCESSAMENTO INSTANTÂNEO</span>
                </div>
              </div>
            </div>

            {/* Upload Zone Component */}
            <FileUploadZone onDataLoaded={handleDataLoaded} />

            {/* Holographic Steps Overview */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 font-mono">
              <div className="rounded-3xl border border-emerald-500/20 bg-slate-950/70 p-5 text-left space-y-2 backdrop-blur-xl relative overflow-hidden group hover:border-emerald-500/50 transition-all">
                <div className="h-9 w-9 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-bold text-xs shadow-[0_0_15px_rgba(16,185,129,0.2)]">
                  01
                </div>
                <h4 className="font-bold text-sm text-foreground">
                  IMPORTAÇÃO DA PLANILHA
                </h4>
                <p className="text-xs text-muted-foreground font-sans leading-relaxed">
                  Arraste seu arquivo Excel (.xlsx, .xls) ou CSV com nomes e números de telefone.
                </p>
              </div>

              <div className="rounded-3xl border border-cyan-500/20 bg-slate-950/70 p-5 text-left space-y-2 backdrop-blur-xl relative overflow-hidden group hover:border-cyan-500/50 transition-all">
                <div className="h-9 w-9 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 font-bold text-xs shadow-[0_0_15px_rgba(6,182,212,0.2)]">
                  02
                </div>
                <h4 className="font-bold text-sm text-foreground">
                  DECODIFICAÇÃO DE COLUNAS
                </h4>
                <p className="text-xs text-muted-foreground font-sans leading-relaxed">
                  Mapeamento automático de Nome, Telefone, WhatsApp, E-mail e Empresa.
                </p>
              </div>

              <div className="rounded-3xl border border-purple-500/20 bg-slate-950/70 p-5 text-left space-y-2 backdrop-blur-xl relative overflow-hidden group hover:border-purple-500/50 transition-all">
                <div className="h-9 w-9 rounded-xl bg-purple-500/10 border border-purple-500/30 flex items-center justify-center text-purple-400 font-bold text-xs shadow-[0_0_15px_rgba(168,85,247,0.2)]">
                  03
                </div>
                <h4 className="font-bold text-sm text-foreground">
                  EXPORTAÇÃO VCARD & GOOGLE
                </h4>
                <p className="text-xs text-muted-foreground font-sans leading-relaxed">
                  Baixe o vCard (.vcf) ou CSV Google e sincronize todos os contatos no celular em segundos.
                </p>
              </div>
            </div>
          </div>
        ) : (
          /* Active Futuristic Workspace with Loaded Data */
          <div className="space-y-6">
            {/* Top Loaded File Cyber Card */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-5 rounded-3xl border border-emerald-500/40 bg-slate-950/90 backdrop-blur-2xl shadow-[0_0_30px_rgba(16,185,129,0.15)] relative overflow-hidden">
              <div className="absolute top-0 right-0 w-64 h-32 bg-emerald-500/5 rounded-full blur-3xl pointer-events-none" />

              <div className="flex items-center gap-4 relative z-10">
                <div className="h-12 w-12 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-500 text-slate-950 flex items-center justify-center shadow-lg shadow-emerald-500/30 shrink-0 font-bold">
                  <FileSpreadsheet className="h-6 w-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-bold text-foreground font-mono">
                      {sheetData.fileName}
                    </h3>
                    <Badge className="bg-emerald-500 text-slate-950 text-[10px] font-mono font-bold tracking-widest uppercase">
                      ● ATIVA
                    </Badge>
                  </div>
                  <p className="text-xs font-mono text-muted-foreground mt-0.5">
                    {sheetData.rows.length} REGISTROS CARREGADOS • ABA:{" "}
                    <strong className="text-emerald-400">{sheetData.selectedSheet}</strong>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 self-end sm:self-auto relative z-10">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleReset}
                  className="text-xs font-mono gap-1.5 border-emerald-500/30 hover:border-emerald-400 bg-slate-900 rounded-xl"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-emerald-400" />
                  TROCAR PLANILHA
                </Button>
              </div>
            </div>

            {/* Statistics Bar */}
            <ContactStatsBar stats={stats} />

            {/* Main Tabs Area */}
            <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
              <TabsList className="grid w-full grid-cols-4 max-w-2xl h-12 p-1.5 bg-slate-900/90 border border-emerald-500/20 rounded-2xl backdrop-blur-xl">
                <TabsTrigger
                  value="export"
                  className="text-xs font-mono font-bold gap-1.5 rounded-xl data-[state=active]:bg-emerald-500 data-[state=active]:text-slate-950 data-[state=active]:shadow-lg data-[state=active]:shadow-emerald-500/20 transition-all"
                >
                  <Download className="h-3.5 w-3.5" />
                  EXPORTAR
                </TabsTrigger>
                <TabsTrigger
                  value="preview"
                  className="text-xs font-mono font-bold gap-1.5 rounded-xl data-[state=active]:bg-slate-800 data-[state=active]:text-emerald-400 transition-all"
                >
                  <Eye className="h-3.5 w-3.5" />
                  TABELA ({contacts.length})
                </TabsTrigger>
                <TabsTrigger
                  value="mapping"
                  className="text-xs font-mono font-bold gap-1.5 rounded-xl data-[state=active]:bg-slate-800 data-[state=active]:text-emerald-400 transition-all"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  COLUNAS
                </TabsTrigger>
                <TabsTrigger
                  value="settings"
                  className="text-xs font-mono font-bold gap-1.5 rounded-xl data-[state=active]:bg-slate-800 data-[state=active]:text-emerald-400 transition-all"
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  REGRAS
                </TabsTrigger>
              </TabsList>

              {/* Tab 1: Export Options */}
              <TabsContent value="export" className="space-y-6">
                <ExportSection
                  contacts={contacts}
                  fileName={sheetData.fileName}
                />

                {/* Quick preview card below exports */}
                <Card className="rounded-3xl border border-emerald-500/20 bg-slate-950/80 backdrop-blur-xl shadow-xl">
                  <CardContent className="p-6 space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-bold text-foreground font-mono flex items-center gap-2">
                        <Eye className="h-4 w-4 text-emerald-400" />
                        PRÉVIA DOS PRIMEIROS CONTATOS
                      </h4>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setActiveTab("preview")}
                        className="text-xs font-mono text-emerald-400 hover:text-emerald-300 gap-1"
                      >
                        VER TODOS OS {contacts.length} REGISTROS
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </div>

                    <ContactPreviewTable contacts={contacts.slice(0, 5)} />
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Tab 2: Full Preview Table */}
              <TabsContent value="preview" className="space-y-4">
                <ContactPreviewTable contacts={contacts} />
              </TabsContent>

              {/* Tab 3: Column Mapping */}
              <TabsContent value="mapping" className="space-y-4">
                <ColumnMappingStep
                  sheetData={sheetData}
                  mapping={mapping}
                  onMappingChange={setMapping}
                />
              </TabsContent>

              {/* Tab 4: Formatting Rules & Settings */}
              <TabsContent value="settings" className="space-y-4">
                <ContactSettingsStep
                  options={options}
                  onOptionsChange={setOptions}
                />
              </TabsContent>
            </Tabs>
          </div>
        )}
      </main>

      {/* Futuristic Footer */}
      <footer className="border-t border-emerald-500/20 py-6 bg-slate-950/90 text-center text-xs font-mono text-muted-foreground mt-auto relative z-10 backdrop-blur-xl">
        <div className="container mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3 max-w-7xl">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping inline-block" />
            <span className="text-emerald-400 font-semibold">CONTACT.OS PRO</span> • PROCESSAMENTO HOLOGRÁFICO SEGURO
          </div>
          <div className="text-[11px] text-muted-foreground">
            COMPATÍVEL: VCARD 3.0 • GOOGLE CONTACTS CSV • EXCEL XLSX • WHATSAPP STREAM
          </div>
        </div>
      </footer>
    </div>
  );
}
