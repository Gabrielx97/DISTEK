import { useState } from "react";
import {
  Clock,
  ArrowRight,
  MessageCircle,
  PhoneCall,
  CheckCircle,
  Sparkles,
  Search,
  Filter,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import {
  type FollowUpItem,
  type FollowUpPriority,
  formatCurrencyBRL,
} from "@/lib/follow-up-types";

interface DailyQueuePanelProps {
  items: FollowUpItem[];
  onViewAll: () => void;
  onItemClick?: (item: FollowUpItem) => void;
  onCompleteItem?: (id: string) => void;
}

export function DailyQueuePanel({
  items,
  onViewAll,
  onItemClick,
  onCompleteItem,
}: DailyQueuePanelProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedFilter, setSelectedFilter] = useState<"all" | FollowUpPriority>("all");

  const filteredItems = items.filter((item) => {
    const matchesSearch =
      item.clientName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.phone.includes(searchTerm);
    const matchesFilter =
      selectedFilter === "all" || item.priority === selectedFilter;
    return matchesSearch && matchesFilter;
  });

  // Helper for Priority Badge Colors according to exact user prompt:
  // Alta: vermelho | Média: amarelo/laranja | Baixa: verde
  const getPriorityBadge = (priority: FollowUpPriority) => {
    switch (priority) {
      case "high":
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-red-50 text-red-700 border border-red-200/80">
            <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
            Alta
          </span>
        );
      case "medium":
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200/80">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            Média
          </span>
        );
      case "low":
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/80">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Baixa
          </span>
        );
    }
  };

  const handleWhatsApp = (e: React.MouseEvent, item: FollowUpItem) => {
    e.stopPropagation();
    const cleanPhone = item.phone.replace(/\D/g, "");
    const text = encodeURIComponent(
      `Olá ${item.clientName.split(" ")[0]}, tudo bem? Thiago aqui da equipe comercial. Passando para saber o que achou do orçamento que enviamos!`
    );
    window.open(`https://wa.me/55${cleanPhone}?text=${text}`, "_blank");
    toast.success(`Abrindo WhatsApp para ${item.clientName}`);
  };

  const handleComplete = (e: React.MouseEvent, id: string, name: string) => {
    e.stopPropagation();
    if (onCompleteItem) onCompleteItem(id);
    toast.success(`Follow-up com ${name} concluído!`);
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200/90 shadow-[0_4px_24px_rgba(0,0,0,0.03)] p-5 sm:p-6 flex flex-col justify-between h-full space-y-4">
      {/* Header */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
              Fila do dia
            </h2>
            <span className="px-2 py-0.5 rounded-lg bg-blue-50 text-blue-600 font-bold text-xs border border-blue-200/60">
              {items.length}
            </span>
          </div>

          <div className="flex items-center gap-1 text-xs text-slate-500 font-medium">
            <Clock className="h-3.5 w-3.5 text-blue-600" />
            <span>Hoje</span>
          </div>
        </div>

        {/* Search bar inside queue */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar na fila..."
            className="pl-8 h-8 rounded-xl text-xs bg-slate-50/60 border-slate-200 focus-visible:ring-blue-500"
          />
        </div>
      </div>

      {/* Cards List */}
      <div className="space-y-2.5 overflow-y-auto max-h-[460px] pr-1 -mr-1 scrollbar-thin scrollbar-thumb-slate-200">
        {filteredItems.length === 0 ? (
          <div className="text-center py-8 text-slate-400 space-y-2">
            <Sparkles className="h-6 w-6 mx-auto text-slate-300" />
            <p className="text-xs">Nenhum follow-up encontrado para esta busca.</p>
          </div>
        ) : (
          filteredItems.slice(0, 8).map((item) => (
            <div
              key={item.id}
              onClick={() => onItemClick && onItemClick(item)}
              className="group p-3 sm:p-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/40 hover:bg-white hover:border-blue-300 hover:shadow-xs transition-all cursor-pointer space-y-2"
            >
              {/* Top Row: Client Name & Priority */}
              <div className="flex items-start justify-between gap-2">
                <h4 className="font-semibold text-xs sm:text-sm text-slate-900 truncate group-hover:text-blue-600 transition-colors">
                  {item.clientName}
                </h4>
                {getPriorityBadge(item.priority)}
              </div>

              {/* Middle Row: Budget Value & Time */}
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-800 tracking-tight">
                  {formatCurrencyBRL(item.budgetAmount)}
                </span>
                <div className="flex items-center gap-1 text-slate-500 font-medium">
                  <Clock className="h-3 w-3 text-slate-400" />
                  <span>{item.scheduledTime}</span>
                </div>
              </div>

              {/* Bottom Quick Contact Row */}
              <div className="flex items-center justify-between pt-1 border-t border-slate-200/50 text-[11px] text-slate-500">
                <span className="truncate max-w-[140px]">
                  {item.reason || "Orçamento enviado"}
                </span>

                <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={(e) => handleWhatsApp(e, item)}
                    title="Chamar no WhatsApp"
                    className="p-1 rounded-lg hover:bg-emerald-50 text-emerald-600 transition-colors"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={(e) => handleComplete(e, item.id, item.clientName)}
                    title="Concluir"
                    className="p-1 rounded-lg hover:bg-blue-50 text-slate-400 hover:text-blue-600 transition-colors"
                  >
                    <CheckCircle className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Bottom Footer Button: "Ver todos os follow-ups" */}
      <div className="pt-2 border-t border-slate-100">
        <button
          type="button"
          onClick={onViewAll}
          className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold text-blue-600 hover:text-blue-700 bg-blue-50/60 hover:bg-blue-100/70 transition-all flex items-center justify-center gap-1.5 border border-blue-200/50"
        >
          <span>Ver todos os follow-ups ({items.length})</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
