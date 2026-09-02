import { useState, useRef, DragEvent, ChangeEvent } from "react";
import {
  Upload,
  FileSpreadsheet,
  ClipboardList,
  Sparkles,
  Layers,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Binary,
  Radio,
  FileCode2,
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
      toast.success(`Planilha "${file.name}" carregada com ${parsed.rows.length} registros!`);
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
      const parsed = parseDelimitedText(pastedText, "tabela_terminal.csv");
      if (parsed.rows.length === 0) {
        toast.error("Não foi possível identificar linhas na tabela colada.");
        return;
      }
      toast.success(`Matriz colada com sucesso! ${parsed.rows.length} contatos decodificados.`);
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
    toast.success("Dataset simulado carregado com 8 contatos completos!");
    onDataLoaded(SAMPLE_CONTACTS_SPREADSHEET);
  };

  return (
    <div className="w-full space-y-4">
      {/* Futuristic Cyber Dropzone */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={`relative group cursor-pointer overflow-hidden rounded-3xl p-8 sm:p-14 text-center transition-all duration-500 border ${
          isDragging
            ? "border-emerald-400 bg-emerald-950/40 scale-[1.01] shadow-[0_0_40px_rgba(16,185,129,0.3)]"
            : "border-emerald-500/20 hover:border-emerald-400/60 bg-slate-950/70 hover:bg-slate-900/80 shadow-[0_8px_32px_rgba(0,0,0,0.5)] backdrop-blur-2xl"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls,.csv,.tsv,.txt"
          className="hidden"
          onChange={handleFileChange}
        />

        {/* Ambient Neon Backlights */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-64 bg-gradient-to-tr from-emerald-500/10 via-cyan-500/10 to-teal-500/10 rounded-full blur-3xl pointer-events-none group-hover:scale-125 transition-transform duration-700" />

        {/* Corner HUD Brackets */}
        <div className="absolute top-3 left-3 w-4 h-4 border-t-2 border-l-2 border-emerald-400/50 group-hover:border-emerald-400 transition-colors" />
        <div className="absolute top-3 right-3 w-4 h-4 border-t-2 border-r-2 border-emerald-400/50 group-hover:border-emerald-400 transition-colors" />
        <div className="absolute bottom-3 left-3 w-4 h-4 border-b-2 border-l-2 border-emerald-400/50 group-hover:border-emerald-400 transition-colors" />
        <div className="absolute bottom-3 right-3 w-4 h-4 border-b-2 border-r-2 border-emerald-400/50 group-hover:border-emerald-400 transition-colors" />

        <div className="relative z-10 flex flex-col items-center justify-center gap-5">
          {/* Cybernetic Holographic Orb */}
          <div className="relative flex h-24 w-24 items-center justify-center">
            {/* Outer Rotating Radar Ring */}
            <div className="absolute inset-0 rounded-full border border-dashed border-emerald-400/40 animate-radar group-hover:border-emerald-400 transition-colors" />
            <div className="absolute -inset-2 rounded-full border border-emerald-500/20 animate-pulse" />
            
            {/* Core Icon Box */}
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-tr from-emerald-500/20 to-cyan-500/30 border border-emerald-400/40 text-emerald-400 group-hover:scale-110 group-hover:text-emerald-300 transition-all duration-300 shadow-[0_0_30px_rgba(16,185,129,0.3)]">
              <FileSpreadsheet className="h-8 w-8" />
            </div>

            <div className="absolute -bottom-1 -right-1 h-7 w-7 rounded-lg bg-emerald-500 text-slate-950 font-bold flex items-center justify-center shadow-lg shadow-emerald-500/40">
              <Upload className="h-4 w-4" />
            </div>
          </div>

          <div className="space-y-2 max-w-lg">
            <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground font-mono">
              ARRASTE OU SELECIONE SUA PLANILHA
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Decodificação instantânea de arquivos <strong>Excel (.xlsx, .xls)</strong>, <strong>CSV UTF-8</strong> e <strong>TSV</strong>
            </p>
          </div>

          {/* Futuristic Badges */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1 font-mono text-[11px]">
            <span className="px-3 py-1 rounded-lg bg-emerald-950/60 border border-emerald-500/30 text-emerald-400 shadow-sm flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              EXCEL .XLSX / .XLS
            </span>
            <span className="px-3 py-1 rounded-lg bg-cyan-950/60 border border-cyan-500/30 text-cyan-400 shadow-sm flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" />
              CSV UTF-8
            </span>
            <span className="px-3 py-1 rounded-lg bg-purple-950/60 border border-purple-500/30 text-purple-400 shadow-sm flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-purple-400" />
              GOOGLE SHEETS
            </span>
          </div>
        </div>
      </div>

      {/* Futuristic Secondary Actions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Paste from clipboard */}
        <Dialog open={pasteModalOpen} onOpenChange={setPasteModalOpen}>
          <DialogTrigger asChild>
            <Button
              variant="outline"
              size="lg"
              className="h-16 justify-start px-5 border-emerald-500/20 hover:border-cyan-400/50 bg-slate-950/70 hover:bg-slate-900/90 rounded-2xl group transition-all"
            >
              <div className="h-10 w-10 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 flex items-center justify-center shrink-0 mr-4 group-hover:scale-110 transition-transform shadow-[0_0_15px_rgba(6,182,212,0.2)]">
                <ClipboardList className="h-5 w-5" />
              </div>
              <div className="text-left">
                <div className="font-semibold text-xs sm:text-sm text-foreground font-mono flex items-center gap-1.5">
                  COLAR TABELA (CLIPBOARD)
                </div>
                <div className="text-[11px] text-muted-foreground">
                  Copie células do Excel e cole no terminal
                </div>
              </div>
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-xl bg-slate-950/95 border-cyan-500/30 text-foreground backdrop-blur-2xl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 font-mono text-cyan-400">
                <Binary className="h-5 w-5 text-cyan-400" />
                [TERMINAL // COLAR DADOS DA ÁREA DE TRANSFERÊNCIA]
              </DialogTitle>
              <DialogDescription className="font-mono text-xs text-muted-foreground">
                Cole a matriz copiada da sua planilha (com cabeçalhos na primeira linha).
              </DialogDescription>
            </DialogHeader>

            <div className="py-2">
              <Textarea
                placeholder="Nome	Telefone	Email	Empresa
João Silva	11987654321	joao@empresa.com	Silva Tech
Maria Santos	21988887777	maria@gmail.com	Santos Corp"
                rows={8}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                className="font-mono text-xs bg-slate-900/80 border-cyan-500/30 focus:border-cyan-400 text-cyan-200"
              />
            </div>

            <DialogFooter className="gap-2">
              <Button
                variant="ghost"
                onClick={() => setPasteModalOpen(false)}
                className="font-mono text-xs"
              >
                CANCELAR
              </Button>
              <Button
                onClick={handlePasteSubmit}
                disabled={isProcessing || !pastedText.trim()}
                className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono font-bold text-xs shadow-md shadow-cyan-500/20"
              >
                PROCESSAR MATRIZ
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
          className="h-16 justify-start px-5 border-emerald-500/20 hover:border-emerald-400/50 bg-slate-950/70 hover:bg-slate-900/90 rounded-2xl group transition-all"
        >
          <div className="h-10 w-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0 mr-4 group-hover:scale-110 transition-transform shadow-[0_0_15px_rgba(16,185,129,0.2)]">
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="text-left">
            <div className="font-semibold text-xs sm:text-sm text-foreground font-mono flex items-center gap-1.5">
              CARREGAR PLANILHA DEMO
              <Badge className="bg-emerald-500 text-slate-950 text-[10px] font-mono h-4 px-1.5 font-bold">
                1-CLICK
              </Badge>
            </div>
            <div className="text-[11px] text-muted-foreground">
              Simule com 8 contatos brasileiros formatados
            </div>
          </div>
        </Button>
      </div>
    </div>
  );
}
