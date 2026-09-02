import { useState, useRef, DragEvent, ChangeEvent } from "react";
import {
  Upload,
  FileSpreadsheet,
  ClipboardList,
  Sparkles,
  FileText,
  Layers,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  parseSpreadsheetFile,
  parseDelimitedText,
  SAMPLE_CONTACTS_SPREADSHEET,
} from "@/lib/contact-parser";
import type { RawSheetData } from "@/lib/types";

interface FileUploadZoneProps {
  onDataLoaded: (data: RawSheetData) => void;
  isLoading?: boolean;
}

export function FileUploadZone({ onDataLoaded, isLoading = false }: FileUploadZoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [pastedText, setPastedText] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      await processFile(files[0]);
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      await processFile(files[0]);
    }
  };

  const processFile = async (file: File) => {
    try {
      setIsProcessing(true);
      const parsed = await parseSpreadsheetFile(file);
      if (parsed.rows.length === 0) {
        toast.error("A planilha selecionada está vazia ou não possui cabeçalhos válidos.");
        return;
      }
      toast.success(`Planilha "${file.name}" carregada com ${parsed.rows.length} linhas!`);
      onDataLoaded(parsed);
    } catch (err: any) {
      console.error(err);
      toast.error("Erro ao ler o arquivo. Certifique-se de enviar um arquivo .xlsx, .xls ou .csv válido.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handlePasteSubmit = () => {
    if (!pastedText.trim()) {
      toast.error("Por favor, cole o texto da sua tabela antes de continuar.");
      return;
    }

    try {
      setIsProcessing(true);
      const parsed = parseDelimitedText(pastedText, "tabela_colada.csv");
      if (parsed.rows.length === 0) {
        toast.error("Não foi possível identificar linhas na tabela colada.");
        return;
      }
      toast.success(`Tabela colada com sucesso! ${parsed.rows.length} contatos encontrados.`);
      setPasteModalOpen(false);
      setPastedText("");
      onDataLoaded(parsed);
    } catch (err) {
      toast.error("Erro ao interpretar os dados colados. Verifique se contém cabeçalhos.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleLoadSample = () => {
    toast.success("Planilha de exemplo carregada com 8 contatos completos!");
    onDataLoaded(SAMPLE_CONTACTS_SPREADSHEET);
  };

  return (
    <div className="w-full space-y-4">
      {/* Drag & Drop Main Box */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={`relative group cursor-pointer overflow-hidden rounded-2xl border-2 border-dashed p-8 sm:p-12 text-center transition-all duration-300 ${
          isDragging
            ? "border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/30 scale-[1.01] shadow-xl shadow-emerald-500/10"
            : "border-border hover:border-emerald-500/60 bg-card hover:bg-muted/30 shadow-sm"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls,.csv,.tsv,.txt"
          className="hidden"
          onChange={handleFileChange}
        />

        {/* Glow effect */}
        <div className="absolute -inset-0.5 bg-gradient-to-r from-emerald-500/10 to-teal-500/10 rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity blur-xl -z-10" />

        <div className="flex flex-col items-center justify-center gap-4">
          <div className="relative flex h-20 w-20 items-center justify-center rounded-2xl bg-gradient-to-tr from-emerald-500/20 to-teal-500/10 text-emerald-600 dark:text-emerald-400 group-hover:scale-110 group-hover:from-emerald-500 group-hover:to-teal-600 group-hover:text-white transition-all duration-300 shadow-lg shadow-emerald-500/10">
            <FileSpreadsheet className="h-10 w-10 transition-transform duration-300" />
            <div className="absolute -bottom-1 -right-1 h-7 w-7 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-md">
              <Upload className="h-3.5 w-3.5" />
            </div>
          </div>

          <div className="space-y-1.5 max-w-md">
            <h3 className="text-lg sm:text-xl font-bold text-foreground">
              Arraste sua planilha aqui ou clique para selecionar
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Suporta arquivos <strong>Excel (.xlsx, .xls)</strong>, <strong>CSV (.csv)</strong> e <strong>TSV / TXT</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <Badge variant="outline" className="text-xs py-1 px-2.5 bg-background/80">
              Excel (.xlsx / .xls)
            </Badge>
            <Badge variant="outline" className="text-xs py-1 px-2.5 bg-background/80">
              CSV UTF-8
            </Badge>
            <Badge variant="outline" className="text-xs py-1 px-2.5 bg-background/80">
              Google Sheets
            </Badge>
          </div>
        </div>
      </div>

      {/* Alternative options row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Paste from clipboard */}
        <Dialog open={pasteModalOpen} onOpenChange={setPasteModalOpen}>
          <DialogTrigger asChild>
            <Button
              variant="outline"
              size="lg"
              className="h-14 justify-start px-4 border-border bg-card hover:bg-muted/40 hover:border-emerald-500/40 group"
            >
              <div className="h-9 w-9 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 flex items-center justify-center shrink-0 mr-3 group-hover:scale-105 transition-transform">
                <ClipboardList className="h-5 w-5" />
              </div>
              <div className="text-left">
                <div className="font-semibold text-xs sm:text-sm text-foreground">
                  Colar da Área de Transferência
                </div>
                <div className="text-[11px] text-muted-foreground">
                  Copie e cole células do Excel / Google Sheets
                </div>
              </div>
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-xl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <ClipboardList className="h-5 w-5 text-blue-600" />
                Colar Tabela ou CSV
              </DialogTitle>
              <DialogDescription>
                Copie as linhas da sua planilha (incluindo o cabeçalho) e cole diretamente no campo abaixo.
              </DialogDescription>
            </DialogHeader>

            <div className="py-2">
              <Textarea
                placeholder="Nome	Telefone	Email	Empresa
João Silva	11987654321	joao@empresa.com	Silva Ltda
Maria Santos	21988887777	maria@gmail.com	Santos ME"
                rows={8}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                className="font-mono text-xs"
              />
            </div>

            <DialogFooter className="gap-2">
              <Button variant="ghost" onClick={() => setPasteModalOpen(false)}>
                Cancelar
              </Button>
              <Button
                onClick={handlePasteSubmit}
                disabled={isProcessing || !pastedText.trim()}
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                Processar Dados Colados
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Load sample data button */}
        <Button
          variant="outline"
          size="lg"
          onClick={handleLoadSample}
          disabled={isProcessing}
          className="h-14 justify-start px-4 border-border bg-card hover:bg-muted/40 hover:border-emerald-500/40 group"
        >
          <div className="h-9 w-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 flex items-center justify-center shrink-0 mr-3 group-hover:scale-105 transition-transform">
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="text-left">
            <div className="font-semibold text-xs sm:text-sm text-foreground flex items-center gap-1.5">
              Carregar Planilha de Exemplo
              <Badge className="bg-emerald-500 text-white text-[10px] h-4 px-1">Demo</Badge>
            </div>
            <div className="text-[11px] text-muted-foreground">
              Teste instantaneamente com 8 contatos formatados
            </div>
          </div>
        </Button>
      </div>
    </div>
  );
}
