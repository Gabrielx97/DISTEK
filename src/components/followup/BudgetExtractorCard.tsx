import { useState, useEffect, useRef } from "react";
import {
  Image as ImageIcon,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Calendar,
  DollarSign,
  Phone,
  User,
  Trash2,
  Send,
  FileText,
  ChevronDown,
  ChevronUp,
  Target,
  Terminal,
  AlertTriangle,
  Eye,
  Layers,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import {
  type FollowUpReason,
  type ReturnPeriod,
  type FollowUpItem,
  type FollowUpPriority,
  getRecommendedReturn,
} from "@/lib/follow-up-types";
import {
  performCasaDoAcoOCR,
  parseCasaDoAcoTemplate,
  type ParsedOCRResult,
  type RegionLogItem,
  type DetectedBoundingBox,
} from "@/lib/ocr-parser";

interface BudgetExtractorCardProps {
  onSaveFollowUp: (item: Omit<FollowUpItem, "id" | "createdAt">) => void;
}

export function BudgetExtractorCard({
  onSaveFollowUp,
}: BudgetExtractorCardProps) {
  // State for image pasting & AI OCR analysis
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [debugImageSrc, setDebugImageSrc] = useState<string | null>(null);
  const [showDebugOverlay, setShowDebugOverlay] = useState<boolean>(true);

  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisProgress, setAnalysisProgress] = useState<number>(0);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [hasProcessed, setHasProcessed] = useState<boolean>(false);

  // Extracted fields (strictly empty unless found by OCR)
  const [clientName, setClientName] = useState<string>("");
  const [phone, setPhone] = useState<string>("");
  const [budgetAmount, setBudgetAmount] = useState<string>("");
  const [budgetDate, setBudgetDate] = useState<string>("");

  // Tracking which fields were actually detected by OCR vs missing
  const [fieldsDetected, setFieldsDetected] = useState<{
    clientName: boolean;
    phone: boolean;
    budgetAmount: boolean;
    budgetDate: boolean;
  }>({
    clientName: false,
    phone: false,
    budgetAmount: false,
    budgetDate: false,
  });

  // Diagnostic Region Logs & Bounding Boxes
  const [regionLogs, setRegionLogs] = useState<RegionLogItem[]>([]);
  const [detectedBoxes, setDetectedBoxes] = useState<DetectedBoundingBox[]>([]);
  const [showLogs, setShowLogs] = useState<boolean>(true);

  // Raw OCR debug text
  const [rawOcrText, setRawOcrText] = useState<string>("");
  const [showRawText, setShowRawText] = useState<boolean>(false);

  // Reason and Return period states
  const [selectedReason, setSelectedReason] = useState<FollowUpReason>("Vai pensar");
  const [aiRecommendation, setAiRecommendation] = useState<ReturnPeriod>("2 dias");
  const [selectedPeriod, setSelectedPeriod] = useState<ReturnPeriod>("2 dias");

  const dropZoneRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Update AI recommendation whenever reason changes
  const handleSelectReason = (reason: FollowUpReason) => {
    setSelectedReason(reason);
    const rec = getRecommendedReturn(reason);
    setAiRecommendation(rec);
    setSelectedPeriod(rec);
  };

  // Real ROI OCR Processing - Casa do Aço Anchor-Based Rules
  const processImageWithOCR = async (fileOrBlob: File | Blob, dataUrl?: string) => {
    if (dataUrl) {
      setImageSrc(dataUrl);
    } else {
      const reader = new FileReader();
      reader.onload = (e) => {
        if (e.target?.result) setImageSrc(e.target.result as string);
      };
      reader.readAsDataURL(fileOrBlob);
    }

    setIsAnalyzing(true);
    setAnalysisProgress(15);
    setHasProcessed(false);
    setDebugImageSrc(null);

    try {
      const result: ParsedOCRResult = await performCasaDoAcoOCR(fileOrBlob, (progress) => {
        setAnalysisProgress(progress);
      });

      // Populate ONLY what was actually extracted
      setClientName(result.clientName);
      setPhone(result.phone);
      setBudgetAmount(result.budgetAmount);
      setBudgetDate(result.budgetDate);
      setFieldsDetected(result.fieldsDetected);
      setRegionLogs(result.regionLogs || []);
      setDetectedBoxes(result.detectedBoxes || []);
      if (result.debugImageUrl) {
        setDebugImageSrc(result.debugImageUrl);
      }
      setRawOcrText(result.rawText || "Nenhum texto legível foi detectado pelo OCR nesta imagem.");

      if (result.inferredReason) {
        handleSelectReason(result.inferredReason);
      }

      setHasProcessed(true);

      const detectedCount = Object.values(result.fieldsDetected).filter(Boolean).length;

      if (detectedCount === 4) {
        toast.success("Casa do Aço: Todos os 4 campos extraídos por âncoras!");
      } else if (detectedCount > 0) {
        toast.info(
          `Casa do Aço: ${detectedCount} de 4 campos extraídos. Veja os retângulos e logs abaixo.`
        );
      } else {
        toast.warning(
          "Campos não localizados nas âncoras relativas. Veja os logs abaixo e preencha manualmente."
        );
      }
    } catch (err) {
      console.error("Erro na leitura OCR Casa do Aço:", err);
      toast.error("Erro ao ler imagem. Preencha os campos manualmente.");
      setFieldsDetected({
        clientName: false,
        phone: false,
        budgetAmount: false,
        budgetDate: false,
      });
      setHasProcessed(true);
    } finally {
      setIsAnalyzing(false);
      setAnalysisProgress(100);
    }
  };

  // Process text pasted directly
  const processTextFromClipboard = (text: string) => {
    setIsAnalyzing(true);
    setAnalysisProgress(50);
    setHasProcessed(false);

    setTimeout(() => {
      const result = parseCasaDoAcoTemplate(text);
      setClientName(result.clientName);
      setPhone(result.phone);
      setBudgetAmount(result.budgetAmount);
      setBudgetDate(result.budgetDate);
      setFieldsDetected(result.fieldsDetected);
      setRegionLogs(result.regionLogs || []);
      setDetectedBoxes(result.detectedBoxes || []);
      setRawOcrText(text);

      if (result.inferredReason) {
        handleSelectReason(result.inferredReason);
      }

      setIsAnalyzing(false);
      setAnalysisProgress(100);
      setHasProcessed(true);

      const detectedCount = Object.values(result.fieldsDetected).filter(Boolean).length;
      if (detectedCount > 0) {
        toast.success(`Texto processado: ${detectedCount} de 4 campos identificados.`);
      } else {
        toast.info("Texto recebido. Preencha os campos pendentes manualmente.");
      }
    }, 250);
  };

  // Global & Dropzone Clipboard Paste Listener
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      let foundImage = false;

      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf("image") !== -1) {
          e.preventDefault();
          foundImage = true;
          const blob = items[i].getAsFile();
          if (blob) {
            processImageWithOCR(blob);
          }
          break;
        }
      }

      // If no image, check for formatted text
      if (!foundImage) {
        const text = e.clipboardData?.getData("text");
        if (
          text &&
          text.trim().length > 5 &&
          (text.includes("Para") ||
            text.includes("Celular") ||
            text.includes("Data") ||
            text.includes("Valor") ||
            text.includes("Proposta"))
        ) {
          e.preventDefault();
          processTextFromClipboard(text);
        }
      }
    };

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, []);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processImageWithOCR(file);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith("image/")) {
      processImageWithOCR(file);
    }
  };

  const handleClearImage = () => {
    setImageSrc(null);
    setDebugImageSrc(null);
    setClientName("");
    setPhone("");
    setBudgetAmount("");
    setBudgetDate("");
    setRawOcrText("");
    setRegionLogs([]);
    setDetectedBoxes([]);
    setFieldsDetected({
      clientName: false,
      phone: false,
      budgetAmount: false,
      budgetDate: false,
    });
    setHasProcessed(false);
  };

  const handleSave = () => {
    if (!clientName.trim()) {
      toast.error("Nome do cliente é obrigatório. Preencha manualmente.");
      return;
    }

    const numericAmount = parseFloat(
      budgetAmount.replace(/\./g, "").replace(",", ".") || "0"
    );

    let priority: FollowUpPriority = "medium";
    if (numericAmount >= 2000 || selectedReason === "Pediu desconto") {
      priority = "high";
    } else if (selectedReason === "Sem dinheiro" || numericAmount < 1000) {
      priority = "low";
    }

    const now = new Date();
    const hours = String(now.getHours()).padStart(2, "0");
    const minutes = String(now.getMinutes()).padStart(2, "0");

    onSaveFollowUp({
      clientName: clientName.trim(),
      phone: phone.trim() || "(00) 00000-0000",
      budgetAmount: isNaN(numericAmount) ? 0 : numericAmount,
      budgetDate: budgetDate.trim() || `${String(now.getDate()).padStart(2, "0")}/${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()}`,
      reason: selectedReason,
      returnPeriod: selectedPeriod,
      priority,
      scheduledTime: `${hours}:${minutes}`,
      status: "pending",
      quoteImage: imageSrc || undefined,
    });

    toast.success("Follow-up salvo com sucesso!", {
      description: `${clientName} foi adicionado à fila do dia.`,
    });

    // Reset for next print
    handleClearImage();
  };

  const reasonsList: FollowUpReason[] = [
    "Vai pensar",
    "Sem dinheiro",
    "Vai falar com a esposa",
    "Não atendeu",
    "Pediu desconto",
  ];

  const returnOptions: ReturnPeriod[] = ["Amanhã", "2 dias", "3 dias", "1 semana"];

  const detectedFieldsCount = Object.values(fieldsDetected).filter(Boolean).length;

  // Active display image (original or debug with colored bounding boxes)
  const currentDisplayImage = showDebugOverlay && debugImageSrc ? debugImageSrc : imageSrc;

  return (
    <div className="bg-white rounded-3xl border border-slate-200/90 shadow-[0_4px_24px_rgba(0,0,0,0.03)] overflow-hidden transition-all">
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80">
        {/* ========================================================= */}
        {/* LEFT COLUMN: Paste Quote Print (Ctrl+V) & AI Scanner       */}
        {/* ========================================================= */}
        <div className="lg:col-span-6 p-6 sm:p-7 flex flex-col justify-between space-y-4 bg-gradient-to-b from-slate-50/40 to-white">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                  Cole o print do orçamento
                </h2>
                <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded-md bg-blue-50 text-blue-600 border border-blue-200/70">
                  Ctrl+V
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                <Target className="h-3.5 w-3.5 text-blue-600" />
                <span>Layout Casa do Aço • Âncoras Relativas (Para & Proposta)</span>
              </div>
            </div>

            {imageSrc && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleClearImage}
                className="text-xs text-slate-400 hover:text-red-600 hover:bg-red-50 h-8 gap-1 rounded-xl"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Limpar
              </Button>
            )}
          </div>

          {/* Paste / Dropzone Area */}
          <div
            ref={dropZoneRef}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`relative rounded-2xl border-2 border-dashed transition-all cursor-pointer overflow-hidden flex-1 min-h-[300px] flex flex-col items-center justify-center p-6 text-center ${
              isDragging
                ? "border-blue-500 bg-blue-50/50 scale-[0.99]"
                : imageSrc
                ? "border-slate-200 bg-slate-50/60 hover:border-blue-400"
                : "border-slate-200 hover:border-blue-400 hover:bg-slate-50/50 bg-white"
            }`}
          >
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileSelect}
              accept="image/*"
              className="hidden"
            />

            {currentDisplayImage ? (
              /* Image Preview with Optional Color-Coded Bounding Box Overlay */
              <div className="relative w-full h-full flex flex-col items-center justify-center">
                <div className="relative rounded-xl overflow-hidden shadow-sm max-h-[280px] w-full flex items-center justify-center bg-slate-100">
                  <img
                    src={currentDisplayImage}
                    alt="Print do orçamento com regiões detectadas"
                    className="w-full h-full object-contain max-h-[280px] rounded-xl"
                  />

                  {/* AI Scanning Beam when analyzing */}
                  {isAnalyzing && (
                    <div className="absolute inset-0 bg-blue-950/60 backdrop-blur-[2px] flex flex-col items-center justify-center gap-3">
                      <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-transparent via-blue-400 to-transparent animate-pulse" />
                      <div className="h-12 w-12 rounded-2xl bg-white/95 shadow-xl flex items-center justify-center text-blue-600 animate-spin">
                        <Loader2 className="h-7 w-7" />
                      </div>
                      <div className="px-4 py-2 rounded-full bg-slate-900/95 text-white text-xs font-semibold tracking-wide flex items-center gap-2 shadow-lg">
                        <Sparkles className="h-4 w-4 text-blue-400 animate-spin" />
                        <span>Mapeando âncoras Casa do Aço... ({analysisProgress}%)</span>
                      </div>
                    </div>
                  )}
                </div>

                {!isAnalyzing && (
                  <div className="mt-3 flex items-center justify-between w-full px-1">
                    <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
                      <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                      <span>Print processado</span>
                    </div>

                    {debugImageSrc && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowDebugOverlay(!showDebugOverlay);
                        }}
                        className={`text-xs px-2.5 py-1 rounded-lg font-semibold flex items-center gap-1.5 transition-all ${
                          showDebugOverlay
                            ? "bg-blue-600 text-white shadow-xs"
                            : "bg-slate-200 text-slate-700 hover:bg-slate-300"
                        }`}
                      >
                        <Layers className="h-3.5 w-3.5" />
                        <span>{showDebugOverlay ? "Retângulos Ativos" : "Ver Retângulos"}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              /* Empty State: Prompt to Paste */
              <div className="flex flex-col items-center space-y-4 py-8">
                <div className="h-16 w-16 rounded-2xl bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center shadow-xs">
                  <ImageIcon className="h-8 w-8 stroke-[1.8]" />
                </div>
                <div className="space-y-1.5 max-w-xs">
                  <p className="text-base font-bold text-slate-800">
                    Cole aqui o print do orçamento
                  </p>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Pressione <kbd className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 font-mono text-xs font-semibold shadow-xs">Ctrl+V</kbd> para colar aqui
                  </p>
                </div>
                <div className="pt-2">
                  <span className="text-xs text-blue-600 bg-blue-50 hover:bg-blue-100 px-3.5 py-2 rounded-xl font-semibold transition-colors border border-blue-200/60">
                    Ou clique para selecionar imagem
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Visual Debugging Legend when rectangles are active */}
          {hasProcessed && debugImageSrc && showDebugOverlay && (
            <div className="p-2.5 rounded-xl bg-slate-100/80 border border-slate-200 text-[11px] font-medium text-slate-700 flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-500 font-semibold">Legenda de Regiões:</span>
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-xs bg-blue-500" />
                  <span>Cliente (Para)</span>
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-xs bg-purple-500" />
                  <span>Telefone</span>
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" />
                  <span>Data</span>
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
                  <span>Valor</span>
                </span>
              </div>
            </div>
          )}

          {/* OCR Raw Text Debug (Collapsible) */}
          {rawOcrText && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowRawText(!showRawText)}
                className="text-[11px] text-slate-500 hover:text-slate-800 font-medium flex items-center gap-1 transition-colors"
              >
                <FileText className="h-3 w-3 text-slate-400" />
                <span>{showRawText ? "Ocultar" : "Ver"} texto bruto reconhecido pelo OCR</span>
                {showRawText ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              </button>

              {showRawText && (
                <div className="mt-2 p-3 rounded-xl bg-slate-100/80 border border-slate-200 text-[11px] font-mono text-slate-700 max-h-32 overflow-y-auto whitespace-pre-wrap">
                  {rawOcrText}
                </div>
              )}
            </div>
          )}
        </div>

        {/* ========================================================= */}
        {/* RIGHT COLUMN: Extracted by AI & Follow-up Actions         */}
        {/* ========================================================= */}
        <div className="lg:col-span-6 p-6 sm:p-7 flex flex-col justify-between space-y-4 bg-white">
          {/* Top Section Header */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                Extraído pela IA
              </h2>
              <Sparkles className="h-4 w-4 text-blue-600" />
            </div>

            {/* Status Badge */}
            <div
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border transition-all ${
                isAnalyzing
                  ? "bg-blue-50 text-blue-700 border-blue-200"
                  : hasProcessed && detectedFieldsCount > 0
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                  : hasProcessed && detectedFieldsCount === 0
                  ? "bg-amber-50 text-amber-700 border-amber-200/80"
                  : "bg-slate-50 text-slate-500 border-slate-200"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isAnalyzing
                    ? "bg-blue-500 animate-spin"
                    : hasProcessed && detectedFieldsCount > 0
                    ? "bg-emerald-500 animate-pulse"
                    : hasProcessed && detectedFieldsCount === 0
                    ? "bg-amber-500"
                    : "bg-slate-400"
                }`}
              />
              <span>
                {isAnalyzing
                  ? "Processando OCR..."
                  : hasProcessed && detectedFieldsCount === 4
                  ? "Análise concluída (100%)"
                  : hasProcessed && detectedFieldsCount > 0
                  ? `Análise concluída (${detectedFieldsCount}/4 campos)`
                  : hasProcessed
                  ? "Preencha manualmente"
                  : "Aguardando imagem"}
              </span>
            </div>
          </div>

          {/* Extracted Fields Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Field: Cliente - Abaixo de "Para" (somente o nome) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-medium text-slate-600 flex items-center gap-1.5">
                  <User className="h-3.5 w-3.5 text-blue-600" />
                  Cliente <span className="text-[10px] text-slate-400 font-normal">(âncora 'Para')</span>
                </Label>
                {hasProcessed && !clientName && (
                  <span className="text-[10px] text-amber-600 font-medium">
                    Preencha manualmente
                  </span>
                )}
              </div>
              <Input
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder={hasProcessed ? "Preencha manualmente" : "Nome do cliente"}
                className={`rounded-xl text-sm font-medium focus-visible:ring-blue-500 ${
                  hasProcessed && !clientName
                    ? "border-amber-300 bg-amber-50/30 placeholder:text-amber-500/70"
                    : "border-slate-200 bg-slate-50/40"
                }`}
              />
            </div>

            {/* Field: Telefone - Logo abaixo de 'Para' na mesma região */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-medium text-slate-600 flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5 text-purple-600" />
                  Telefone <span className="text-[10px] text-slate-400 font-normal">(abaixo de 'Para')</span>
                </Label>
                {hasProcessed && !phone && (
                  <span className="text-[10px] text-amber-600 font-medium">
                    Preencha manualmente
                  </span>
                )}
              </div>
              <Input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={hasProcessed ? "Preencha manualmente" : "(00) 00000-0000"}
                className={`rounded-xl text-sm font-mono focus-visible:ring-blue-500 ${
                  hasProcessed && !phone
                    ? "border-amber-300 bg-amber-50/30 placeholder:text-amber-500/70"
                    : "border-slate-200 text-slate-800 bg-slate-50/40"
                }`}
              />
            </div>

            {/* Field: Valor do orçamento - Inalterado (Prioridade Valor à Vista R$, senão Valor Total) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-medium text-slate-600 flex items-center gap-1.5">
                  <DollarSign className="h-3.5 w-3.5 text-emerald-600" />
                  Valor do orçamento <span className="text-[10px] text-slate-400 font-normal">(À Vista / Total)</span>
                </Label>
                {hasProcessed && !budgetAmount && (
                  <span className="text-[10px] text-amber-600 font-medium">
                    Preencha manualmente
                  </span>
                )}
              </div>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                  R$
                </span>
                <Input
                  value={budgetAmount}
                  onChange={(e) => setBudgetAmount(e.target.value)}
                  placeholder={hasProcessed ? "0,00 (Preencha manualmente)" : "0,00"}
                  className={`pl-8 rounded-xl text-sm font-bold focus-visible:ring-blue-500 ${
                    hasProcessed && !budgetAmount
                      ? "border-amber-300 bg-amber-50/30 placeholder:text-amber-500/70"
                      : "border-slate-200 text-slate-900 bg-slate-50/40"
                  }`}
                />
              </div>
            </div>

            {/* Field: Data do orçamento - Abaixo da âncora 'Número da Proposta' */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-medium text-slate-600 flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-amber-600" />
                  Data do orçamento <span className="text-[10px] text-slate-400 font-normal">(abaixo de Proposta)</span>
                </Label>
                {hasProcessed && !budgetDate && (
                  <span className="text-[10px] text-amber-600 font-medium">
                    Preencha manualmente
                  </span>
                )}
              </div>
              <Input
                value={budgetDate}
                onChange={(e) => setBudgetDate(e.target.value)}
                placeholder={hasProcessed ? "DD/MM/AAAA (Preencha manualmente)" : "DD/MM/AAAA"}
                className={`rounded-xl text-sm font-medium focus-visible:ring-blue-500 ${
                  hasProcessed && !budgetDate
                    ? "border-amber-300 bg-amber-50/30 placeholder:text-amber-500/70"
                    : "border-slate-200 text-slate-800 bg-slate-50/40"
                }`}
              />
            </div>
          </div>

          {/* DIAGNOSTIC REGION LOGS PANEL */}
          {hasProcessed && regionLogs.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-slate-50/90 border border-slate-200/90 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Terminal className="h-4 w-4 text-blue-600" />
                  <span className="text-xs font-bold text-slate-800">
                    Logs de Leitura por Âncoras (Casa do Aço)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowLogs(!showLogs)}
                  className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1"
                >
                  <span>{showLogs ? "Ocultar logs" : "Mostrar logs"}</span>
                  {showLogs ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </button>
              </div>

              {showLogs && (
                <div className="space-y-2 pt-1">
                  {regionLogs.map((log, idx) => (
                    <div
                      key={idx}
                      className={`p-2.5 rounded-xl border text-xs font-mono space-y-1 transition-all ${
                        log.status === "success"
                          ? "bg-emerald-50/50 border-emerald-200/70 text-emerald-950"
                          : "bg-amber-50/60 border-amber-200/80 text-amber-950"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold flex items-center gap-1.5">
                          {log.status === "success" ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                          ) : (
                            <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                          )}
                          {log.regionName}
                        </span>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                            log.status === "success"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {log.status === "success" ? "✓ Extraído" : "⚠️ Vazio / Manual"}
                        </span>
                      </div>

                      <div className="text-[11px] text-slate-600 pl-5">
                        <span className="text-slate-400 font-sans">Texto bruto lido: </span>
                        <strong className="text-slate-800">"{log.rawTextFound}"</strong>
                      </div>

                      <div className="text-[11px] text-slate-700 pl-5">
                        <span className="text-slate-400 font-sans">Valor final: </span>
                        <strong className={log.status === "success" ? "text-emerald-700" : "text-amber-700"}>
                          {log.extractedValue || "(vazio - preencher manualmente)"}
                        </strong>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Section: Motivo do follow-up */}
          <div className="space-y-2 pt-1">
            <Label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
              Motivo do follow-up
            </Label>
            <div className="flex flex-wrap gap-2">
              {reasonsList.map((reason) => {
                const isSelected = selectedReason === reason;
                return (
                  <button
                    key={reason}
                    type="button"
                    onClick={() => handleSelectReason(reason)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer border ${
                      isSelected
                        ? "bg-blue-600 text-white border-blue-600 shadow-xs scale-[1.02]"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-100"
                    }`}
                  >
                    {reason}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Smart Recommendation Bar */}
          <div className="p-3.5 rounded-2xl bg-blue-50/70 border border-blue-200/70 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-900">
                <Sparkles className="h-3.5 w-3.5 text-blue-600 fill-blue-600" />
                <span>IA recomenda retorno em {aiRecommendation}</span>
              </div>
              <span className="text-[10px] text-blue-600/80 font-medium hidden sm:inline">
                Ajuste manual:
              </span>
            </div>

            {/* Manual Return Options with AI pre-selection */}
            <div className="grid grid-cols-4 gap-1.5">
              {returnOptions.map((period) => {
                const isSelected = selectedPeriod === period;
                const isRecommended = aiRecommendation === period;

                return (
                  <button
                    key={period}
                    type="button"
                    onClick={() => setSelectedPeriod(period)}
                    className={`relative py-1.5 px-2 rounded-xl text-xs font-medium transition-all text-center ${
                      isSelected
                        ? "bg-blue-600 text-white shadow-xs font-semibold"
                        : "bg-white text-slate-700 border border-blue-200/60 hover:bg-blue-100/50"
                    }`}
                  >
                    {isRecommended && !isSelected && (
                      <span className="absolute -top-1.5 right-1 h-2 w-2 rounded-full bg-blue-500 ring-2 ring-white" />
                    )}
                    {period}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bottom Action: Big Blue Save Button */}
          <div className="pt-2">
            <Button
              onClick={handleSave}
              className="w-full h-12 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm shadow-md shadow-blue-500/20 hover:shadow-lg hover:shadow-blue-500/30 active:scale-[0.99] transition-all gap-2"
            >
              <Send className="h-4 w-4" />
              Salvar Follow-up
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
