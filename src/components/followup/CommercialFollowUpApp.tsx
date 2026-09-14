import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  CircleDollarSign,
  Clock3,
  Flame,
  ImagePlus,
  LayoutDashboard,
  Medal,
  Phone,
  Search,
  Settings,
  Snowflake,
  Sparkles,
  Target,
  ThermometerSun,
  Trophy,
  Upload,
  UserRound,
  Users,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { performCasaDoAcoOCR } from "@/lib/ocr-parser";
import {
  INITIAL_DAILY_QUEUE,
  SELLERS,
  formatCurrencyBRL,
  priorityLabel,
  toDateKey,
  type FollowUpItem,
  type FollowUpPriority,
  type FollowUpReason,
  type SellerRankingRow,
} from "@/lib/follow-up-types";

const STORAGE_KEY = "casa-do-aco-followup-v5";
type AppTab = "Painel" | "Novo follow-up" | "Follow-ups" | "Clientes" | "Ranking" | "Relatórios" | "Configurações";
type QueueFilter = "todos" | "hoje" | "amanha" | "data" | "atrasados" | "quentes" | "vendidos" | "perdidos";
type FollowUpOutcome = "won" | "no-answer" | "later" | "lost";
type ScheduleMode = "today" | "tomorrow" | "custom";

const reasons: FollowUpReason[] = ["Vai pensar", "Sem dinheiro", "Vai falar com a esposa", "Não atendeu", "Pediu desconto"];
const priorities: FollowUpPriority[] = ["high", "medium", "low"];

const VALID_DDDS = new Set([
  "11", "12", "13", "14", "15", "16", "17", "18", "19",
  "21", "22", "24", "27", "28",
  "31", "32", "33", "34", "35", "37", "38",
  "41", "42", "43", "44", "45", "46", "47", "48", "49",
  "51", "53", "54", "55",
  "61", "62", "63", "64", "65", "66", "67", "68", "69",
  "71", "73", "74", "75", "77", "79",
  "81", "82", "83", "84", "85", "86", "87", "88", "89",
  "91", "92", "93", "94", "95", "96", "97", "98", "99",
]);

const moneyToNumber = (value: string) => {
  const parsed = Number(value.replace(/R\$/gi, "").replace(/\s/g, "").replace(/\./g, "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : 0;
};

function tomorrowKey(): string {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return toDateKey(date);
}

function formatDateKeyBR(value?: string): string {
  if (!value) return "Sem data";
  const [year, month, day] = value.split("-");
  if (!year || !month || !day) return value;
  return `${day}/${month}/${year}`;
}

function scheduleLabel(value: string | undefined, todayKey: string): string {
  if (!value) return "Sem data";
  if (value === todayKey) return "Hoje";
  if (value === tomorrowKey()) return "Amanhã";
  return formatDateKeyBR(value);
}

function formatBrazilPhoneInput(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  if (digits.length <= 2) return digits ? `(${digits}` : "";
  const ddd = digits.slice(0, 2);
  const rest = digits.slice(2);
  if (digits.length <= 10) {
    const first = rest.slice(0, 4);
    const last = rest.slice(4, 8);
    return `(${ddd}) ${first}${last ? `-${last}` : ""}`;
  }
  const first = rest.slice(0, 5);
  const last = rest.slice(5, 9);
  return `(${ddd}) ${first}${last ? `-${last}` : ""}`;
}

function validateBrazilPhone(value: string): { valid: boolean; message: string } {
  const digits = value.replace(/\D/g, "");
  if (digits.length !== 10 && digits.length !== 11) return { valid: false, message: "Informe DDD + 8 ou 9 dígitos." };
  const ddd = digits.slice(0, 2);
  if (!VALID_DDDS.has(ddd)) return { valid: false, message: "DDD brasileiro inválido." };
  if (digits.length === 11 && digits[2] !== "9") return { valid: false, message: "Celular com 11 dígitos deve começar com 9 após o DDD." };
  return { valid: true, message: "Telefone válido." };
}

function formatDateInput(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function validateBudgetDate(value: string): { valid: boolean; message: string } {
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(value)) return { valid: false, message: "Use DD/MM/AAAA." };
  const [dayRaw, monthRaw, yearRaw] = value.split("/");
  const day = Number(dayRaw);
  const month = Number(monthRaw);
  const year = Number(yearRaw);
  const currentYear = new Date().getFullYear();
  if (year < currentYear) return { valid: false, message: `O ano deve ser ${currentYear} ou futuro.` };
  if (month < 1 || month > 12) return { valid: false, message: "Mês inválido." };
  const maxDay = new Date(year, month, 0).getDate();
  if (day < 1 || day > maxDay) return { valid: false, message: "Dia inválido para esse mês." };
  return { valid: true, message: "Data válida." };
}

const priorityClasses: Record<FollowUpPriority, string> = {
  high: "border-rose-500/30 bg-rose-500/10 text-rose-300",
  medium: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  low: "border-sky-500/30 bg-sky-500/10 text-sky-300",
};

function loadItems(): FollowUpItem[] {
  if (typeof window === "undefined") return INITIAL_DAILY_QUEUE;
  try {
    const current = window.localStorage.getItem(STORAGE_KEY);
    if (current) return JSON.parse(current) as FollowUpItem[];
    const previous = window.localStorage.getItem("casa-do-aco-followup-v4");
    return previous ? (JSON.parse(previous) as FollowUpItem[]) : INITIAL_DAILY_QUEUE;
  } catch {
    return INITIAL_DAILY_QUEUE;
  }
}

function temperatureIcon(priority: FollowUpPriority) {
  if (priority === "high") return <Flame className="h-3.5 w-3.5" />;
  if (priority === "medium") return <ThermometerSun className="h-3.5 w-3.5" />;
  return <Snowflake className="h-3.5 w-3.5" />;
}

function TemperatureBadge({ priority }: { priority: FollowUpPriority }) {
  return <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-semibold ${priorityClasses[priority]}`}>{temperatureIcon(priority)}{priorityLabel(priority)}</span>;
}

function calculateRanking(items: FollowUpItem[], todayKey: string): SellerRankingRow[] {
  const sellerNames = new Set<string>([...SELLERS, ...items.map((item) => item.sellerName || "Sem vendedor")]);
  return Array.from(sellerNames).map((sellerName) => {
    const sellerItems = items.filter((item) => (item.sellerName || "Sem vendedor") === sellerName);
    const completed = sellerItems.filter((item) => ["completed", "won", "lost"].includes(item.status));
    const won = sellerItems.filter((item) => item.status === "won");
    const revenue = won.reduce((sum, item) => sum + (item.convertedAmount || item.budgetAmount), 0);
    const overdue = sellerItems.filter((item) => ["pending", "rescheduled"].includes(item.status) && !!item.scheduledDate && item.scheduledDate < todayKey).length;
    const completionRate = sellerItems.length ? (completed.length / sellerItems.length) * 100 : 0;
    const conversionRate = completed.length ? (won.length / completed.length) * 100 : 0;
    const score = Math.max(0, Math.round(completed.length * 10 + won.length * 35 + revenue / 200 - overdue * 4));
    return { sellerName, totalFollowUps: sellerItems.length, completedFollowUps: completed.length, conversions: won.length, recoveredRevenue: revenue, completionRate, conversionRate, overdue, score };
  }).sort((a, b) => b.score - a.score || b.recoveredRevenue - a.recoveredRevenue);
}

function MetricCard({ title, value, subtitle, icon }: { title: string; value: string; subtitle: string; icon: ReactNode }) {
  return <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4"><div className="flex items-start justify-between gap-3"><div><p className="text-xs text-slate-500">{title}</p><p className="mt-2 text-2xl font-black text-white">{value}</p><p className="mt-1 text-[11px] text-slate-600">{subtitle}</p></div><span className="grid h-10 w-10 place-items-center rounded-xl border border-blue-500/20 bg-blue-500/10 text-blue-300">{icon}</span></div></div>;
}

export function CommercialFollowUpApp() {
  const [items, setItems] = useState<FollowUpItem[]>(loadItems);
  const [activeTab, setActiveTab] = useState<AppTab>("Painel");
  const todayKey = toDateKey(new Date());
  const ranking = useMemo(() => calculateRanking(items, todayKey), [items, todayKey]);

  useEffect(() => {
    if (typeof window !== "undefined") window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  }, [items]);

  const active = items.filter((item) => ["pending", "rescheduled"].includes(item.status));
  const today = active.filter((item) => item.scheduledDate === todayKey);
  const overdue = active.filter((item) => !!item.scheduledDate && item.scheduledDate < todayKey);
  const hot = active.filter((item) => item.priority === "high");
  const won = items.filter((item) => item.status === "won");
  const recovered = won.reduce((sum, item) => sum + (item.convertedAmount || item.budgetAmount), 0);
  const opportunity = active.reduce((sum, item) => sum + item.budgetAmount, 0);

  const updateItem = (id: string, patch: Partial<FollowUpItem>) => setItems((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item));

  const applyOutcome = (item: FollowUpItem, outcome: FollowUpOutcome, returnDate?: string) => {
    const now = new Date();
    const common = { attempts: (item.attempts || 0) + 1, lastContactAt: now.toISOString() };

    if (outcome === "won") {
      updateItem(item.id, { ...common, status: "won", convertedAmount: item.budgetAmount, completedAt: now.toISOString() });
      toast.success("Venda recuperada!", { description: `${item.clientName} foi marcado como compra concluída.` });
      return;
    }

    if (outcome === "lost") {
      updateItem(item.id, { ...common, status: "lost", completedAt: now.toISOString() });
      toast.info("Follow-up encerrado como perdido.");
      return;
    }

    if (outcome === "no-answer") {
      updateItem(item.id, { ...common, status: "rescheduled", scheduledDate: tomorrowKey(), scheduledTime: "09:00" });
      toast.info("Cliente não respondeu", { description: "Próxima tentativa agendada para amanhã às 09:00." });
      return;
    }

    if (!returnDate) {
      toast.error("Escolha a data para retornar ao cliente.");
      return;
    }
    updateItem(item.id, { ...common, status: "rescheduled", scheduledDate: returnDate, scheduledTime: "09:00" });
    toast.success("Próximo contato agendado.", { description: `Retorno em ${formatDateKeyBR(returnDate)}.` });
  };

  const nav: Array<{ label: AppTab; icon: ReactNode }> = [
    { label: "Painel", icon: <LayoutDashboard className="h-4 w-4" /> },
    { label: "Novo follow-up", icon: <Sparkles className="h-4 w-4" /> },
    { label: "Follow-ups", icon: <Clock3 className="h-4 w-4" /> },
    { label: "Clientes", icon: <Users className="h-4 w-4" /> },
    { label: "Ranking", icon: <Trophy className="h-4 w-4" /> },
    { label: "Relatórios", icon: <BarChart3 className="h-4 w-4" /> },
    { label: "Configurações", icon: <Settings className="h-4 w-4" /> },
  ];

  return <div className="min-h-screen bg-[#05070a] text-slate-100">
    <header className="sticky top-0 z-40 border-b border-slate-800 bg-[#05070a]/95 backdrop-blur-xl"><div className="mx-auto flex min-h-16 max-w-[1500px] items-center gap-5 px-4 lg:px-7">
      <button onClick={() => setActiveTab("Painel")} className="flex shrink-0 items-center gap-2.5"><span className="grid h-9 w-9 place-items-center rounded-xl border border-blue-500/30 bg-blue-500/10 text-blue-400"><Target className="h-5 w-5" /></span><div className="text-left"><div className="font-black text-white">FollowUp <span className="text-blue-400">PRO</span></div><div className="text-[9px] uppercase tracking-[.18em] text-slate-600">Casa do Aço</div></div></button>
      <nav className="hidden flex-1 items-center gap-1 overflow-x-auto lg:flex">{nav.map((item) => <button key={item.label} onClick={() => setActiveTab(item.label)} className={`flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold ${activeTab === item.label ? "bg-blue-500/10 text-blue-300" : "text-slate-500 hover:bg-slate-900 hover:text-slate-200"}`}>{item.icon}{item.label}{item.label === "Follow-ups" && active.length > 0 && <span className="rounded-full bg-blue-500/15 px-1.5 py-0.5 text-[9px]">{active.length}</span>}</button>)}</nav>
      <div className="ml-auto text-right"><p className="text-xs font-bold text-white">Modo Líder</p><p className="text-[10px] text-slate-600">Gestão comercial</p></div>
    </div><div className="flex gap-1 overflow-x-auto border-t border-slate-900 px-3 py-2 lg:hidden">{nav.map((item) => <button key={item.label} onClick={() => setActiveTab(item.label)} className={`shrink-0 rounded-lg px-3 py-1.5 text-[11px] ${activeTab === item.label ? "bg-blue-500/15 text-blue-300" : "text-slate-500"}`}>{item.label}</button>)}</div></header>

    <main className="mx-auto max-w-[1500px] px-4 py-6 lg:px-7 lg:py-8">
      {activeTab === "Painel" && <Dashboard items={items} todayKey={todayKey} today={today} overdue={overdue} hot={hot} active={active} recovered={recovered} opportunity={opportunity} ranking={ranking} onNew={() => setActiveTab("Novo follow-up")} onQueue={() => setActiveTab("Follow-ups")} onOutcome={applyOutcome} />}
      {activeTab === "Novo follow-up" && <NewFollowUp onSave={(item) => { setItems((current) => [item, ...current]); setActiveTab("Follow-ups"); }} />}
      {activeTab === "Follow-ups" && <FollowUps items={items} todayKey={todayKey} onOutcome={applyOutcome} />}
      {activeTab === "Clientes" && <Clients items={items} />}
      {activeTab === "Ranking" && <Ranking ranking={ranking} />}
      {activeTab === "Relatórios" && <Reports items={items} ranking={ranking} />}
      {activeTab === "Configurações" && <SettingsView onReset={() => { setItems(INITIAL_DAILY_QUEUE); toast.success("Dados de demonstração restaurados"); }} />}
    </main>
  </div>;
}

function Dashboard({ items, todayKey, today, overdue, hot, active, recovered, opportunity, ranking, onNew, onQueue, onOutcome }: { items: FollowUpItem[]; todayKey: string; today: FollowUpItem[]; overdue: FollowUpItem[]; hot: FollowUpItem[]; active: FollowUpItem[]; recovered: number; opportunity: number; ranking: SellerRankingRow[]; onNew: () => void; onQueue: () => void; onOutcome: (item: FollowUpItem, outcome: FollowUpOutcome, returnDate?: string) => void }) {
  const queue = [...overdue, ...today.filter((item) => !overdue.some((o) => o.id === item.id))].slice(0, 8);
  return <div className="space-y-6">
    <section className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between"><div><p className="text-xs font-semibold uppercase tracking-[.18em] text-blue-400">Central de execução</p><h1 className="mt-2 text-3xl font-black tracking-tight text-white">Follow-up que vira venda.</h1><p className="mt-2 max-w-2xl text-sm text-slate-500">O vendedor executa o contato, informa o resultado e só então o sistema encerra ou agenda a próxima ação.</p></div><button onClick={onNew} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-bold text-white hover:bg-blue-500"><ImagePlus className="h-4 w-4" />Adicionar orçamento</button></section>
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><MetricCard title="Para hoje" value={String(today.length + overdue.length)} subtitle={`${overdue.length} atrasado(s)`} icon={<Clock3 className="h-5 w-5" />} /><MetricCard title="Clientes quentes" value={String(hot.length)} subtitle="prioridade máxima" icon={<Flame className="h-5 w-5" />} /><MetricCard title="Oportunidade ativa" value={formatCurrencyBRL(opportunity)} subtitle={`${active.length} orçamentos abertos`} icon={<CircleDollarSign className="h-5 w-5" />} /><MetricCard title="Valor recuperado" value={formatCurrencyBRL(recovered)} subtitle={`${items.filter((i) => i.status === "won").length} vendas recuperadas`} icon={<CheckCircle2 className="h-5 w-5" />} /></section>
    <section className="grid gap-5 xl:grid-cols-[1fr_340px]"><div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/60"><div className="flex items-center justify-between border-b border-slate-800 px-5 py-4"><div><h2 className="font-bold text-white">Fila prioritária</h2><p className="text-[11px] text-slate-500">Atrasados e agenda do dia.</p></div><button onClick={onQueue} className="text-xs font-semibold text-blue-400">Ver todos</button></div><div className="divide-y divide-slate-900">{queue.length ? queue.map((item) => <QueueRow key={item.id} item={item} todayKey={todayKey} onOutcome={onOutcome} />) : <div className="p-10 text-center text-sm text-slate-600">Fila limpa por enquanto.</div>}</div></div>
    <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-5"><div className="flex items-center justify-between"><div><h2 className="font-bold text-white">Ranking comercial</h2><p className="text-[11px] text-slate-500">Execução + conversão + valor</p></div><Medal className="h-5 w-5 text-amber-400" /></div><div className="mt-4 space-y-3">{ranking.slice(0, 4).map((row, index) => <div key={row.sellerName} className="rounded-xl border border-slate-800 bg-slate-900/50 p-3"><div className="flex items-center gap-3"><div className={`grid h-8 w-8 place-items-center rounded-lg text-xs font-black ${index === 0 ? "bg-amber-500/15 text-amber-300" : "bg-slate-800 text-slate-400"}`}>{index + 1}</div><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{row.sellerName}</p><p className="text-[10px] text-slate-600">{row.completedFollowUps} concluídos • {row.conversions} vendas</p></div><div className="text-right"><p className="font-black">{row.score}</p><p className="text-[9px] text-slate-600">PTS</p></div></div></div>)}</div></div></section>
  </div>;
}

function QueueRow({ item, todayKey, onOutcome }: { item: FollowUpItem; todayKey: string; onOutcome: (item: FollowUpItem, outcome: FollowUpOutcome, returnDate?: string) => void }) {
  const [open, setOpen] = useState(false);
  const [returnDate, setReturnDate] = useState(tomorrowKey());
  const isActive = ["pending", "rescheduled"].includes(item.status);
  const isWon = item.status === "won";
  const isLost = item.status === "lost";
  const isOverdue = !!item.scheduledDate && item.scheduledDate < todayKey && isActive;

  const runOutcome = (outcome: FollowUpOutcome) => {
    onOutcome(item, outcome, outcome === "later" ? returnDate : undefined);
    setOpen(false);
  };

  return <div className={`p-4 ${isLost ? "bg-red-950/5" : isWon ? "bg-emerald-950/5" : ""}`}><div className="flex flex-col gap-4 lg:flex-row lg:items-center"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="truncate text-sm font-bold text-slate-200">{item.clientName}</p><TemperatureBadge priority={item.priority} />{isWon && <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[10px] font-black text-emerald-300"><CheckCircle2 className="h-3 w-3" />VENDIDO</span>}{isLost && <span className="inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/10 px-2 py-1 text-[10px] font-black text-red-300"><XCircle className="h-3 w-3" />PERDIDO</span>}{isOverdue && <span className="rounded-full bg-red-500/10 px-2 py-1 text-[10px] font-bold text-red-300">ATRASADO</span>}</div><div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500"><span>{item.phone}</span><span>{formatCurrencyBRL(item.budgetAmount)}</span><span>{item.reason}</span><span>{item.sellerName || "Sem vendedor"}</span></div></div><div className="flex items-center gap-3"><div className="text-right"><p className="text-xs font-semibold text-slate-300">{scheduleLabel(item.scheduledDate, todayKey)}</p><p className="text-[10px] text-slate-600">{item.scheduledTime}</p></div>{isActive ? <button onClick={() => setOpen((value) => !value)} className="rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-black text-white hover:bg-blue-500">Fazer follow-up</button> : isWon ? <span className="inline-flex min-w-[118px] items-center justify-center gap-1.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-2.5 text-xs font-black text-emerald-300"><CheckCircle2 className="h-4 w-4" />VENDIDO</span> : isLost ? <span className="inline-flex min-w-[118px] items-center justify-center gap-1.5 rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-2.5 text-xs font-black text-red-300"><XCircle className="h-4 w-4" />PERDIDO</span> : <span className="inline-flex min-w-[118px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-bold text-slate-400">CONCLUÍDO</span>}</div></div>
    {open && <div className="mt-4 rounded-xl border border-slate-800 bg-[#080b10] p-4"><p className="text-xs font-bold text-white">Qual foi o resultado deste contato?</p><p className="mt-1 text-[11px] text-slate-600">O sistema só reagenda quando o resultado pedir uma nova tentativa.</p><div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4"><button onClick={() => runOutcome("won")} className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-left text-xs font-bold text-emerald-300">Comprou<span className="mt-1 block text-[10px] font-normal text-emerald-400/60">Encerra e conta conversão</span></button><button onClick={() => runOutcome("no-answer")} className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-left text-xs font-bold text-amber-300">Não respondeu<span className="mt-1 block text-[10px] font-normal text-amber-400/60">Nova tentativa amanhã 09:00</span></button><button onClick={() => runOutcome("lost")} className="rounded-xl border border-red-500/25 bg-red-500/10 p-3 text-left text-xs font-bold text-red-300">Perdeu<span className="mt-1 block text-[10px] font-normal text-red-400/60">Encerra sem conversão</span></button><div className="rounded-xl border border-blue-500/25 bg-blue-500/10 p-3"><p className="text-xs font-bold text-blue-300">Retornar depois</p><input type="date" min={todayKey} value={returnDate} onChange={(e) => setReturnDate(e.target.value)} className="mt-2 h-8 w-full rounded-lg border border-blue-500/20 bg-black/20 px-2 text-[11px] text-blue-100" /><button onClick={() => runOutcome("later")} className="mt-2 w-full rounded-lg bg-blue-600 px-2 py-1.5 text-[10px] font-bold text-white">Agendar</button></div></div></div>}
  </div>;
}

function NewFollowUp({ onSave }: { onSave: (item: FollowUpItem) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [clientName, setClientName] = useState("");
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [budgetDate, setBudgetDate] = useState("");
  const [reason, setReason] = useState<FollowUpReason>("Vai pensar");
  const [priority, setPriority] = useState<FollowUpPriority>("high");
  const [seller, setSeller] = useState<string>(SELLERS[0]);
  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>("today");
  const [customScheduleDate, setCustomScheduleDate] = useState(toDateKey(new Date()));
  const phoneValidation = validateBrazilPhone(phone);
  const dateValidation = validateBudgetDate(budgetDate);
  const todayKey = toDateKey(new Date());
  const firstFollowUpDate = scheduleMode === "today" ? todayKey : scheduleMode === "tomorrow" ? tomorrowKey() : customScheduleDate;

  const processFile = async (file: File | Blob) => {
    if (file instanceof File && !file.type.startsWith("image/")) { toast.error("Envie uma imagem ou print do orçamento."); return; }
    setLoading(true); setProgress(5);
    const reader = new FileReader(); reader.onload = () => setImageSrc(reader.result as string); reader.readAsDataURL(file);
    try {
      const result = await performCasaDoAcoOCR(file, setProgress);
      setClientName(result.clientName);
      setPhone(formatBrazilPhoneInput(result.phone));
      setAmount(result.budgetAmount);
      setBudgetDate(formatDateInput(result.budgetDate));
      const count = Object.values(result.fieldsDetected).filter(Boolean).length;
      if (count === 4) toast.success("4 campos extraídos. Confira e confirme."); else toast.info(`${count}/4 campos lidos. Complete o restante manualmente.`);
    } catch { toast.error("Não foi possível ler o orçamento."); }
    finally { setLoading(false); setProgress(100); }
  };

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const file = Array.from(event.clipboardData?.files || [])[0];
      if (file?.type.startsWith("image/")) { event.preventDefault(); processFile(file); }
    };
    window.addEventListener("paste", onPaste); return () => window.removeEventListener("paste", onPaste);
  }, []);

  const save = () => {
    const numericAmount = moneyToNumber(amount);
    if (!clientName.trim()) { toast.error("Informe o nome do cliente."); return; }
    if (!phoneValidation.valid) { toast.error(phoneValidation.message); return; }
    if (!numericAmount) { toast.error("Informe um valor de orçamento válido."); return; }
    if (!dateValidation.valid) { toast.error(dateValidation.message); return; }
    if (!firstFollowUpDate || firstFollowUpDate < todayKey) { toast.error("A data do follow-up deve ser hoje ou uma data futura."); return; }

    const item: FollowUpItem = {
      id: `fup-${Date.now()}`,
      clientName: clientName.trim(),
      phone: formatBrazilPhoneInput(phone),
      budgetAmount: numericAmount,
      budgetDate: budgetDate.trim(),
      reason,
      priority,
      scheduledDate: firstFollowUpDate,
      scheduledTime: "09:00",
      status: "pending",
      sellerName: seller,
      attempts: 0,
      createdAt: new Date().toISOString(),
      ...(imageSrc ? { quoteImage: imageSrc } : {}),
    };
    onSave(item);
    const when = firstFollowUpDate === todayKey ? "hoje" : firstFollowUpDate === tomorrowKey() ? "amanhã" : `em ${formatDateKeyBR(firstFollowUpDate)}`;
    toast.success("Follow-up criado", { description: `${clientName} entrou na agenda de ${seller} para ${when}.` });
  };

  const drop = (event: DragEvent<HTMLDivElement>) => { event.preventDefault(); setDragging(false); const file = event.dataTransfer.files?.[0]; if (file) processFile(file); };

  return <div className="space-y-6"><div><p className="text-xs font-semibold uppercase tracking-[.18em] text-blue-400">Novo follow-up</p><h1 className="mt-2 text-3xl font-black text-white">Orçamento → próxima ação.</h1><p className="mt-2 text-sm text-slate-500">Cadastre o orçamento e escolha exatamente quando ele deve entrar na fila de follow-up.</p></div>
    <div className="grid gap-5 xl:grid-cols-[1fr_1.05fr]"><div onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={drop} onClick={() => inputRef.current?.click()} className={`min-h-[520px] cursor-pointer rounded-2xl border-2 border-dashed p-5 ${dragging ? "border-blue-500 bg-blue-500/5" : "border-slate-800 bg-slate-950/60"}`}><input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; if (file) processFile(file); }} />{imageSrc ? <div className="relative flex h-full min-h-[470px] items-center justify-center overflow-hidden rounded-xl bg-black"><img src={imageSrc} alt="Orçamento" className="max-h-[470px] w-full object-contain" />{loading && <div className="absolute inset-0 grid place-items-center bg-black/70"><div className="text-center"><Sparkles className="mx-auto h-8 w-8 animate-pulse text-blue-400" /><p className="mt-3 text-sm font-bold">Lendo orçamento… {progress}%</p></div></div>}</div> : <div className="flex min-h-[470px] flex-col items-center justify-center text-center"><span className="grid h-16 w-16 place-items-center rounded-2xl border border-blue-500/20 bg-blue-500/10 text-blue-300"><Upload className="h-7 w-7" /></span><p className="mt-5 font-bold text-white">Cole o print com Ctrl+V</p><p className="mt-2 max-w-sm text-xs leading-relaxed text-slate-500">Ou clique/arraste uma imagem do orçamento.</p></div>}</div>
    <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-5"><h2 className="font-bold text-white">Confirme os dados</h2><p className="mt-1 text-xs text-slate-500">Campos inválidos não entram na agenda.</p><div className="mt-5 grid gap-4 sm:grid-cols-2"><label className="space-y-1.5"><span className="text-[11px] font-semibold text-slate-500">Cliente</span><input value={clientName} onChange={(e) => setClientName(e.target.value)} className="h-11 w-full rounded-xl border border-slate-800 bg-[#080b10] px-3 text-sm font-semibold text-white outline-none focus:border-blue-500" /></label><label className="space-y-1.5"><span className="text-[11px] font-semibold text-slate-500">Telefone com DDD</span><input inputMode="numeric" value={phone} onChange={(e) => setPhone(formatBrazilPhoneInput(e.target.value))} placeholder="(92) 99999-9999" className={`h-11 w-full rounded-xl border bg-[#080b10] px-3 text-sm font-semibold text-white outline-none ${phone && !phoneValidation.valid ? "border-red-500/60" : "border-slate-800 focus:border-blue-500"}`} /><p className={`text-[10px] ${phone && !phoneValidation.valid ? "text-red-400" : "text-slate-600"}`}>{phone ? phoneValidation.message : "DDD válido + 8 ou 9 dígitos."}</p></label><label className="space-y-1.5"><span className="text-[11px] font-semibold text-slate-500">Valor do orçamento</span><input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="3.870,00" className="h-11 w-full rounded-xl border border-slate-800 bg-[#080b10] px-3 text-sm font-semibold text-white outline-none focus:border-blue-500" /></label><label className="space-y-1.5"><span className="text-[11px] font-semibold text-slate-500">Data do orçamento</span><input inputMode="numeric" value={budgetDate} onChange={(e) => setBudgetDate(formatDateInput(e.target.value))} placeholder="DD/MM/AAAA" className={`h-11 w-full rounded-xl border bg-[#080b10] px-3 text-sm font-semibold text-white outline-none ${budgetDate && !dateValidation.valid ? "border-red-500/60" : "border-slate-800 focus:border-blue-500"}`} /><p className={`text-[10px] ${budgetDate && !dateValidation.valid ? "text-red-400" : "text-slate-600"}`}>{budgetDate ? dateValidation.message : `Somente DD/MM/AAAA; ano ${new Date().getFullYear()} ou futuro.`}</p></label></div>
    <div className="mt-6"><p className="text-[11px] font-semibold text-slate-500">Motivo da não compra</p><div className="mt-2 flex flex-wrap gap-2">{reasons.map((value) => <button key={value} onClick={() => setReason(value)} className={`rounded-xl border px-3 py-2 text-xs font-semibold ${reason === value ? "border-blue-500 bg-blue-500/15 text-blue-300" : "border-slate-800 bg-slate-900 text-slate-400"}`}>{value}</button>)}</div></div>
    <div className="mt-5"><p className="text-[11px] font-semibold text-slate-500">Temperatura</p><div className="mt-2 grid grid-cols-3 gap-2">{priorities.map((value) => <button key={value} onClick={() => setPriority(value)} className={`rounded-xl border p-3 text-xs font-bold ${priority === value ? priorityClasses[value] : "border-slate-800 bg-slate-900 text-slate-500"}`}>{priorityLabel(value)}</button>)}</div></div>
    <div className="mt-5"><p className="text-[11px] font-semibold text-slate-500">Quando fazer o primeiro follow-up?</p><div className="mt-2 grid grid-cols-3 gap-2"><button onClick={() => setScheduleMode("today")} className={`rounded-xl border p-3 text-xs font-bold ${scheduleMode === "today" ? "border-blue-500 bg-blue-500/15 text-blue-300" : "border-slate-800 bg-slate-900 text-slate-500"}`}>Hoje</button><button onClick={() => setScheduleMode("tomorrow")} className={`rounded-xl border p-3 text-xs font-bold ${scheduleMode === "tomorrow" ? "border-blue-500 bg-blue-500/15 text-blue-300" : "border-slate-800 bg-slate-900 text-slate-500"}`}>Amanhã</button><button onClick={() => setScheduleMode("custom")} className={`rounded-xl border p-3 text-xs font-bold ${scheduleMode === "custom" ? "border-blue-500 bg-blue-500/15 text-blue-300" : "border-slate-800 bg-slate-900 text-slate-500"}`}>Data personalizada</button></div>{scheduleMode === "custom" && <input type="date" min={todayKey} value={customScheduleDate} onChange={(e) => setCustomScheduleDate(e.target.value)} className="mt-3 h-11 w-full rounded-xl border border-slate-800 bg-[#080b10] px-3 text-sm text-white" />}<p className="mt-2 text-[10px] text-slate-600">Este orçamento aparecerá em Follow-ups → {firstFollowUpDate === todayKey ? "Hoje" : firstFollowUpDate === tomorrowKey() ? "Amanhã" : formatDateKeyBR(firstFollowUpDate)}.</p></div>
    <label className="mt-5 block space-y-1.5"><span className="text-[11px] font-semibold text-slate-500">Vendedor responsável</span><select value={seller} onChange={(e) => setSeller(e.target.value)} className="h-11 w-full rounded-xl border border-slate-800 bg-[#080b10] px-3 text-sm text-white">{SELLERS.map((value) => <option key={value}>{value}</option>)}</select></label>
    <button onClick={save} className="mt-6 h-12 w-full rounded-xl bg-blue-600 text-sm font-black text-white hover:bg-blue-500">Salvar e colocar na agenda</button></div></div></div>;
}

function FollowUps({ items, todayKey, onOutcome }: { items: FollowUpItem[]; todayKey: string; onOutcome: (item: FollowUpItem, outcome: FollowUpOutcome, returnDate?: string) => void }) {
  const [filter, setFilter] = useState<QueueFilter>("hoje");
  const [search, setSearch] = useState("");
  const [filterDate, setFilterDate] = useState(tomorrowKey());
  const activeStatuses = ["pending", "rescheduled"];
  const tomorrow = tomorrowKey();
  const todayCount = items.filter((item) => item.scheduledDate === todayKey && activeStatuses.includes(item.status)).length;
  const tomorrowCount = items.filter((item) => item.scheduledDate === tomorrow && activeStatuses.includes(item.status)).length;
  const soldCount = items.filter((item) => item.status === "won").length;
  const lostCount = items.filter((item) => item.status === "lost").length;

  const statusRank = (item: FollowUpItem) => {
    if (activeStatuses.includes(item.status)) return 0;
    if (item.status === "won") return 1;
    if (item.status === "completed") return 2;
    if (item.status === "lost") return 3;
    return 2;
  };

  const filtered = items.filter((item) => {
    const text = `${item.clientName} ${item.phone} ${item.sellerName || ""}`.toLowerCase();
    if (!text.includes(search.toLowerCase())) return false;
    if (filter === "hoje") return item.scheduledDate === todayKey && activeStatuses.includes(item.status);
    if (filter === "amanha") return item.scheduledDate === tomorrow && activeStatuses.includes(item.status);
    if (filter === "data") return item.scheduledDate === filterDate && activeStatuses.includes(item.status);
    if (filter === "atrasados") return !!item.scheduledDate && item.scheduledDate < todayKey && activeStatuses.includes(item.status);
    if (filter === "quentes") return item.priority === "high" && activeStatuses.includes(item.status);
    if (filter === "vendidos") return item.status === "won";
    if (filter === "perdidos") return item.status === "lost";
    return true;
  }).sort((a, b) => {
    if (filter === "todos") {
      const rankDifference = statusRank(a) - statusRank(b);
      if (rankDifference !== 0) return rankDifference;
    }
    return (a.scheduledDate || "9999").localeCompare(b.scheduledDate || "9999") || a.scheduledTime.localeCompare(b.scheduledTime);
  });

  const labels: Record<QueueFilter, string> = {
    todos: "Todos",
    hoje: `Hoje (${todayCount})`,
    amanha: `Amanhã (${tomorrowCount})`,
    data: "Data específica",
    atrasados: "Atrasados",
    quentes: "Quentes",
    vendidos: `Vendidos (${soldCount})`,
    perdidos: `Perdidos (${lostCount})`,
  };

  return <div className="space-y-5"><div><h1 className="text-3xl font-black text-white">Central de follow-ups</h1><p className="mt-2 text-sm text-slate-500">Veja o que precisa ser feito hoje, amanhã ou em qualquer data escolhida.</p></div><div className="flex flex-col gap-3"><div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"><div className="flex flex-wrap gap-2">{(["hoje", "amanha", "data", "atrasados", "quentes", "todos", "vendidos", "perdidos"] as QueueFilter[]).map((value) => <button key={value} onClick={() => setFilter(value)} className={`rounded-xl border px-3 py-2 text-xs font-semibold ${filter === value ? "border-blue-500 bg-blue-500/15 text-blue-300" : "border-slate-800 bg-slate-950 text-slate-500"}`}>{labels[value]}</button>)}</div><div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-600" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar cliente, telefone ou vendedor" className="h-10 w-full rounded-xl border border-slate-800 bg-slate-950 pl-9 pr-3 text-xs outline-none lg:w-80" /></div></div>{filter === "data" && <div className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3"><CalendarDays className="h-4 w-4 text-blue-400" /><span className="text-xs text-slate-500">Mostrar follow-ups de:</span><input type="date" value={filterDate} onChange={(e) => setFilterDate(e.target.value)} className="h-9 rounded-lg border border-slate-800 bg-[#080b10] px-3 text-xs text-white" /><span className="text-xs font-semibold text-slate-300">{filtered.length} agendado(s)</span></div>}</div><div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/60"><div className="divide-y divide-slate-900">{filtered.length ? filtered.map((item) => <QueueRow key={item.id} item={item} todayKey={todayKey} onOutcome={onOutcome} />) : <div className="p-10 text-center"><p className="text-sm font-semibold text-slate-400">Nenhum follow-up nesta seleção.</p><p className="mt-1 text-xs text-slate-600">Escolha outra data ou cadastre um novo orçamento.</p></div>}</div></div></div>;
}

function Clients({ items }: { items: FollowUpItem[] }) {
  const clients = useMemo(() => { const map = new Map<string, FollowUpItem[]>(); items.forEach((item) => { const key = `${item.phone}-${item.clientName}`; map.set(key, [...(map.get(key) || []), item]); }); return Array.from(map.values()); }, [items]);
  return <div className="space-y-5"><div><h1 className="text-3xl font-black text-white">Clientes</h1><p className="mt-2 text-sm text-slate-500">Histórico de orçamento, tentativas e resultado.</p></div><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{clients.map((history) => { const item = history[0]; return <div key={`${item.clientName}-${item.phone}`} className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4"><div className="flex items-start justify-between"><div><p className="font-bold text-white">{item.clientName}</p><p className="mt-1 text-xs text-slate-500">{item.phone}</p></div><UserRound className="h-5 w-5 text-slate-600" /></div><div className="mt-4 grid grid-cols-2 gap-2 text-xs"><div className="rounded-xl bg-slate-900 p-3"><p className="text-slate-600">Orçamentos</p><p className="mt-1 font-black">{history.length}</p></div><div className="rounded-xl bg-slate-900 p-3"><p className="text-slate-600">Valor</p><p className="mt-1 font-black">{formatCurrencyBRL(history.reduce((sum, row) => sum + row.budgetAmount, 0))}</p></div></div><p className="mt-4 text-[11px] text-slate-600">Responsável: {item.sellerName || "Sem vendedor"}</p></div>; })}</div></div>;
}

function Ranking({ ranking }: { ranking: SellerRankingRow[] }) {
  return <div className="space-y-5"><div><h1 className="text-3xl font-black text-white">Ranking dos vendedores</h1><p className="mt-2 text-sm text-slate-500">Pontuação valoriza execução, conversão e dinheiro recuperado; atraso tira pontos.</p></div><div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/60">{ranking.map((row, index) => <div key={row.sellerName} className="grid gap-4 border-b border-slate-900 p-5 last:border-0 lg:grid-cols-[55px_1.5fr_repeat(5,1fr)] lg:items-center"><div className={`grid h-10 w-10 place-items-center rounded-xl font-black ${index === 0 ? "bg-amber-500/15 text-amber-300" : "bg-slate-900 text-slate-500"}`}>{index + 1}</div><div><p className="font-bold text-white">{row.sellerName}</p><p className="text-[11px] text-slate-600">{row.score} pontos</p></div><RankValue label="Follow-ups" value={String(row.totalFollowUps)} /><RankValue label="Concluídos" value={String(row.completedFollowUps)} /><RankValue label="Conversão" value={`${row.conversionRate.toFixed(1)}%`} /><RankValue label="Recuperado" value={formatCurrencyBRL(row.recoveredRevenue)} /><RankValue label="Atrasados" value={String(row.overdue)} /></div>)}</div></div>;
}

function RankValue({ label, value }: { label: string; value: string }) {
  return <div><p className="text-[10px] uppercase tracking-wider text-slate-600">{label}</p><p className="mt-1 text-sm font-black text-slate-200">{value}</p></div>;
}

function Reports({ items, ranking }: { items: FollowUpItem[]; ranking: SellerRankingRow[] }) {
  const completed = items.filter((item) => ["completed", "won", "lost"].includes(item.status));
  const won = items.filter((item) => item.status === "won");
  const totalBudget = items.reduce((sum, item) => sum + item.budgetAmount, 0);
  const recovered = won.reduce((sum, item) => sum + (item.convertedAmount || item.budgetAmount), 0);
  const rate = completed.length ? won.length / completed.length * 100 : 0;
  return <div className="space-y-6"><div><h1 className="text-3xl font-black text-white">Relatórios</h1><p className="mt-2 text-sm text-slate-500">O que o time está executando e quanto o follow-up está recuperando.</p></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><MetricCard title="Orçamentos registrados" value={String(items.length)} subtitle={formatCurrencyBRL(totalBudget)} icon={<CalendarDays className="h-5 w-5" />} /><MetricCard title="Follow-ups encerrados" value={String(completed.length)} subtitle="com resultado registrado" icon={<Phone className="h-5 w-5" />} /><MetricCard title="Conversões" value={`${rate.toFixed(1)}%`} subtitle={`${won.length} vendas recuperadas`} icon={<CheckCircle2 className="h-5 w-5" />} /><MetricCard title="Receita recuperada" value={formatCurrencyBRL(recovered)} subtitle="atribuída ao follow-up" icon={<CircleDollarSign className="h-5 w-5" />} /></div><div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-5"><h2 className="font-bold text-white">Performance por vendedor</h2><div className="mt-5 space-y-4">{ranking.map((row) => <div key={row.sellerName}><div className="mb-2 flex items-center justify-between text-xs"><span className="font-semibold text-slate-300">{row.sellerName}</span><span className="text-slate-500">{row.completionRate.toFixed(0)}% concluído • {formatCurrencyBRL(row.recoveredRevenue)}</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-900"><div className="h-full rounded-full bg-blue-500" style={{ width: `${Math.min(100, row.completionRate)}%` }} /></div></div>)}</div></div></div>;
}

function SettingsView({ onReset }: { onReset: () => void }) {
  const currentYear = new Date().getFullYear();
  return <div className="space-y-5"><div><h1 className="text-3xl font-black text-white">Configurações</h1><p className="mt-2 text-sm text-slate-500">Regras atuais do fluxo comercial.</p></div><div className="grid gap-4 lg:grid-cols-2"><div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-5"><h2 className="font-bold text-white">Validação de entrada</h2><div className="mt-4 space-y-2 text-sm text-slate-500"><p>Telefone: DDD brasileiro + 8 ou 9 dígitos.</p><p>Celular de 11 dígitos deve começar com 9.</p><p>Data: DD/MM/AAAA com dia e mês reais.</p><p>Ano do orçamento: {currentYear} ou futuro.</p></div></div><div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-5"><h2 className="font-bold text-white">Agenda do follow-up</h2><div className="mt-4 space-y-2 text-sm text-slate-500"><p>Novo orçamento pode entrar Hoje, Amanhã ou em data personalizada.</p><p>A Central permite visualizar Hoje, Amanhã e qualquer data específica.</p><p>Não respondeu → nova tentativa amanhã.</p><p>Retornar depois → vendedor escolhe a data.</p></div></div><div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-5"><h2 className="font-bold text-white">Pontuação do ranking</h2><div className="mt-4 space-y-2 text-sm text-slate-500"><p>+10 pontos por follow-up concluído</p><p>+35 pontos por venda recuperada</p><p>Valor recuperado aumenta a pontuação</p><p>-4 pontos por follow-up atrasado</p></div></div><div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-5"><h2 className="font-bold text-white">Dados</h2><p className="mt-2 text-sm text-slate-500">Nesta versão, a agenda fica salva no navegador.</p><button onClick={onReset} className="mt-5 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-2 text-xs font-bold text-red-300"><XCircle className="mr-1 inline h-3.5 w-3.5" />Restaurar demonstração</button></div></div></div>;
}
