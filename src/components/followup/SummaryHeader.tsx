import { DollarSign, TrendingUp, Sparkles } from "lucide-react";
import { formatCurrencyBRL } from "@/lib/follow-up-types";

interface SummaryHeaderProps {
  totalCount: number;
  totalAmount: number;
}

export function SummaryHeader({
  totalCount = 18,
  totalAmount = 21460,
}: SummaryHeaderProps) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-2">
      {/* Left Title: Daily Follow-up Count */}
      <div className="space-y-1">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          Hoje você tem{" "}
          <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-lg bg-blue-50 text-blue-600 font-bold border border-blue-200/60">
            {totalCount}
          </span>{" "}
          follow-ups
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 font-normal">
          Organize seus retornos, feche mais propostas e use a IA para priorizar contatos quentes.
        </p>
      </div>

      {/* Right: Compact, Horizontal, Discreet Total Value Card */}
      <div className="flex items-center gap-3 bg-white border border-slate-200/80 rounded-2xl px-4 py-2.5 shadow-xs hover:border-slate-300 transition-all self-start sm:self-auto">
        <div className="h-8 w-8 rounded-xl bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center shrink-0">
          <DollarSign className="h-4 w-4 stroke-[2.2]" />
        </div>
        <div className="flex flex-col">
          <span className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
            Valor total dos orçamentos
          </span>
          <div className="flex items-baseline gap-2">
            <span className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
              {formatCurrencyBRL(totalAmount)}
            </span>
            <span className="text-[11px] font-medium text-emerald-600 bg-emerald-50 px-1.5 py-0.2 rounded-md border border-emerald-100 flex items-center gap-0.5">
              <TrendingUp className="h-3 w-3" />
              18 no funil
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
