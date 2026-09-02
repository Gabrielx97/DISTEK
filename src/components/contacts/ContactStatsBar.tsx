import {
  Users,
  Smartphone,
  Phone,
  Mail,
  CopyX,
  CheckCircle2,
  Zap,
} from "lucide-react";
import type { ContactStats } from "@/lib/types";

interface ContactStatsBarProps {
  stats: ContactStats;
}

export function ContactStatsBar({ stats }: ContactStatsBarProps) {
  const cards = [
    {
      label: "PRONTOS P/ EXPORT",
      value: stats.readyToExport,
      icon: CheckCircle2,
      color: "text-emerald-400 bg-emerald-950/60 border-emerald-500/40 shadow-[0_0_15px_rgba(16,185,129,0.2)]",
      highlight: true,
      subtext: "100% validados",
    },
    {
      label: "WHATSAPP / CELULAR",
      value: stats.mobilePhones,
      icon: Smartphone,
      color: "text-cyan-400 bg-cyan-950/60 border-cyan-500/40 shadow-[0_0_15px_rgba(6,182,212,0.15)]",
      highlight: false,
      subtext: "DDI + 9º dígito",
    },
    {
      label: "LINHAS FIXAS",
      value: stats.landlinePhones,
      icon: Phone,
      color: "text-blue-400 bg-blue-950/60 border-blue-500/40",
      highlight: false,
      subtext: "comercial/resid.",
    },
    {
      label: "E-MAILS VÁLIDOS",
      value: stats.withEmail,
      icon: Mail,
      color: "text-purple-400 bg-purple-950/60 border-purple-500/40",
      highlight: false,
      subtext: "endereços únicos",
    },
    {
      label: "DUPLICADOS",
      value: stats.duplicates,
      icon: CopyX,
      color: "text-amber-400 bg-amber-950/60 border-amber-500/40",
      highlight: false,
      subtext: "limpos da lista",
    },
    {
      label: "TOTAL DE LINHAS",
      value: stats.totalRows,
      icon: Users,
      color: "text-slate-400 bg-slate-900/60 border-slate-700/60",
      highlight: false,
      subtext: "planilha original",
    },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 font-mono">
      {cards.map((card, idx) => {
        const Icon = card.icon;
        return (
          <div
            key={idx}
            className={`p-4 rounded-2xl border transition-all duration-300 relative overflow-hidden backdrop-blur-xl ${
              card.highlight
                ? "bg-slate-950/90 border-emerald-400/50 shadow-[0_0_25px_rgba(16,185,129,0.15)]"
                : "bg-slate-950/70 border-border/60 hover:border-slate-700 hover:bg-slate-900/80"
            }`}
          >
            {card.highlight && (
              <div className="absolute top-0 right-0 h-full w-24 bg-gradient-to-l from-emerald-500/10 to-transparent pointer-events-none" />
            )}

            <div className="flex items-center justify-between gap-1 mb-2">
              <span className="text-[10px] tracking-wider text-muted-foreground font-semibold uppercase truncate">
                {card.label}
              </span>
              <div
                className={`h-7 w-7 rounded-lg flex items-center justify-center border shrink-0 ${card.color}`}
              >
                <Icon className="h-3.5 w-3.5" />
              </div>
            </div>

            <div className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground font-sans">
              {card.value}
            </div>

            <div className="text-[10px] text-muted-foreground mt-1 truncate">
              {card.subtext}
            </div>
          </div>
        );
      })}
    </div>
  );
}
