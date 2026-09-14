import { useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  CircleDollarSign,
  Clock3,
  Eye,
  Flame,
  ImagePlus,
  LayoutDashboard,
  Phone,
  Search,
  Snowflake,
  Sparkles,
  Target,
  ThermometerSun,
  TrendingUp,
  Upload,
  UserRound,
  Users,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { CommercialFollowUpApp } from "@/components/followup/CommercialFollowUpApp";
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
} from "@/lib/follow-up-types";

const STORAGE_KEY = "casa-do-aco-followup-v5";
type SellerTab = "Meu painel" | "Novo follow-up" | "Meus follow-ups" | "Meus clientes" | "Meu desempenho";
type Outcome = "won" | "no-answer" | "later" | "lost";

const reasons: FollowUpReason[] = ["Vai pensar", "Sem dinheiro", "Vai falar com a esposa", "Não atendeu", "Pediu desconto"];
const priorities: FollowUpPriority[] = ["high", "medium", "low"];

function loadItems(): FollowUpItem[] {
  if (typeof window === "undefined") return INITIAL_DAILY_QUEUE;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved ? (JSON.parse(saved) as FollowUpItem[]) : INITIAL_DAILY_QUEUE;
  } catch {
    return INITIAL_DAILY_QUEUE;
  }
}

function saveItems(items: FollowUpItem[]) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

function tomorrowKey() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return toDateKey(date);
}

function formatDateBR(value?: string) {
  if (!value) return "Sem data";
  const [year, month, day] = value.split("-");
  return year && month && day ? `${day}/${month}/${year}` : value;
}

function formatPhone(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  if (digits.length <= 2) return digits ? `(${digits}` : "";
  const ddd = digits.slice(0, 2);
  const rest = digits.slice(2);
  if (digits.length <= 10) return `(${ddd}) ${rest.slice(0, 4)}${rest.length > 4 ? `-${rest.slice(4, 8)}` : ""}`;
  return `(${ddd}) ${rest.slice(0, 5)}${rest.length > 5 ? `-${rest.slice(5, 9)}` : ""}`;
}

function moneyToNumber(value: string) {
  const parsed = Number(value.replace(/R\$/gi, "").replace(/\s/g, "").replace(/\./g, "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : 0;
}

const tempClass: Record<FollowUpPriority, string> = {
  high: "border-rose-500/30 bg-rose-500/10 text-rose-300",
  medium: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  low: "border-sky-500/30 bg-sky-500/10 text-sky-300",
};

function TemperatureBadge({ priority }: { priority: FollowUpPriority }) {
  const icon = priority === "high" ? <Flame className="h-3.5 w-3.5" /> : priority === "medium" ? <ThermometerSun className="h-3.5 w-3.5" /> : <Snowflake className="h-3.5 w-3.5" />;
  return <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-bold ${tempClass[priority]}`}>{icon}{priorityLabel(priority)}</span>;
}

function SmallMetric({ title, value, subtitle, icon }: { title: string; value: string; subtitle: string; icon: ReactNode }) {
  return <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4"><div className="flex items-start justify-between gap-3"><div><p className="text-xs text-slate-500">{title}</p><p className="mt-2 text-2xl font-black text-white">{value}</p><p className="mt-1 text-[10px] text-slate-600">{subtitle}</p></div><span className="grid h-9 w-9 place-items-center rounded-xl border border-blue-500/20 bg-blue-500/10 text-blue-300">{icon}</span></div></div>;
}

export function RolePreviewApp() {
  const [mode, setMode] = useState<"leader" | "seller">("leader");
  const [seller, setSeller] = useState<string>(SELLERS[0]);

  if (mode === "seller") {
    return <SellerPreview seller={seller} onSellerChange={setSeller} onBack={() => setMode("leader")} />;
  }

  return <>
    <CommercialFollowUpApp />
    <button onClick={() => setMode("seller")} className="fixed bottom-5 right-5 z-[70] inline-flex items-center gap-2 rounded-2xl border border-blue-500/30 bg-blue-600 px-4 py-3 text-xs font-black text-white shadow-2xl shadow-blue-950/50 hover:bg-blue-500">
      <Eye className="h-4 w-4" />Visualizar como vendedor
    </button>
  </>;
}

function SellerPreview({ seller, onSellerChange, onBack }: { seller: string; onSellerChange: (seller: string) => void; onBack: () => void }) {
  const [items, setItems] = useState<FollowUpItem[]>(loadItems);
  const [tab, setTab] = useState<SellerTab>("Meu painel");
  const todayKey = toDateKey(new Date());
  const ownItems = useMemo(() => items.filter((item) => item.sellerName === seller), [items, seller]);
  const active = ownItems.filter((item) => ["pending", "rescheduled"].includes(item.status));
  const today = active.filter((item) => item.scheduledDate === todayKey);
  const overdue = active.filter((item) => !!item.scheduledDate && item.scheduledDate < todayKey);
  const hot = active.filter((item) => item.priority === "high");
  const won = ownItems.filter((item) => item.status === "won");
  const recovered = won.reduce((sum, item) => sum + (item.convertedAmount || item.budgetAmount), 0);
  const opportunity = active.reduce((sum, item) => sum + item.budgetAmount, 0);
  const completed = ownItems.filter((item) => ["won", "lost", "completed"].includes(item.status));
  const conversion = completed.length ? (won.length / completed.length) * 100 : 0;

  const persist = (next: FollowUpItem[]) => { setItems(next); saveItems(next); };
  const update = (id: string, patch: Partial<FollowUpItem>) => persist(items.map((item) => item.id === id ? { ...item, ...patch } : item));

  const applyOutcome = (item: FollowUpItem, outcome: Outcome, returnDate?: string) => {
    const now = new Date().toISOString();
    const common = { attempts: (item.attempts || 0) + 1, lastContactAt: now };
    if (outcome === "won") update(item.id, { ...common, status: "won", convertedAmount: item.budgetAmount, completedAt: now });
    if (outcome === "lost") update(item.id, { ...common, status: "lost", completedAt: now });
    if (outcome === "no-answer") update(item.id, { ...common, status: "rescheduled", scheduledDate: tomorrowKey(), scheduledTime: "09:00" });
    if (outcome === "later" && returnDate) update(item.id, { ...common, status: "rescheduled", scheduledDate: returnDate, scheduledTime: "09:00" });
  };

  const nav: Array<{ label: SellerTab; icon: ReactNode }> = [
    { label: "Meu painel", icon: <LayoutDashboard className="h-4 w-4" /> },
    { label: "Novo follow-up", icon: <Sparkles className="h-4 w-4" /> },
    { label: "Meus follow-ups", icon: <Clock3 className="h-4 w-4" /> },
    { label: "Meus clientes", icon: <Users className="h-4 w-4" /> },
    { label: "Meu desempenho", icon: <TrendingUp className="h-4 w-4" /> },
  ];

  return <div className="min-h-screen bg-[#05070a] text-slate-100">
    <header className="sticky top-0 z-50 border-b border-slate-800 bg-[#05070a]/95 backdrop-blur-xl">
      <div className="mx-auto flex min-h-16 max-w-[1450px] items-center gap-5 px-4 lg:px-7">
        <button onClick={() => setTab("Meu painel")} className="flex shrink-0 items-center gap-2.5"><span className="grid h-9 w-9 place-items-center rounded-xl border border-blue-500/30 bg-blue-500/10 text-blue-400"><Target className="h-5 w-5" /></span><div className="text-left"><div className="font-black text-white">FollowUp <span className="text-blue-400">PRO</span></div><div className="text-[9px] uppercase tracking-[.18em] text-slate-600">Área do vendedor</div></div></button>
        <nav className="hidden flex-1 items-center gap-1 lg:flex">{nav.map((item) => <button key={item.label} onClick={() => setTab(item.label)} className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold ${tab === item.label ? "bg-blue-500/10 text-blue-300" : "text-slate-500 hover:bg-slate-900 hover:text-slate-200"}`}>{item.icon}{item.label}</button>)}</nav>
        <div className="ml-auto flex items-center gap-2"><select value={seller} onChange={(e) => onSellerChange(e.target.value)} className="h-9 rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs font-bold text-white">{SELLERS.map((name) => <option key={name}>{name}</option>)}</select><button onClick={onBack} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs font-bold text-slate-300 hover:text-white"><ArrowLeft className="h-3.5 w-3.5" />Modo líder</button></div>
      </div>
      <div className="flex gap-1 overflow-x-auto border-t border-slate-900 px-3 py-2 lg:hidden">{nav.map((item) => <button key={item.label} onClick={() => setTab(item.label)} className={`shrink-0 rounded-lg px-3 py-1.5 text-[11px] ${tab === item.label ? "bg-blue-500/15 text-blue-300" : "text-slate-500"}`}>{item.label}</button>)}</div>
    </header>

    <div className="border-b border-blue-500/10 bg-blue-500/[.04]"><div className="mx-auto flex max-w-[1450px] items-center gap-2 px-4 py-2 text-[11px] text-blue-300 lg:px-7"><Eye className="h-3.5 w-3.5" /><strong>PRÉVIA DO VENDEDOR</strong><span className="text-slate-500">Você está vendo exatamente a área de {seller}. O seletor e “Modo líder” aparecem apenas para sua conferência.</span></div></div>

    <main className="mx-auto max-w-[1450px] px-4 py-6 lg:px-7 lg:py-8">
      {tab === "Meu painel" && <SellerDashboard seller={seller} today={today} overdue={overdue} hot={hot} active={active} recovered={recovered} opportunity={opportunity} onNew={() => setTab("Novo follow-up")} onAll={() => setTab("Meus follow-ups")} onOutcome={applyOutcome} todayKey={todayKey} />}
      {tab === "Novo follow-up" && <SellerNewFollowUp seller={seller} onSave={(item) => { const next = [item, ...items]; persist(next); setTab("Meus follow-ups"); }} />}
      {tab === "Meus follow-ups" && <SellerFollowUps items={ownItems} todayKey={todayKey} onOutcome={applyOutcome} />}
      {tab === "Meus clientes" && <SellerClients items={ownItems} />}
      {tab === "Meu desempenho" && <SellerPerformance items={ownItems} recovered={recovered} conversion={conversion} />}
    </main>
  </div>;
}

function SellerDashboard({ seller, today, overdue, hot, active, recovered, opportunity, onNew, onAll, onOutcome, todayKey }: { seller: string; today: FollowUpItem[]; overdue: FollowUpItem[]; hot: FollowUpItem[]; active: FollowUpItem[]; recovered: number; opportunity: number; onNew: () => void; onAll: () => void; onOutcome: (item: FollowUpItem, outcome: Outcome, returnDate?: string) => void; todayKey: string }) {
  const queue = [...overdue, ...today.filter((item) => !overdue.some((row) => row.id === item.id))];
  return <div className="space-y-6"><section className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between"><div><p className="text-xs font-semibold uppercase tracking-[.18em] text-blue-400">Bom trabalho, {seller}</p><h1 className="mt-2 text-3xl font-black text-white">Sua fila de hoje.</h1><p className="mt-2 text-sm text-slate-500">Aqui você vê somente os seus clientes e as ações que precisa executar.</p></div><button onClick={onNew} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-black text-white hover:bg-blue-500"><ImagePlus className="h-4 w-4" />Novo follow-up</button></section>
  <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><SmallMetric title="Para fazer hoje" value={String(today.length + overdue.length)} subtitle={`${overdue.length} atrasado(s)`} icon={<Clock3 className="h-5 w-5" />} /><SmallMetric title="Quentes" value={String(hot.length)} subtitle="prioridade máxima" icon={<Flame className="h-5 w-5" />} /><SmallMetric title="Oportunidades" value={formatCurrencyBRL(opportunity)} subtitle={`${active.length} clientes ativos`} icon={<CircleDollarSign className="h-5 w-5" />} /><SmallMetric title="Vendas recuperadas" value={formatCurrencyBRL(recovered)} subtitle="resultado dos seus follow-ups" icon={<CheckCircle2 className="h-5 w-5" />} /></section>
  <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/60"><div className="flex items-center justify-between border-b border-slate-800 px-5 py-4"><div><h2 className="font-bold text-white">Prioridade de agora</h2><p className="text-[11px] text-slate-500">Atrasados primeiro, depois os de hoje.</p></div><button onClick={onAll} className="text-xs font-bold text-blue-400">Ver minha agenda</button></div><div className="divide-y divide-slate-900">{queue.length ? queue.slice(0, 8).map((item) => <SellerQueueRow key={item.id} item={item} todayKey={todayKey} onOutcome={onOutcome} />) : <div className="p-12 text-center"><CheckCircle2 className="mx-auto h-8 w-8 text-emerald-400" /><p className="mt-3 text-sm font-bold text-slate-300">Sua fila está limpa.</p><p className="mt-1 text-xs text-slate-600">Nenhum follow-up pendente para hoje.</p></div>}</div></section></div>;
}

function SellerQueueRow({ item, todayKey, onOutcome }: { item: FollowUpItem; todayKey: string; onOutcome: (item: FollowUpItem, outcome: Outcome, returnDate?: string) => void }) {
  const [open, setOpen] = useState(false);
  const [returnDate, setReturnDate] = useState(tomorrowKey());
  const active = ["pending", "rescheduled"].includes(item.status);
  const overdue = active && !!item.scheduledDate && item.scheduledDate < todayKey;
  return <div className={`p-4 ${item.status === "won" ? "bg-emerald-950/5" : item.status === "lost" ? "bg-red-950/5" : ""}`}><div className="flex flex-col gap-4 lg:flex-row lg:items-center"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="font-bold text-slate-200">{item.clientName}</p><TemperatureBadge priority={item.priority} />{overdue && <span className="rounded-full bg-red-500/10 px-2 py-1 text-[10px] font-black text-red-300">ATRASADO</span>}{item.status === "won" && <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-1 text-[10px] font-black text-emerald-300">VENDIDO</span>}{item.status === "lost" && <span className="rounded-full border border-red-500/25 bg-red-500/10 px-2 py-1 text-[10px] font-black text-red-300">PERDIDO</span>}</div><div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500"><span>{item.phone}</span><span>{formatCurrencyBRL(item.budgetAmount)}</span><span>{item.reason}</span><span>{item.attempts || 0} tentativa(s)</span></div></div><div className="flex items-center gap-3"><div className="text-right"><p className="text-xs font-bold text-slate-300">{item.scheduledDate === todayKey ? "Hoje" : item.scheduledDate === tomorrowKey() ? "Amanhã" : formatDateBR(item.scheduledDate)}</p><p className="text-[10px] text-slate-600">{item.scheduledTime}</p></div>{active && <button onClick={() => setOpen(!open)} className="rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-black text-white hover:bg-blue-500">Fazer follow-up</button>}</div></div>
  {open && <div className="mt-4 rounded-xl border border-slate-800 bg-[#080b10] p-4"><p className="text-xs font-bold text-white">Qual foi o resultado?</p><div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4"><button onClick={() => { onOutcome(item, "won"); setOpen(false); }} className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-left text-xs font-bold text-emerald-300">Comprou<span className="mt-1 block text-[10px] font-normal opacity-60">Encerra como venda</span></button><button onClick={() => { onOutcome(item, "no-answer"); setOpen(false); }} className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-left text-xs font-bold text-amber-300">Não respondeu<span className="mt-1 block text-[10px] font-normal opacity-60">Retorna amanhã 09:00</span></button><button onClick={() => { onOutcome(item, "lost"); setOpen(false); }} className="rounded-xl border border-red-500/25 bg-red-500/10 p-3 text-left text-xs font-bold text-red-300">Perdeu<span className="mt-1 block text-[10px] font-normal opacity-60">Encerra sem venda</span></button><div className="rounded-xl border border-blue-500/25 bg-blue-500/10 p-3"><p className="text-xs font-bold text-blue-300">Retornar depois</p><input type="date" min={todayKey} value={returnDate} onChange={(e) => setReturnDate(e.target.value)} className="mt-2 h-8 w-full rounded-lg border border-blue-500/20 bg-black/20 px-2 text-[11px] text-blue-100" /><button onClick={() => { onOutcome(item, "later", returnDate); setOpen(false); }} className="mt-2 w-full rounded-lg bg-blue-600 py-1.5 text-[10px] font-bold text-white">Agendar</button></div></div></div>}</div>;
}

function SellerFollowUps({ items, todayKey, onOutcome }: { items: FollowUpItem[]; todayKey: string; onOutcome: (item: FollowUpItem, outcome: Outcome, returnDate?: string) => void }) {
  const [filter, setFilter] = useState<"hoje" | "amanha" | "ativos" | "todos">("hoje");
  const [search, setSearch] = useState("");
  const filtered = items.filter((item) => {
    if (!`${item.clientName} ${item.phone}`.toLowerCase().includes(search.toLowerCase())) return false;
    if (filter === "hoje") return item.scheduledDate === todayKey && ["pending", "rescheduled"].includes(item.status);
    if (filter === "amanha") return item.scheduledDate === tomorrowKey() && ["pending", "rescheduled"].includes(item.status);
    if (filter === "ativos") return ["pending", "rescheduled"].includes(item.status);
    return true;
  }).sort((a, b) => {
    const rank = (row: FollowUpItem) => ["pending", "rescheduled"].includes(row.status) ? 0 : row.status === "won" ? 1 : row.status === "lost" ? 3 : 2;
    return rank(a) - rank(b) || (a.scheduledDate || "9999").localeCompare(b.scheduledDate || "9999");
  });
  return <div className="space-y-5"><div><h1 className="text-3xl font-black text-white">Meus follow-ups</h1><p className="mt-2 text-sm text-slate-500">Somente sua carteira e sua agenda.</p></div><div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"><div className="flex gap-2">{(["hoje", "amanha", "ativos", "todos"] as const).map((value) => <button key={value} onClick={() => setFilter(value)} className={`rounded-xl border px-3 py-2 text-xs font-bold capitalize ${filter === value ? "border-blue-500 bg-blue-500/15 text-blue-300" : "border-slate-800 bg-slate-950 text-slate-500"}`}>{value === "amanha" ? "Amanhã" : value}</button>)}</div><div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-600" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar meu cliente" className="h-10 rounded-xl border border-slate-800 bg-slate-950 pl-9 pr-3 text-xs outline-none lg:w-72" /></div></div><div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/60"><div className="divide-y divide-slate-900">{filtered.length ? filtered.map((item) => <SellerQueueRow key={item.id} item={item} todayKey={todayKey} onOutcome={onOutcome} />) : <div className="p-12 text-center text-sm text-slate-600">Nenhum follow-up nesta seleção.</div>}</div></div></div>;
}

function SellerClients({ items }: { items: FollowUpItem[] }) {
  const groups = useMemo(() => { const map = new Map<string, FollowUpItem[]>(); items.forEach((item) => { const key = `${item.clientName}-${item.phone}`; map.set(key, [...(map.get(key) || []), item]); }); return Array.from(map.values()); }, [items]);
  return <div className="space-y-5"><div><h1 className="text-3xl font-black text-white">Meus clientes</h1><p className="mt-2 text-sm text-slate-500">Sua carteira de clientes em follow-up.</p></div><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{groups.map((history) => { const item = history[0]; const sold = history.some((row) => row.status === "won"); return <div key={`${item.clientName}-${item.phone}`} className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4"><div className="flex items-start justify-between"><div><p className="font-bold text-white">{item.clientName}</p><p className="mt-1 text-xs text-slate-500">{item.phone}</p></div><UserRound className="h-5 w-5 text-slate-600" /></div><div className="mt-4 flex items-center justify-between"><span className="text-xs text-slate-500">{history.length} orçamento(s)</span>{sold && <span className="rounded-full bg-emerald-500/10 px-2 py-1 text-[10px] font-black text-emerald-300">CLIENTE CONVERTIDO</span>}</div></div>; })}</div></div>;
}

function SellerPerformance({ items, recovered, conversion }: { items: FollowUpItem[]; recovered: number; conversion: number }) {
  const completed = items.filter((item) => ["won", "lost", "completed"].includes(item.status));
  const won = items.filter((item) => item.status === "won");
  const attempts = items.reduce((sum, item) => sum + (item.attempts || 0), 0);
  return <div className="space-y-6"><div><h1 className="text-3xl font-black text-white">Meu desempenho</h1><p className="mt-2 text-sm text-slate-500">Aqui o vendedor acompanha somente a própria execução.</p></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><SmallMetric title="Follow-ups cadastrados" value={String(items.length)} subtitle={`${attempts} tentativas registradas`} icon={<CalendarDays className="h-5 w-5" />} /><SmallMetric title="Concluídos" value={String(completed.length)} subtitle="com resultado final" icon={<CheckCircle2 className="h-5 w-5" />} /><SmallMetric title="Minha conversão" value={`${conversion.toFixed(1)}%`} subtitle={`${won.length} vendas recuperadas`} icon={<TrendingUp className="h-5 w-5" />} /><SmallMetric title="Valor recuperado" value={formatCurrencyBRL(recovered)} subtitle="atribuído aos seus follow-ups" icon={<CircleDollarSign className="h-5 w-5" />} /></div><div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-5"><h2 className="font-bold text-white">O que o vendedor não vê</h2><p className="mt-2 text-sm leading-relaxed text-slate-500">Ele não tem acesso ao painel geral da equipe, valores e clientes dos outros vendedores, relatórios administrativos, configurações ou gestão do ranking completo.</p></div></div>;
}

function SellerNewFollowUp({ seller, onSave }: { seller: string; onSave: (item: FollowUpItem) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [image, setImage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [client, setClient] = useState("");
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [budgetDate, setBudgetDate] = useState("");
  const [reason, setReason] = useState<FollowUpReason>("Vai pensar");
  const [priority, setPriority] = useState<FollowUpPriority>("high");
  const [followDate, setFollowDate] = useState(toDateKey(new Date()));

  const process = async (file: File) => {
    if (!file.type.startsWith("image/")) return toast.error("Envie uma imagem do orçamento.");
    setLoading(true);
    const reader = new FileReader(); reader.onload = () => setImage(reader.result as string); reader.readAsDataURL(file);
    try {
      const result = await performCasaDoAcoOCR(file);
      setClient(result.clientName); setPhone(formatPhone(result.phone)); setAmount(result.budgetAmount); setBudgetDate(result.budgetDate);
    } catch { toast.error("Não foi possível ler o orçamento."); } finally { setLoading(false); }
  };

  const save = () => {
    const value = moneyToNumber(amount);
    if (!client.trim() || phone.replace(/\D/g, "").length < 10 || !value || !budgetDate || !followDate) return toast.error("Confira cliente, telefone, valor e datas.");
    onSave({ id: `fup-${Date.now()}`, clientName: client.trim(), phone: formatPhone(phone), budgetAmount: value, budgetDate, reason, priority, scheduledDate: followDate, scheduledTime: "09:00", status: "pending", sellerName: seller, attempts: 0, createdAt: new Date().toISOString(), ...(image ? { quoteImage: image } : {}) });
    toast.success("Follow-up criado na sua agenda.");
  };

  return <div className="space-y-5"><div><h1 className="text-3xl font-black text-white">Novo follow-up</h1><p className="mt-2 text-sm text-slate-500">O vendedor cadastra o próprio orçamento e ele já fica vinculado à conta dele.</p></div><div className="grid gap-5 xl:grid-cols-[.9fr_1.1fr]"><button onClick={() => inputRef.current?.click()} className="min-h-[430px] rounded-2xl border-2 border-dashed border-slate-800 bg-slate-950/60 p-5"><input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; if (file) process(file); }} />{image ? <img src={image} className="mx-auto max-h-[390px] w-full object-contain" alt="Orçamento" /> : <div className="flex min-h-[390px] flex-col items-center justify-center"><Upload className="h-8 w-8 text-blue-400" /><p className="mt-4 font-bold text-white">Adicionar imagem do orçamento</p><p className="mt-1 text-xs text-slate-600">O OCR tenta preencher os quatro campos.</p></div>}{loading && <p className="mt-2 text-xs font-bold text-blue-300">Lendo orçamento…</p>}</button><div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-5"><p className="text-xs font-bold uppercase tracking-wider text-blue-400">Responsável: {seller}</p><div className="mt-4 grid gap-3 sm:grid-cols-2"><Field label="Cliente"><input value={client} onChange={(e) => setClient(e.target.value)} className="field" /></Field><Field label="Telefone"><input value={phone} onChange={(e) => setPhone(formatPhone(e.target.value))} className="field" /></Field><Field label="Valor"><input value={amount} onChange={(e) => setAmount(e.target.value)} className="field" /></Field><Field label="Data do orçamento"><input value={budgetDate} onChange={(e) => setBudgetDate(e.target.value)} className="field" /></Field></div><div className="mt-5"><p className="text-[11px] font-semibold text-slate-500">Motivo</p><div className="mt-2 flex flex-wrap gap-2">{reasons.map((value) => <button key={value} onClick={() => setReason(value)} className={`rounded-xl border px-3 py-2 text-xs font-bold ${reason === value ? "border-blue-500 bg-blue-500/15 text-blue-300" : "border-slate-800 text-slate-500"}`}>{value}</button>)}</div></div><div className="mt-5"><p className="text-[11px] font-semibold text-slate-500">Temperatura</p><div className="mt-2 grid grid-cols-3 gap-2">{priorities.map((value) => <button key={value} onClick={() => setPriority(value)} className={`rounded-xl border p-3 text-xs font-bold ${priority === value ? tempClass[value] : "border-slate-800 text-slate-500"}`}>{priorityLabel(value)}</button>)}</div></div><Field label="Quando fazer o follow-up?"><input type="date" min={toDateKey(new Date())} value={followDate} onChange={(e) => setFollowDate(e.target.value)} className="field mt-2" /></Field><button onClick={save} className="mt-6 h-12 w-full rounded-xl bg-blue-600 text-sm font-black text-white hover:bg-blue-500">Salvar na minha agenda</button></div></div><style>{`.field{height:44px;width:100%;border-radius:12px;border:1px solid rgb(30 41 59);background:#080b10;padding:0 12px;font-size:13px;font-weight:600;color:white;outline:none}.field:focus{border-color:rgb(59 130 246)}`}</style></div>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block space-y-1.5"><span className="text-[11px] font-semibold text-slate-500">{label}</span>{children}</label>;
}
