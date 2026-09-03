import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Search,
  MessageCircle,
  Clock,
  Phone,
  Calendar,
  DollarSign,
  Filter,
  CheckCircle2,
} from "lucide-react";
import {
  type FollowUpItem,
  type FollowUpPriority,
  formatCurrencyBRL,
} from "@/lib/follow-up-types";

interface AllFollowUpsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: FollowUpItem[];
  onCompleteItem?: (id: string) => void;
}

export function AllFollowUpsDialog({
  open,
  onOpenChange,
  items,
  onCompleteItem,
}: AllFollowUpsDialogProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [filterPriority, setFilterPriority] = useState<"all" | FollowUpPriority>("all");

  const filtered = items.filter((item) => {
    const matchesSearch =
      item.clientName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.phone.includes(searchTerm) ||
      (item.reason && item.reason.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesPriority =
      filterPriority === "all" || item.priority === filterPriority;
    return matchesSearch && matchesPriority;
  });

  const getPriorityBadge = (priority: FollowUpPriority) => {
    switch (priority) {
      case "high":
        return (
          <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-md bg-red-50 text-red-700 border border-red-200">
            <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
            Alta
          </span>
        );
      case "medium":
        return (
          <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            Média
          </span>
        );
      case "low":
        return (
          <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Baixa
          </span>
        );
    }
  };

  const handleWhatsApp = (item: FollowUpItem) => {
    const cleanPhone = item.phone.replace(/\D/g, "");
    const text = encodeURIComponent(
      `Olá ${item.clientName.split(" ")[0]}, tudo bem? Thiago aqui da equipe comercial. Passando para saber o que achou do orçamento de ${formatCurrencyBRL(
        item.budgetAmount
      )}!`
    );
    window.open(`https://wa.me/55${cleanPhone}?text=${text}`, "_blank");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col p-6 rounded-3xl bg-white border-slate-200 shadow-xl">
        <DialogHeader className="space-y-1">
          <div className="flex items-center justify-between">
            <DialogTitle className="text-xl font-bold text-slate-900">
              Todos os Follow-ups ({items.length})
            </DialogTitle>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
              Fila Diária
            </span>
          </div>
          <DialogDescription className="text-xs text-slate-500">
            Visualize todos os clientes agendados, filtre por prioridade ou chame diretamente no WhatsApp.
          </DialogDescription>
        </DialogHeader>

        {/* Filter & Search Bar */}
        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por nome, telefone ou motivo..."
              className="pl-9 h-9 text-xs rounded-xl bg-slate-50 border-slate-200"
            />
          </div>

          <div className="flex items-center gap-1">
            <Button
              variant={filterPriority === "all" ? "default" : "outline"}
              size="sm"
              onClick={() => setFilterPriority("all")}
              className={`text-xs h-9 rounded-xl ${
                filterPriority === "all" ? "bg-blue-600 text-white" : ""
              }`}
            >
              Todos ({items.length})
            </Button>
            <Button
              variant={filterPriority === "high" ? "default" : "outline"}
              size="sm"
              onClick={() => setFilterPriority("high")}
              className={`text-xs h-9 rounded-xl ${
                filterPriority === "high"
                  ? "bg-red-600 text-white hover:bg-red-700"
                  : "text-red-700 hover:bg-red-50"
              }`}
            >
              Alta
            </Button>
            <Button
              variant={filterPriority === "medium" ? "default" : "outline"}
              size="sm"
              onClick={() => setFilterPriority("medium")}
              className={`text-xs h-9 rounded-xl ${
                filterPriority === "medium"
                  ? "bg-amber-600 text-white hover:bg-amber-700"
                  : "text-amber-700 hover:bg-amber-50"
              }`}
            >
              Média
            </Button>
            <Button
              variant={filterPriority === "low" ? "default" : "outline"}
              size="sm"
              onClick={() => setFilterPriority("low")}
              className={`text-xs h-9 rounded-xl ${
                filterPriority === "low"
                  ? "bg-emerald-600 text-white hover:bg-emerald-700"
                  : "text-emerald-700 hover:bg-emerald-50"
              }`}
            >
              Baixa
            </Button>
          </div>
        </div>

        {/* Scrollable List */}
        <div className="flex-1 overflow-y-auto space-y-2.5 pt-2 pr-1 -mr-1 max-h-[460px]">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="p-3.5 rounded-2xl border border-slate-200/90 bg-slate-50/40 hover:bg-white hover:shadow-xs transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h4 className="font-bold text-sm text-slate-900">
                    {item.clientName}
                  </h4>
                  {getPriorityBadge(item.priority)}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                  <span className="flex items-center gap-1">
                    <Phone className="h-3 w-3 text-slate-400" />
                    {item.phone}
                  </span>
                  <span>•</span>
                  <span className="font-semibold text-slate-800">
                    {formatCurrencyBRL(item.budgetAmount)}
                  </span>
                  <span>•</span>
                  <span className="flex items-center gap-1">
                    <Clock className="h-3 w-3 text-slate-400" />
                    {item.scheduledTime}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 self-end sm:self-auto">
                <Button
                  size="sm"
                  onClick={() => handleWhatsApp(item)}
                  className="h-8 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs gap-1.5 shadow-xs"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  WhatsApp
                </Button>
                {onCompleteItem && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => onCompleteItem(item.id)}
                    className="h-8 rounded-xl text-xs text-slate-600 hover:text-blue-600 hover:bg-blue-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                    Concluir
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
