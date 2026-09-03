import { useState, useEffect, useRef } from "react";
import {
  Image as ImageIcon,
  Sparkles,
  CheckCircle2,
  Loader2,
  Calendar,
  DollarSign,
  Phone,
  User,
  UploadCloud,
  FileCheck2,
  Trash2,
  Send,
  Zap,
  Info,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import {
  type FollowUpReason,
  type ReturnPeriod,
  type FollowUpItem,
  type FollowUpPriority,
  getRecommendedReturn,
  formatCurrencyBRL,
} from "@/lib/follow-up-types";

interface BudgetExtractorCardProps {
  onSaveFollowUp: (item: Omit<FollowUpItem, "id" | "createdAt">) => void;
}

const SAMPLE_PREVIEWS = [
  {
    name: "Mariana Vasconcelos",
    phone: "(11) 98452-1140",
    amount: 4850.0,
    date: "03/09/2026",
    reason: "Vai pensar" as FollowUpReason,
    imageDesc: "Orçamento #4092 - Instalação de Sistema Solar Residencial",
  },
  {
    name: "Gabriel Santos Engenharia",
    phone: "(19) 99874-1234",
    amount: 8750.0,
    date: "03/09/2026",
    reason: "Pediu desconto" as FollowUpReason,
    imageDesc: "Proposta Comercial #8812 - Pacote Manutenção Anual",
  },
  {
    name: "Patrícia Nogueira",
    phone: "(21) 98123-5566",
    amount: 3200.0,
    date: "03/09/2026",
    reason: "Vai falar com a esposa" as FollowUpReason,
    imageDesc: "Orçamento #554 - Reforma Planejada e Acabamento",
  },
];

export function BudgetExtractorCard({
  onSaveFollowUp,
}: BudgetExtractorCardProps) {
  // State for image pasting & AI analysis
  const [imageSrc, setImageSrc] = useState<string | null>(
    "https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?w=600&auto=format&fit=crop&q=80"
  );
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisProgress, setAnalysisProgress] = useState<number>(100);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  // Extracted fields
  const [clientName, setClientName] = useState<string>("Mariana Vasconcelos");
  const [phone, setPhone] = useState<string>("(11) 98452-1140");
  const [budgetAmount, setBudgetAmount] = useState<string>("4.850,00");
  const [budgetDate, setBudgetDate] = useState<string>("03/09/2026");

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
    setSelectedPeriod(rec); // Visual pre-selection as requested
  };

  // Simulates AI parsing of an image
  const processImageWithAI = (imgDataUrl: string, sampleData?: typeof SAMPLE_PREVIEWS[0]) => {
    setImageSrc(imgDataUrl);
    setIsAnalyzing(true);
    setAnalysisProgress(15);

    const interval = setInterval(() => {
      setAnalysisProgress((prev) => {
        if (prev >= 90) {
          clearInterval(interval);
          return 90;
        }
        return prev + 25;
      });
    }, 200);

    setTimeout(() => {
      clearInterval(interval);
      setIsAnalyzing(false);
      setAnalysisProgress(100);

      // Populate extracted fields
      const data = sampleData || SAMPLE_PREVIEWS[Math.floor(Math.random() * SAMPLE_PREVIEWS.length)];
      setClientName(data.name);
      setPhone(data.phone);
      setBudgetAmount(data.amount.toLocaleString("pt-BR", { minimumFractionDigits: 2 }));
      setBudgetDate(data.date);
      handleSelectReason(data.reason);

      toast.success("Orçamento processado com sucesso pela IA!", {
        description: `Dados de ${data.name} extraídos com 99.4% de precisão.`,
      });
    }, 1200);
  };

  // Global & Dropzone Clipboard Paste Listener
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf("image") !== -1) {
          e.preventDefault();
          const blob = items[i].getAsFile();
          if (blob) {
            const reader = new FileReader();
            reader.onload = (event) => {
              if (event.target?.result) {
                processImageWithAI(event.target.result as string);
              }
            };
            reader.readAsDataURL(blob);
          }
          break;
        }
      }
    };

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, []);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          processImageWithAI(event.target.result as string);
        }
      };
      reader.readAsDataURL(file);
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
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          processImageWithAI(event.target.result as string);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleClearImage = () => {
    setImageSrc(null);
    setClientName("");
    setPhone("");
    setBudgetAmount("");
  };

  const handleUseSample = (sample: typeof SAMPLE_PREVIEWS[0]) => {
    processImageWithAI(
      "https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?w=600&auto=format&fit=crop&q=80",
      sample
    );
  };

  const handleSave = () => {
    if (!clientName.trim()) {
      toast.error("Preencha o nome do cliente antes de salvar.");
      return;
    }

    // Clean numeric value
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
      clientName,
      phone,
      budgetAmount: isNaN(numericAmount) ? 0 : numericAmount,
      budgetDate,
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
  };

  const reasonsList: FollowUpReason[] = [
    "Vai pensar",
    "Sem dinheiro",
    "Vai falar com a esposa",
    "Não atendeu",
    "Pediu desconto",
  ];

  const returnOptions: ReturnPeriod[] = ["Amanhã", "2 dias", "3 dias", "1 semana"];

  return (
    <div className="bg-white rounded-3xl border border-slate-200/90 shadow-[0_4px_24px_rgba(0,0,0,0.03)] overflow-hidden transition-all">
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80">
        {/* ========================================================= */}
        {/* LEFT COLUMN: Paste Quote Print (Ctrl+V) & AI Scanner       */}
        {/* ========================================================= */}
        <div className="lg:col-span-6 p-6 sm:p-7 flex flex-col justify-between space-y-5 bg-gradient-to-b from-slate-50/40 to-white">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight flex items-center gap-2">
                Cole o print do orçamento
                <span className="text-xs font-mono font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200">
                  Ctrl+V
                </span>
              </h2>
              <p className="text-xs text-slate-500">
                Capture a tela do WhatsApp ou sistema e cole aqui
              </p>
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
            className={`relative rounded-2xl border-2 border-dashed transition-all cursor-pointer overflow-hidden min-h-[260px] sm:min-h-[300px] flex flex-col items-center justify-center p-6 text-center ${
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

            {imageSrc ? (
              /* Image Preview & AI Scanner Overlay */
              <div className="relative w-full h-full flex flex-col items-center justify-center">
                <div className="relative rounded-xl overflow-hidden shadow-sm max-h-[240px] w-full flex items-center justify-center bg-slate-100">
                  <img
                    src={imageSrc}
                    alt="Print do orçamento"
                    className="w-full h-full object-cover max-h-[240px] rounded-xl"
                  />

                  {/* AI Scanning Beam when analyzing */}
                  {isAnalyzing && (
                    <div className="absolute inset-0 bg-blue-900/30 backdrop-blur-[1px] flex flex-col items-center justify-center gap-3">
                      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-transparent via-blue-400 to-transparent animate-pulse" />
                      <div className="h-11 w-11 rounded-2xl bg-white/95 shadow-lg flex items-center justify-center text-blue-600 animate-spin">
                        <Loader2 className="h-6 w-6" />
                      </div>
                      <div className="px-3.5 py-1.5 rounded-full bg-slate-900/90 text-white text-xs font-medium tracking-wide flex items-center gap-2 shadow-md">
                        <Sparkles className="h-3.5 w-3.5 text-blue-400 animate-spin" />
                        <span>IA analisando o orçamento ({analysisProgress}%)</span>
                      </div>
                    </div>
                  )}
                </div>

                {!isAnalyzing && (
                  <div className="mt-3 flex items-center gap-2 text-xs text-slate-500">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                    <span>Print capturado • Clique ou cole outro (Ctrl+V)</span>
                  </div>
                )}
              </div>
            ) : (
              /* Empty State: Prompt to Paste */
              <div className="flex flex-col items-center space-y-3 py-4">
                <div className="h-14 w-14 rounded-2xl bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                  <ImageIcon className="h-7 w-7 stroke-[1.8]" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-800">
                    Cole aqui o print do orçamento
                  </p>
                  <p className="text-xs text-slate-400">
                    Pressione <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600 font-mono text-[11px]">Ctrl+V</kbd> para colar aqui
                  </p>
                </div>
                <div className="pt-2">
                  <span className="text-[11px] text-blue-600 bg-blue-50 hover:bg-blue-100/80 px-3 py-1.5 rounded-lg font-medium transition-colors border border-blue-200/50">
                    Ou clique para selecionar imagem
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Quick Sample Selector */}
          <div className="pt-1">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Exemplos para teste rápido:
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {SAMPLE_PREVIEWS.map((sample, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleUseSample(sample);
                  }}
                  className="text-left p-2 rounded-xl border border-slate-200/80 bg-white hover:border-blue-400 hover:bg-blue-50/40 transition-all text-xs group"
                >
                  <div className="font-semibold text-slate-800 truncate group-hover:text-blue-600">
                    {sample.name.split(" ")[0]}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    {formatCurrencyBRL(sample.amount)}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* ========================================================= */}
        {/* RIGHT COLUMN: Extracted by AI & Follow-up Actions         */}
        {/* ========================================================= */}
        <div className="lg:col-span-6 p-6 sm:p-7 flex flex-col justify-between space-y-5 bg-white">
          {/* Top Section Header */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                Extraído pela IA
              </h2>
              <Sparkles className="h-4 w-4 text-blue-600" />
            </div>

            {/* Status Green Badge */}
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/70 text-xs font-semibold">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span>Análise concluída</span>
            </div>
          </div>

          {/* Extracted Fields Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Field: Cliente */}
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-slate-600 flex items-center gap-1.5">
                <User className="h-3.5 w-3.5 text-slate-400" />
                Cliente
              </Label>
              <Input
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Nome do cliente"
                className="rounded-xl border-slate-200 text-sm font-medium focus-visible:ring-blue-500 bg-slate-50/40"
              />
            </div>

            {/* Field: Telefone */}
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-slate-600 flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5 text-slate-400" />
                Telefone
              </Label>
              <Input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(00) 00000-0000"
                className="rounded-xl border-slate-200 text-sm font-mono text-slate-800 focus-visible:ring-blue-500 bg-slate-50/40"
              />
            </div>

            {/* Field: Valor do orçamento - ELEGANT, NORMAL SIZE, NOT GIANT */}
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-slate-600 flex items-center gap-1.5">
                <DollarSign className="h-3.5 w-3.5 text-slate-400" />
                Valor do orçamento
              </Label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                  R$
                </span>
                <Input
                  value={budgetAmount}
                  onChange={(e) => setBudgetAmount(e.target.value)}
                  placeholder="0,00"
                  className="pl-8 rounded-xl border-slate-200 text-sm font-bold text-slate-900 focus-visible:ring-blue-500 bg-slate-50/40"
                />
              </div>
            </div>

            {/* Field: Data do orçamento */}
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-slate-600 flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-slate-400" />
                Data do orçamento
              </Label>
              <Input
                value={budgetDate}
                onChange={(e) => setBudgetDate(e.target.value)}
                placeholder="DD/MM/AAAA"
                className="rounded-xl border-slate-200 text-sm font-medium text-slate-800 focus-visible:ring-blue-500 bg-slate-50/40"
              />
            </div>
          </div>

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
