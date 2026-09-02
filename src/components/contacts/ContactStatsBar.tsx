import {
  Users,
  Smartphone,
  Phone,
  Mail,
  CopyX,
  CheckCircle2,
} from "lucide-react";
import type { ContactStats } from "@/lib/types";

interface ContactStatsBarProps {
  stats: ContactStats;
}

export function ContactStatsBar({ stats }: ContactStatsBarProps) {
  const cards = [
    {
      label: "Prontos p/ Exportar",
      value: stats.readyToExport,
      icon: CheckCircle2,
      color: "text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800",
      highlight: true,
    },
    {
      label: "Celular / WhatsApp",
      value: stats.mobilePhones,
      icon: Smartphone,
      color: "text-teal-600 bg-teal-50 dark:bg-teal-950/40 border-teal-200 dark:border-teal-800",
      highlight: false,
    },
    {
      label: "Telefones Fixos",
      value: stats.landlinePhones,
      icon: Phone,
      color: "text-blue-600 bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800",
      highlight: false,
    },
    {
      label: "Com E-mail",
      value: stats.withEmail,
      icon: Mail,
      color: "text-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-800",
      highlight: false,
    },
    {
      label: "Duplicados",
      value: stats.duplicates,
      icon: CopyX,
      color: "text-amber-600 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800",
      highlight: false,
    },
    {
      label: "Total na Planilha",
      value: stats.totalRows,
      icon: Users,
      color: "text-slate-600 bg-slate-50 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800",
      highlight: false,
    },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
      {cards.map((card, idx) => {
        const Icon = card.icon;
        return (
          <div
            key={idx}
            className={`p-3 rounded-xl border transition-all ${
              card.highlight
                ? "bg-gradient-to-br from-emerald-500/10 via-teal-500/5 to-transparent border-emerald-500/30 shadow-xs"
                : "bg-card border-border"
            }`}
          >
            <div className="flex items-center justify-between gap-1 mb-1">
              <span className="text-[11px] font-medium text-muted-foreground truncate">
                {card.label}
              </span>
              <div
                className={`h-6 w-6 rounded-md flex items-center justify-center border shrink-0 ${card.color}`}
              >
                <Icon className="h-3.5 w-3.5" />
              </div>
            </div>
            <div className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              {card.value}
            </div>
          </div>
        );
      })}
    </div>
  );
}
