import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import {
  CalendarDays,
  CheckCircle2,
  CircleDollarSign,
  Clock3,
  Flame,
  ImagePlus,
  LayoutDashboard,
  LogOut,
  Search,
  Snowflake,
  Sparkles,
  Target,
  ThermometerSun,
  TrendingUp,
  Upload,
  UserRound,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { performCasaDoAcoOCR } from "@/lib/ocr-parser";
import {
  formatCurrencyBRL,
  priorityLabel,
  toDateKey,
  type FollowUpItem,
  type FollowUpPriority,
  type FollowUpReason,
} from "@/lib/follow-up-types";

const STORAGE_KEY = "casa-do-aco-followup-v7";

type SellerTab = "Meu painel" | "Novo follow-up" | "Meus follow-ups" | "Meus clientes" | "Meu desempenho";
type Filter = "hoje" | "amanha" | "atrasados" | "ativos" | "todos";
type Outcome = "won" | "no-answer" | "later" | "lost";
type ScheduleMode = "today" | "tomorrow" | "custom";

type SellerIdentity = { id: string; name: string; email: string };

const presetReasons: FollowUpReason[] = ["Vai pensar", "Sem dinheiro", "Vai falar com a esposa", "Não atendeu", "Pediu desconto"];
const priorities: FollowUpPriority[] = ["high", "medium", "low"];
const activeStatuses = ["pending", "rescheduled"];

function loadItems(): FollowUpItem[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as FollowUpItem[]) : [];
  } catch {
    return [];
  }
}

function tomorrowKey() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return toDateKey(d);
}

function formatDate(value?: string) {
  if (!value) return "Sem data";
  const [y, m, d] = value.split("-");
  return y && m && d ? `${d}/${m}/${y}` : value;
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

function tempClass(priority: FollowUpPriority) {
  if (priority === "high") return "border-rose-500/30 bg-rose-500/10 text-rose-300";
  if (priority === "medium") return "border-amber-500/30 bg-amber-500/10 text-amber-300";
  return "border-sky-500/30 bg-sky-500/10 text-sky-300";
}

function TempBadge({ priority }: { priority: FollowUpPriority }) {
  const icon = priority === "high" ? <Flame className="h-3.5 w-3.5" /> : priority === "medium" ? <ThermometerSun className="h-3.5 w-3.5" /> : <Snowflake className="h-3.5 w-3.5" />;
  return <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-bold ${tempClass(priority)}`}>{icon}{priorityLabel(priority)}</span>;
}

function Metric({ title, value, subtitle, icon, danger = false }: { title: string; value: string; subtitle: string; icon: ReactNode; danger?: boolean }) {
  return <div className={`rounded-2xl border p-4 ${danger ? "border-red-500/20 bg-red-500/[.04]" : "border-slate-800 bg-slate-950/70"}`}><div className="flex items-start justify-between gap-3"><div><p className="text-xs text-slate-500">{title}</p><p className={`mt-2 text-2xl font-black ${danger ? "text-red-300" : "text-white"}`}>{value}</p><p className="mt-1 text-[10px] text-slate-600">{subtitle}</p></div><span className={`grid h-9 w-9 place-items-center rounded-xl border ${danger ? "border-red-500/20 bg-red-500/10 text-red-300" : "border-blue-500/20 bg-blue-500/10 text-blue-300"}`}>{icon}</span></div></div>;
}

export function LocalSellerPortal({ seller, onLogout }: { seller: SellerIdentity; onLogout: () => void }) {
  const [items, setItems] = useState<FollowUpItem[]>(loadItems);
  const [tab, setTab] = useState<SellerTab>("Meu painel");
  const todayKey = toDateKey(new Date());
  const own = useMemo(() => items.filter((item) => item.sellerName === seller.name), [items, seller.name]);
  const active = own.filter((item) => activeStatuses.includes(item.status));
  const today = active.filter((item) => item.scheduledDate === todayKey);
  const overdue = active.filter((item) => !!item.scheduledDate && item.scheduledDate < todayKey);
  const hot = active.filter((item) => item.priority === "high");
  const won = own.filter((item) => item.status === "won");
  const completed = own.filter((item) => ["won", "lost", "completed"].includes(item.status));
  const recovered = won.reduce((sum, item) => sum + (item.convertedAmount || item.budgetAmount), 0);
  const opportunity = active.reduce((sum, item) => sum + item.budgetAmount, 0);
  const conversion = completed.length ? won.length / completed.length * 100 : 0;

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  }, [items]);

  const update = (id: string, patch: Partial<FollowUpItem>) => setItems((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item));
  const outcome = (item: FollowUpItem, result: Outcome, returnDate?: string) => {
    const now = new Date().toISOString();
    const common = { attempts: (item.attempts || 0) + 1, lastContactAt: now };
    if (result === "won") update(item.id, { ...common, status: "won", convertedAmount: item.budgetAmount, completedAt: now });
    if (result === "lost") update(item.id, { ...common, status: "lost", completedAt: now });
    if (result === "no-answer") update(item.id, { ...common, status: "rescheduled", scheduledDate: tomorrowKey(), scheduledTime: "09:00" });
    if (result === "later" && returnDate) update(item.id, { ...common, status: "rescheduled", scheduledDate: returnDate, scheduledTime: "09:00" });
  };

  const nav: Array<{ label: SellerTab; icon: ReactNode }> = [
    { label: "Meu painel", icon: <LayoutDashboard className="h-4 w-4" /> },
    { label: "Novo follow-up", icon: <Sparkles className="h-4 w-4" /> },
    { label: "Meus follow-ups", icon: <Clock3 className="h-4 w-4" /> },
    { label: "Meus clientes", icon: <Users className="h-4 w-4" /> },
    { label: "Meu desempenho", icon: <TrendingUp className="h-4 w-4" /> },
  ];

  return <div className="min-h-screen bg-[#05070a] text-slate-100">
    <header className="sticky top-0 z-40 border-b border-slate-800 bg-[#05070a]/95 backdrop-blur-xl"><div className="mx-auto flex min-h-16 max-w-[1450px] items-center gap-5 px-4 lg:px-7"><button onClick={() => setTab("Meu painel")} className="flex items-center gap-2.5"><span className="grid h-9 w-9 place-items-center rounded-xl border border-blue-500/30 bg-blue-500/10 text-blue-400"><Target className="h-5 w-5" /></span><div className="text-left"><div className="font-black text-white">FollowUp <span className="text-blue-400">PRO</span></div><div className="text-[9px] uppercase tracking-[.18em] text-slate-600">Área do vendedor</div></div></button><nav className="hidden flex-1 items-center gap-1 lg:flex">{nav.map((item) => <button key={item.label} onClick={() => setTab(item.label)} className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold ${tab === item.label ? "bg-blue-500/10 text-blue-300" : "text-slate-500 hover:text-slate-200"}`}>{item.icon}{item.label}</button>)}</nav><div className="ml-auto flex items-center gap-3"><div className="hidden text-right sm:block"><p className="text-xs font-bold text-white">{seller.name}</p><p className="text-[10px] text-slate-600">{seller.email}</p></div><button onClick={onLogout} className="inline-flex h-9 items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs font-bold text-slate-300"><LogOut className="h-4 w-4" />Sair</button></div></div><div className="flex gap-1 overflow-x-auto border-t border-slate-900 px-3 py-2 lg:hidden">{nav.map((item) => <button key={item.label} onClick={() => setTab(item.label)} className={`shrink-0 rounded-lg px-3 py-1.5 text-[11px] ${tab === item.label ? "bg-blue-500/15 text-blue-300" : "text-slate-500"}`}>{item.label}</button>)}</div></header>
    <main className="mx-auto max-w-[1450px] px-4 py-6 lg:px-7 lg:py-8">
      {tab === "Meu painel" && <Dashboard seller={seller} today={today} overdue={overdue} hot={hot} active={active} recovered={recovered} opportunity={opportunity} todayKey={todayKey} onNew={() => setTab("Novo follow-up")} onAll={() => setTab("Meus follow-ups")} onOutcome={outcome} />}
      {tab === "Novo follow-up" && <NewFollowUp seller={seller} onSave={(item) => { setItems((current) => [item, ...current]); setTab("Meus follow-ups"); }} />}
      {tab === "Meus follow-ups" && <FollowUps items={own} todayKey={todayKey} onOutcome={outcome} />}
      {tab === "Meus clientes" && <Clients items={own} />}
      {tab === "Meu desempenho" && <Performance items={own} recovered={recovered} conversion={conversion} overdue={overdue.length} />}
    </main>
  </div>;
}

function Dashboard({ seller, today, overdue, hot, active, recovered, opportunity, todayKey, onNew, onAll, onOutcome }: { seller: SellerIdentity; today: FollowUpItem[]; overdue: FollowUpItem[]; hot: FollowUpItem[]; active: FollowUpItem[]; recovered: number; opportunity: number; todayKey: string; onNew: () => void; onAll: () => void; onOutcome: (item: FollowUpItem, result: Outcome, returnDate?: string) => void }) {
  const queue = [...overdue, ...today.filter((item) => !overdue.some((row) => row.id === item.id))].slice(0, 8);
  return <div className="space-y-6"><section className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between"><div><p className="text-xs font-semibold uppercase tracking-[.18em] text-blue-400">Bom trabalho, {seller.name}</p><h1 className="mt-2 text-3xl font-black text-white">Sua fila de hoje.</h1><p className="mt-2 text-sm text-slate-500">Você vê apenas os seus clientes e follow-ups.</p></div><button onClick={onNew} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-black text-white"><ImagePlus className="h-4 w-4" />Novo follow-up</button></section><section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"><Metric title="Para fazer hoje" value={String(today.length + overdue.length)} subtitle="fila do dia" icon={<Clock3 className="h-5 w-5" />} /><Metric title="Atrasados" value={String(overdue.length)} subtitle="ação imediata" icon={<Clock3 className="h-5 w-5" />} danger /><Metric title="Quentes" value={String(hot.length)} subtitle="prioridade máxima" icon={<Flame className="h-5 w-5" />} /><Metric title="Oportunidades" value={formatCurrencyBRL(opportunity)} subtitle={`${active.length} ativos`} icon={<CircleDollarSign className="h-5 w-5" />} /><Metric title="Vendas recuperadas" value={formatCurrencyBRL(recovered)} subtitle="resultado do follow-up" icon={<CheckCircle2 className="h-5 w-5" />} /></section><section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/60"><div className="flex items-center justify-between border-b border-slate-800 px-5 py-4"><div><h2 className="font-bold text-white">Prioridade de agora</h2><p className="text-[11px] text-slate-500">Atrasados primeiro, depois hoje.</p></div><button onClick={onAll} className="text-xs font-bold text-blue-400">Ver minha agenda</button></div><div className="divide-y divide-slate-900">{queue.length ? queue.map((item) => <Row key={item.id} item={item} todayKey={todayKey} onOutcome={onOutcome} />) : <Empty title="Sua fila está limpa." subtitle="Nenhum follow-up pendente para hoje." />}</div></section></div>;
}

function NewFollowUp({ seller, onSave }: { seller: SellerIdentity; onSave: (item: FollowUpItem) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [image, setImage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [client, setClient] = useState("");
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [budgetDate, setBudgetDate] = useState("");
  const [reasonMode, setReasonMode] = useState<"preset" | "free">("preset");
  const [reason, setReason] = useState<FollowUpReason>("Vai pensar");
  const [freeReason, setFreeReason] = useState("");
  const [notes, setNotes] = useState("");
  const [priority, setPriority] = useState<FollowUpPriority>("high");
  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>("today");
  const [customDate, setCustomDate] = useState(toDateKey(new Date()));
  const todayKey = toDateKey(new Date());
  const followDate = scheduleMode === "today" ? todayKey : scheduleMode === "tomorrow" ? tomorrowKey() : customDate;

  const processFile = async (file: File | Blob) => {
    if (file instanceof File && !file.type.startsWith("image/")) return toast.error("Envie uma imagem ou print do orçamento.");
    setLoading(true); setProgress(5);
    const reader = new FileReader(); reader.onload = () => setImage(reader.result as string); reader.readAsDataURL(file);
    try {
      const result = await performCasaDoAcoOCR(file, setProgress);
      setClient(result.clientName); setPhone(formatPhone(result.phone)); setAmount(result.budgetAmount); setBudgetDate(result.budgetDate);
      toast.success("Orçamento lido. Confira os dados.");
    } catch { toast.error("Não foi possível ler o orçamento."); } finally { setLoading(false); setProgress(100); }
  };

  const save = () => {
    const value = moneyToNumber(amount);
    const selectedReason = reasonMode === "free" ? freeReason.trim() : reason;
    if (!client.trim()) return toast.error("Informe o nome do cliente.");
    if (phone.replace(/\D/g, "").length < 10) return toast.error("Informe telefone com DDD.");
    if (!value) return toast.error("Informe um valor válido.");
    if (!/^\d{2}\/\d{2}\/\d{4}$/.test(budgetDate)) return toast.error("Informe a data do orçamento em DD/MM/AAAA.");
    if (!selectedReason) return toast.error("Informe o motivo da não compra.");
    if (!followDate || followDate < todayKey) return toast.error("Escolha hoje ou uma data futura.");
    const item: FollowUpItem = {
      id: `fup-${Date.now()}`,
      clientName: client.trim(),
      phone: formatPhone(phone),
      budgetAmount: value,
      budgetDate,
      reason: selectedReason as FollowUpReason,
      priority,
      scheduledDate: followDate,
      scheduledTime: "09:00",
      status: "pending",
      sellerName: seller.name,
      attempts: 0,
      createdAt: new Date().toISOString(),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      ...(image ? { quoteImage: image } : {}),
    };
    onSave(item); toast.success("Follow-up criado.");
  };

  const drop = (event: DragEvent<HTMLDivElement>) => { event.preventDefault(); setDragging(false); const file = event.dataTransfer.files?.[0]; if (file) void processFile(file); };

  return <div className="space-y-6"><div><p className="text-xs font-semibold uppercase tracking-[.18em] text-blue-400">Novo follow-up</p><h1 className="mt-2 text-3xl font-black text-white">Cadastrar orçamento.</h1></div><div className="grid gap-5 xl:grid-cols-[1fr_1.05fr]"><div onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={drop} onClick={() => inputRef.current?.click()} className={`min-h-[480px] cursor-pointer rounded-2xl border-2 border-dashed p-5 ${dragging ? "border-blue-500 bg-blue-500/5" : "border-slate-800 bg-slate-950/60"}`}><input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; if (file) void processFile(file); }} />{image ? <div className="relative flex min-h-[430px] items-center justify-center overflow-hidden rounded-xl bg-black"><img src={image} alt="Orçamento" className="max-h-[430px] w-full object-contain" />{loading && <div className="absolute inset-0 grid place-items-center bg-black/70"><p className="font-bold text-blue-300">Lendo… {progress}%</p></div>}</div> : <div className="flex min-h-[430px] flex-col items-center justify-center text-center"><Upload className="h-9 w-9 text-blue-400" /><p className="mt-4 font-bold text-white">Clique ou arraste a imagem</p><p className="mt-1 text-xs text-slate-600">O OCR tenta preencher os quatro campos.</p></div>}</div><div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-5"><div className="grid gap-3 sm:grid-cols-2"><Input label="Cliente" value={client} onChange={setClient} /><Input label="Telefone" value={phone} onChange={(v) => setPhone(formatPhone(v))} /><Input label="Valor" value={amount} onChange={setAmount} /><Input label="Data orçamento" value={budgetDate} onChange={setBudgetDate} placeholder="DD/MM/AAAA" /></div><div className="mt-5"><p className="text-[11px] font-semibold text-slate-500">Motivo da não compra</p>{reasonMode === "preset" ? <div className="mt-2 flex flex-wrap gap-2">{presetReasons.map((value) => <button key={value} onClick={() => setReason(value)} className={`rounded-xl border px-3 py-2 text-xs font-bold ${reason === value ? "border-blue-500 bg-blue-500/15 text-blue-300" : "border-slate-800 text-slate-500"}`}>{value}</button>)}<button onClick={() => setReasonMode("free")} className="rounded-xl border border-slate-800 px-3 py-2 text-xs font-bold text-slate-500">Outro / opção livre</button></div> : <div className="mt-2 rounded-xl border border-blue-500/20 bg-blue-500/[.05] p-3"><input value={freeReason} onChange={(e) => setFreeReason(e.target.value)} placeholder="Escreva o motivo" className="h-11 w-full rounded-xl border border-slate-800 bg-[#080b10] px-3 text-sm text-white outline-none focus:border-blue-500" /><button onClick={() => { setReasonMode("preset"); setFreeReason(""); }} className="mt-2 text-[10px] font-bold text-blue-400">Usar motivo pronto</button></div>}</div><label className="mt-5 block"><span className="text-[11px] font-semibold text-slate-500">Observação</span><textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className="mt-2 w-full resize-none rounded-xl border border-slate-800 bg-[#080b10] px-3 py-2.5 text-sm text-white outline-none" placeholder="Detalhes importantes do cliente" /></label><div className="mt-5"><p className="text-[11px] font-semibold text-slate-500">Temperatura</p><div className="mt-2 grid grid-cols-3 gap-2">{priorities.map((value) => <button key={value} onClick={() => setPriority(value)} className={`rounded-xl border p-3 text-xs font-bold ${priority === value ? tempClass(value) : "border-slate-800 text-slate-500"}`}>{priorityLabel(value)}</button>)}</div></div><div className="mt-5"><p className="text-[11px] font-semibold text-slate-500">Primeiro follow-up</p><div className="mt-2 grid grid-cols-3 gap-2">{(["today", "tomorrow", "custom"] as ScheduleMode[]).map((value) => <button key={value} onClick={() => setScheduleMode(value)} className={`rounded-xl border p-3 text-xs font-bold ${scheduleMode === value ? "border-blue-500 bg-blue-500/15 text-blue-300" : "border-slate-800 text-slate-500"}`}>{value === "today" ? "Hoje" : value === "tomorrow" ? "Amanhã" : "Data"}</button>)}</div>{scheduleMode === "custom" && <input type="date" min={todayKey} value={customDate} onChange={(e) => setCustomDate(e.target.value)} className="mt-3 h-11 w-full rounded-xl border border-slate-800 bg-[#080b10] px-3 text-sm text-white" />}</div><div className="mt-5 rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs text-slate-400">Responsável: <strong className="text-white">{seller.name}</strong></div><button onClick={save} className="mt-6 h-12 w-full rounded-xl bg-blue-600 text-sm font-black text-white">Salvar na minha agenda</button></div></div></div>;
}

function Input({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string }) {
  return <label className="block"><span className="text-[11px] font-semibold text-slate-500">{label}</span><input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="mt-1.5 h-11 w-full rounded-xl border border-slate-800 bg-[#080b10] px-3 text-sm font-semibold text-white outline-none focus:border-blue-500" /></label>;
}

function FollowUps({ items, todayKey, onOutcome }: { items: FollowUpItem[]; todayKey: string; onOutcome: (item: FollowUpItem, result: Outcome, returnDate?: string) => void }) {
  const [filter, setFilter] = useState<Filter>("hoje");
  const [search, setSearch] = useState("");
  const tomorrow = tomorrowKey();
  const filtered = items.filter((item) => {
    if (!`${item.clientName} ${item.phone} ${item.notes || ""} ${item.reason || ""}`.toLowerCase().includes(search.toLowerCase())) return false;
    if (filter === "hoje") return item.scheduledDate === todayKey && activeStatuses.includes(item.status);
    if (filter === "amanha") return item.scheduledDate === tomorrow && activeStatuses.includes(item.status);
    if (filter === "atrasados") return !!item.scheduledDate && item.scheduledDate < todayKey && activeStatuses.includes(item.status);
    if (filter === "ativos") return activeStatuses.includes(item.status);
    return true;
  }).sort((a, b) => {
    const rank = (row: FollowUpItem) => activeStatuses.includes(row.status) ? 0 : row.status === "won" ? 1 : row.status === "lost" ? 3 : 2;
    return rank(a) - rank(b) || (a.scheduledDate || "9999").localeCompare(b.scheduledDate || "9999");
  });
  const labels: Record<Filter, string> = { hoje: "Hoje", amanha: "Amanhã", atrasados: "Atrasados", ativos: "Ativos", todos: "Todos" };
  return <div className="space-y-5"><div><h1 className="text-3xl font-black text-white">Meus follow-ups</h1><p className="mt-2 text-sm text-slate-500">Somente sua carteira.</p></div><div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"><div className="flex flex-wrap gap-2">{(Object.keys(labels) as Filter[]).map((value) => <button key={value} onClick={() => setFilter(value)} className={`rounded-xl border px-3 py-2 text-xs font-bold ${filter === value ? value === "atrasados" ? "border-red-500 bg-red-500/15 text-red-300" : "border-blue-500 bg-blue-500/15 text-blue-300" : "border-slate-800 bg-slate-950 text-slate-500"}`}>{labels[value]}</button>)}</div><div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-600" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar meu cliente" className="h-10 rounded-xl border border-slate-800 bg-slate-950 pl-9 pr-3 text-xs outline-none lg:w-72" /></div></div><div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/60"><div className="divide-y divide-slate-900">{filtered.length ? filtered.map((item) => <Row key={item.id} item={item} todayKey={todayKey} onOutcome={onOutcome} />) : <Empty title="Nenhum follow-up nesta seleção." subtitle="Sua agenda está limpa para esse filtro." />}</div></div></div>;
}

function Row({ item, todayKey, onOutcome }: { item: FollowUpItem; todayKey: string; onOutcome: (item: FollowUpItem, result: Outcome, returnDate?: string) => void }) {
  const [open, setOpen] = useState(false);
  const [returnDate, setReturnDate] = useState(tomorrowKey());
  const active = activeStatuses.includes(item.status);
  const overdue = active && !!item.scheduledDate && item.scheduledDate < todayKey;
  return <div className="p-4"><div className="flex flex-col gap-4 lg:flex-row lg:items-center"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="font-bold text-slate-200">{item.clientName}</p><TempBadge priority={item.priority} />{overdue && <Badge tone="red">ATRASADO</Badge>}{item.status === "won" && <Badge tone="green">VENDIDO</Badge>}{item.status === "lost" && <Badge tone="red">PERDIDO</Badge>}</div><div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500"><span>{item.phone}</span><span>{formatCurrencyBRL(item.budgetAmount)}</span><span>{item.reason || "Sem motivo"}</span></div>{item.notes && <div className="mt-3 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2 text-[11px] text-slate-400"><strong>Obs.:</strong> {item.notes}</div>}</div><div className="flex items-center gap-3"><div className="text-right"><p className="text-xs font-bold text-slate-300">{item.scheduledDate === todayKey ? "Hoje" : formatDate(item.scheduledDate)}</p><p className="text-[10px] text-slate-600">{item.scheduledTime}</p></div>{active ? <button onClick={() => setOpen((v) => !v)} className="rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-black text-white">Fazer follow-up</button> : item.status === "won" ? <Badge tone="green">VENDIDO</Badge> : <Badge tone="red">PERDIDO</Badge>}</div></div>{open && <div className="mt-4 grid gap-2 rounded-xl border border-slate-800 bg-[#080b10] p-4 sm:grid-cols-2 lg:grid-cols-4"><button onClick={() => { onOutcome(item, "won"); setOpen(false); }} className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-left text-xs font-bold text-emerald-300">Comprou</button><button onClick={() => { onOutcome(item, "no-answer"); setOpen(false); }} className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-left text-xs font-bold text-amber-300">Não respondeu</button><button onClick={() => { onOutcome(item, "lost"); setOpen(false); }} className="rounded-xl border border-red-500/25 bg-red-500/10 p-3 text-left text-xs font-bold text-red-300">Perdeu</button><div className="rounded-xl border border-blue-500/25 bg-blue-500/10 p-3"><input type="date" min={todayKey} value={returnDate} onChange={(e) => setReturnDate(e.target.value)} className="h-8 w-full rounded-lg border border-blue-500/20 bg-black/20 px-2 text-[11px]" /><button onClick={() => { onOutcome(item, "later", returnDate); setOpen(false); }} className="mt-2 w-full rounded-lg bg-blue-600 py-1.5 text-[10px] font-bold text-white">Retornar depois</button></div></div>}</div>;
}

function Badge({ children, tone }: { children: ReactNode; tone: "green" | "red" }) {
  const cls = tone === "green" ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300" : "border-red-500/25 bg-red-500/10 text-red-300";
  return <span className={`rounded-full border px-2 py-1 text-[10px] font-black ${cls}`}>{children}</span>;
}

function Clients({ items }: { items: FollowUpItem[] }) {
  const groups = useMemo(() => {
    const map = new Map<string, FollowUpItem[]>();
    items.forEach((item) => { const key = `${item.phone}-${item.clientName}`; map.set(key, [...(map.get(key) || []), item]); });
    return Array.from(map.values());
  }, [items]);
  return <div className="space-y-5"><div><h1 className="text-3xl font-black text-white">Meus clientes</h1><p className="mt-2 text-sm text-slate-500">Somente os clientes vinculados ao seu usuário.</p></div>{groups.length ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{groups.map((history) => { const item = history[0]!; return <div key={`${item.clientName}-${item.phone}`} className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4"><div className="flex justify-between"><div><p className="font-bold text-white">{item.clientName}</p><p className="mt-1 text-xs text-slate-500">{item.phone}</p></div><UserRound className="h-5 w-5 text-slate-600" /></div><p className="mt-4 text-xs text-slate-500">{history.length} orçamento(s) • {formatCurrencyBRL(history.reduce((sum, row) => sum + row.budgetAmount, 0))}</p>{item.notes && <p className="mt-3 text-[11px] text-slate-500">Obs.: {item.notes}</p>}</div>; })}</div> : <Empty title="Nenhum cliente cadastrado." subtitle="Sua carteira está vazia." />}</div>;
}

function Performance({ items, recovered, conversion, overdue }: { items: FollowUpItem[]; recovered: number; conversion: number; overdue: number }) {
  const completed = items.filter((item) => ["won", "lost", "completed"].includes(item.status));
  const won = items.filter((item) => item.status === "won");
  const attempts = items.reduce((sum, item) => sum + (item.attempts || 0), 0);
  return <div className="space-y-6"><div><h1 className="text-3xl font-black text-white">Meu desempenho</h1><p className="mt-2 text-sm text-slate-500">Indicadores apenas da sua execução.</p></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"><Metric title="Cadastrados" value={String(items.length)} subtitle={`${attempts} tentativas`} icon={<CalendarDays className="h-5 w-5" />} /><Metric title="Concluídos" value={String(completed.length)} subtitle="com resultado final" icon={<CheckCircle2 className="h-5 w-5" />} /><Metric title="Atrasados" value={String(overdue)} subtitle="pendências" icon={<Clock3 className="h-5 w-5" />} danger /><Metric title="Minha conversão" value={`${conversion.toFixed(1)}%`} subtitle={`${won.length} venda(s)`} icon={<TrendingUp className="h-5 w-5" />} /><Metric title="Valor recuperado" value={formatCurrencyBRL(recovered)} subtitle="dos follow-ups" icon={<CircleDollarSign className="h-5 w-5" />} /></div></div>;
}

function Empty({ title, subtitle }: { title: string; subtitle: string }) {
  return <div className="p-12 text-center"><CheckCircle2 className="mx-auto h-8 w-8 text-slate-700" /><p className="mt-3 text-sm font-bold text-slate-400">{title}</p><p className="mt-1 text-xs text-slate-600">{subtitle}</p></div>;
}
