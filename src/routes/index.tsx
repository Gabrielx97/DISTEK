import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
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
  HelpCircle,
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
  switchExcelSheet,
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
    toast.info("Pronto para carregar uma nova planilha!");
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
    <div className="min-h-screen bg-gradient-to-b from-background via-muted/20 to-background flex flex-col">
      {/* Top Navigation */}
      <Header onReset={handleReset} hasData={Boolean(sheetData)} />

      <main className="flex-1 container mx-auto max-w-7xl px-4 sm:px-6 py-6 sm:py-10 space-y-8">
        {!sheetData ? (
          /* Initial Hero & Upload Section */
          <div className="max-w-4xl mx-auto space-y-8">
            {/* Hero Header */}
            <div className="text-center space-y-3 sm:space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                Conversor de Planilha para Contatos & WhatsApp
              </div>

              <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-foreground leading-[1.15]">
                Transforme sua Planilha em{" "}
                <span className="bg-gradient-to-r from-emerald-600 via-teal-500 to-emerald-600 bg-clip-text text-transparent">
                  Contatos no Celular
                </span>
              </h2>

              <p className="text-sm sm:text-base text-muted-foreground max-w-2xl mx-auto leading-relaxed">
                Importe planilhas <strong>Excel (.xlsx)</strong> ou <strong>CSV</strong>, padronize números com DDI (+55), remova duplicados e exporte para <strong>vCard (.vcf)</strong>, <strong>WhatsApp</strong> e <strong>Google Contatos</strong> em 1 clique.
              </p>

              {/* Badges / Guarantees */}
              <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6 pt-2 text-xs text-muted-foreground">
                <div className="flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-500" />
                  <span>100% Seguro (Roda no seu Navegador)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Smartphone className="h-4 w-4 text-teal-500" />
                  <span>iPhone, Android & WhatsApp</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Zap className="h-4 w-4 text-amber-500" />
                  <span>Processamento Imediato</span>
                </div>
              </div>
            </div>

            {/* Upload Zone Component */}
            <FileUploadZone onDataLoaded={handleDataLoaded} />

            {/* How it works cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4">
              <div className="rounded-2xl border border-border/80 bg-card/60 p-4 text-left space-y-2">
                <div className="h-8 w-8 rounded-xl bg-emerald-50 dark:bg-emerald-950 flex items-center justify-center text-emerald-600 font-bold text-xs">
                  1
                </div>
                <h4 className="font-semibold text-sm text-foreground">
                  Carregue a Planilha
                </h4>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Arraste seu arquivo Excel (.xlsx, .xls) ou CSV com nomes e números de telefone.
                </p>
              </div>

              <div className="rounded-2xl border border-border/80 bg-card/60 p-4 text-left space-y-2">
                <div className="h-8 w-8 rounded-xl bg-teal-50 dark:bg-teal-950 flex items-center justify-center text-teal-600 font-bold text-xs">
                  2
                </div>
                <h4 className="font-semibold text-sm text-foreground">
                  Mapeie as Colunas
                </h4>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Nosso sistema identifica automaticamente o Nome, Telefone, WhatsApp, E-mail e Empresa.
                </p>
              </div>

              <div className="rounded-2xl border border-border/80 bg-card/60 p-4 text-left space-y-2">
                <div className="h-8 w-8 rounded-xl bg-blue-50 dark:bg-blue-950 flex items-center justify-center text-blue-600 font-bold text-xs">
                  3
                </div>
                <h4 className="font-semibold text-sm text-foreground">
                  Exporte para o Celular
                </h4>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Baixe o arquivo vCard (.vcf) ou CSV do Google e salve centenas de contatos instantaneamente.
                </p>
              </div>
            </div>
          </div>
        ) : (
          /* Active Workspace with Loaded Data */
          <div className="space-y-6">
            {/* Top Loaded File Card */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-2xl border border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-950/20 backdrop-blur-xs">
              <div className="flex items-center gap-3">
                <div className="h-11 w-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-md shadow-emerald-600/20 shrink-0">
                  <FileSpreadsheet className="h-6 w-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-foreground">
                      {sheetData.fileName}
                    </h3>
                    <Badge className="bg-emerald-600 text-white text-[10px] font-medium">
                      Ativa
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {sheetData.rows.length} registros carregados • Aba:{" "}
                    <strong>{sheetData.selectedSheet}</strong>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 self-end sm:self-auto">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleReset}
                  className="text-xs gap-1.5"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Trocar Arquivo
                </Button>
              </div>
            </div>

            {/* Statistics Bar */}
            <ContactStatsBar stats={stats} />

            {/* Main Tabs Area */}
            <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
              <TabsList className="grid w-full grid-cols-4 max-w-2xl h-11 p-1 bg-muted/60 rounded-xl">
                <TabsTrigger
                  value="export"
                  className="text-xs font-semibold gap-1.5 rounded-lg data-[state=active]:bg-card data-[state=active]:text-emerald-700 dark:data-[state=active]:text-emerald-400"
                >
                  <Download className="h-3.5 w-3.5" />
                  Exportar
                </TabsTrigger>
                <TabsTrigger
                  value="preview"
                  className="text-xs font-semibold gap-1.5 rounded-lg data-[state=active]:bg-card"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Visualizar ({contacts.length})
                </TabsTrigger>
                <TabsTrigger
                  value="mapping"
                  className="text-xs font-semibold gap-1.5 rounded-lg data-[state=active]:bg-card"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Colunas
                </TabsTrigger>
                <TabsTrigger
                  value="settings"
                  className="text-xs font-semibold gap-1.5 rounded-lg data-[state=active]:bg-card"
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  Regras
                </TabsTrigger>
              </TabsList>

              {/* Tab 1: Export Options */}
              <TabsContent value="export" className="space-y-6">
                <ExportSection
                  contacts={contacts}
                  fileName={sheetData.fileName}
                />

                {/* Quick preview card below exports */}
                <Card className="rounded-2xl border-border bg-card/60 shadow-xs">
                  <CardContent className="p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
                        <Eye className="h-4 w-4 text-emerald-600" />
                        Amostra dos Contatos Formatados
                      </h4>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setActiveTab("preview")}
                        className="text-xs text-emerald-600 hover:text-emerald-700 gap-1"
                      >
                        Ver tabela completa ({contacts.length})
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

      {/* Footer */}
      <footer className="border-t border-border/40 py-6 bg-background/60 text-center text-xs text-muted-foreground mt-auto">
        <div className="container mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2 max-w-7xl">
          <div className="flex items-center gap-1.5 font-medium">
            <span className="h-2 w-2 rounded-full bg-emerald-500 inline-block" />
            Planilha para Contatos Pro • Processamento Seguro no Navegador
          </div>
          <div>
            Suporta vCard (.vcf 3.0), Google Contacts CSV, Excel (.xlsx) e WhatsApp
          </div>
        </div>
      </footer>
    </div>
  );
}
