import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import {
  ArrowLeft,
  BarChart3,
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
  Settings,
  Snowflake,
  Sparkles,
  Target,
  ThermometerSun,
  Trash2,
  TrendingUp,
  Trophy,
  Upload,
  UserPlus,
  UserRound,
  Users,
  XCircle,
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

const FOLLOWUP_STORAGE_KEY = "casa-do-aco-followup-v7";
const SELLER_STORAGE_KEY = "casa-do-aco-sellers-v1";
const FOLLOWUP_REMOTE_SYNC_EVENT = "followup:remote-sync";
const FOLLOWUP_LOCAL_CHANGED_EVENT = "followup:local-changed";
const LEGACY_KEYS = [
  "casa-do-aco-followup-v4",
  "casa-do-aco-followup-v5",
  "casa-do-aco-followup-notes-v1",
];

type LeaderTab = "Painel" | "Novo follow-up" | "Follow-ups" | "Clientes" | "Ranking" | "Relatórios" | "Configurações";
type SellerTab = "Meu painel" | "Novo follow-up" | "Meus follow-ups" | "Meus clientes" | "Meu desempenho";
type QueueFilter = "hoje" | "amanha" | "atrasados" | "quentes" | "todos" | "vendidos" | "perdidos";
type SellerQueueFilter = "hoje" | "amanha" | "atrasados" | "ativos" | "todos";
type Outcome = "won" | "no-answer" | "later" | "lost";
type ScheduleMode = "today" | "tomorrow" | "custom";

interface SellerRecord {
  id: string;
  name: string;
  createdAt: string;
}

const reasons: FollowUpReason[] = ["Vai pensar", "Sem dinheiro", "Vai falar com a esposa", "Não atendeu", "Pediu desconto"];
const priorities: FollowUpPriority[] = ["high", "medium", "low"];
const activeStatuses = ["pending", "rescheduled"];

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

function compactItemsForStorage(items: FollowUpItem[]) {
  return items.map(({ quoteImage: _quoteImage, ...item }) => item as FollowUpItem);
}

function loadItems(): FollowUpItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(FOLLOWUP_STORAGE_KEY);
    if (!raw) return [];
    return compactItemsForStorage(JSON.parse(raw) as FollowUpItem[]);
  } catch {
    return [];
  }
}

function loadSellers(): SellerRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SELLER_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SellerRecord[]) : [];
  } catch {
    return [];
  }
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

function scheduleLabel(value: string | undefined, todayKey: string) {
  if (!value) return "Sem data";
  if (value === todayKey) return "Hoje";
  if (value === tomorrowKey()) return "Amanhã";
  return formatDateBR(value);
}

function formatPhone(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  if (digits.length <= 2) return digits ? `(${digits}` : "";
  const ddd = digits.slice(0, 2);
  const rest = digits.slice(2);
  if (digits.length <= 10) return `(${ddd}) ${rest.slice(0, 4)}${rest.length > 4 ? `-${rest.slice(4, 8)}` : ""}`;
  return `(${ddd}) ${rest.slice(0, 5)}${rest.length > 5 ? `-${rest.slice(5, 9)}` : ""}`;
}

function validatePhone(value: string) {
  const digits = value.replace(/\D/g, "");
  if (digits.length !== 10 && digits.length !== 11) return { valid: false, message: "Informe DDD + 8 ou 9 dígitos." };
  const ddd = digits.slice(0, 2);
  if (!VALID_DDDS.has(ddd)) return { valid: false, message: "DDD brasileiro inválido." };
  if (digits.length === 11 && digits[2] !== "9") return { valid: false, message: "Celular com 11 dígitos deve começar com 9 após o DDD." };
  return { valid: true, message: "Telefone válido." };
}

function formatBudgetDate(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function validateBudgetDate(value: string) {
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

function moneyToNumber(value: string) {
  const parsed = Number(value.replace(/R\$/gi, "").replace(/\s/g, "").replace(/\./g, "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : 0;
}

const priorityClasses: Record<FollowUpPriority, string> = {
  high: "border-rose-500/30 bg-rose-500/10 text-rose-300",
  medium: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  low: "border-sky-500/30 bg-sky-500/10 text-sky-300",
};

function TemperatureBadge({ priority }: { priority: FollowUpPriority }) {
  const icon = priority === "high" ? <Flame className="h-3.5 w-3.5" /> : priority === "medium" ? <ThermometerSun className="h-3.5 w-3.5" /> : <Snowflake className="h-3.5 w-3.5" />;
  return <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-bold ${priorityClasses[priority]}`}>{icon}{priorityLabel(priority)}</span>;
}

function MetricCard({ title, value, subtitle, icon, danger = false }: { title: string; value: string; subtitle: string; icon: ReactNode; danger?: boolean }) {
  return <div className={`rounded-2xl border p-4 ${danger ? "border-red-500/20 bg-red-500/[.04]" : "border-slate-800 bg-slate-950/70"}`}><div className="flex items-start justify-between gap-3"><div><p className="text-xs text-slate-500">{title}</p><p className={`mt-2 text-2xl font-black ${danger ? "text-red-300" : "text-white"}`}>{value}</p><p className="mt-1 text-[10px] text-slate-600">{subtitle}</p></div><span className={`grid h-9 w-9 place-items-center rounded-xl border ${danger ? "border-red-500/20 bg-red-500/10 text-red-300" : "border-blue-500/20 bg-blue-500/10 text-blue-300"}`}>{icon}</span></div></div>;
}

export function FollowUpSystemApp() {
  const [items, setItems] = useState<FollowUpItem[]>(loadItems);
  const [sellers, setSellers] = useState<SellerRecord[]>(loadSellers);
  const [mode, setMode] = useState<"leader" | "seller">("leader");
  const [previewSellerId, setPreviewSellerId] = useState("");

  useEffect(() => {
    LEGACY_KEYS.forEach((key) => window.localStorage.removeItem(key));
  }, []);

  useEffect(() => {
    const compactItems = compactItemsForStorage(items);
    const serialized = JSON.stringify(compactItems);
    let stored = false;
    try {
      window.localStorage.setItem(FOLLOWUP_STORAGE_KEY, serialized);
      stored = true;
    } catch (error) {
      console.warn("Limpando cache pesado de follow-ups.", error);
      try {
        window.localStorage.removeItem(FOLLOWUP_STORAGE_KEY);
        window.localStorage.setItem(FOLLOWUP_STORAGE_KEY, serialized);
        stored = true;
      } catch (retryError) {
        console.error("Não foi possível atualizar o cache local de follow-ups.", retryError);
      }
    }
    if (stored) window.dispatchEvent(new Event(FOLLOWUP_LOCAL_CHANGED_EVENT));
  }, [items]);

  useEffect(() => {
    const applyRemoteState = () => setItems(loadItems());
    window.addEventListener(FOLLOWUP_REMOTE_SYNC_EVENT, applyRemoteState);
    return () => window.removeEventListener(FOLLOWUP_REMOTE_SYNC_EVENT, applyRemoteState);
  }, []);

  useEffect(() => {
    window.localStorage.setItem(SELLER_STORAGE_KEY, JSON.stringify(sellers));
    if (previewSellerId && !sellers.some((seller) => seller.id === previewSellerId)) {
      setPreviewSellerId(sellers[0]?.id ?? "");
    }
  }, [sellers, previewSellerId]);

  const openSellerPreview = (sellerId?: string) => {
    if (!sellers.length) {
      toast.error("Cadastre pelo menos um vendedor em Configurações.");
      return;
    }
    setPreviewSellerId(sellerId ?? sellers[0]!.id);
    setMode("seller");
  };

  if (mode === "seller") {
    const seller = sellers.find((row) => row.id === previewSellerId) ?? sellers[0];
    if (!seller) {
      return <div className="min-h-screen bg-[#05070a] p-8 text-white"><button onClick={() => setMode("leader")} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold">Voltar ao modo líder</button></div>;
    }
    return <SellerApp seller={seller} sellers={sellers} items={items} setItems={setItems} onSellerChange={setPreviewSellerId} onBack={() => setMode("leader")} />;
  }

  return <LeaderApp items={items} setItems={setItems} sellers={sellers} setSellers={setSellers} onPreviewSeller={openSellerPreview} />;
}

function LeaderApp({ items, setItems, sellers, setSellers, onPreviewSeller }: { items: FollowUpItem[]; setItems: React.Dispatch<React.SetStateAction<FollowUpItem[]>>; sellers: SellerRecord[]; setSellers: React.Dispatch<React.SetStateAction<SellerRecord[]>>; onPreviewSeller: (sellerId?: string) => void }) {
  const [tab, setTab] = useState<LeaderTab>("Painel");
  const todayKey = toDateKey(new Date());
  const active = items.filter((item) => activeStatuses.includes(item.status));
  const today = active.filter((item) => item.scheduledDate === todayKey);
  const overdue = active.filter((item) => !!item.scheduledDate && item.scheduledDate < todayKey);
  const hot = active.filter((item) => item.priority === "high");
  const won = items.filter((item) => item.status === "won");
  const recovered = won.reduce((sum, item) => sum + (item.convertedAmount || item.budgetAmount), 0);
  const opportunity = active.reduce((sum, item) => sum + item.budgetAmount, 0);

  const updateItem = (id: string, patch: Partial<FollowUpItem>) => setItems((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item));
  const applyOutcome = (item: FollowUpItem, outcome: Outcome, returnDate?: string) => applyFollowUpOutcome(item, outcome, updateItem, returnDate);
  const reopenFollowUp = (item: FollowUpItem) => {
    if (!window.confirm(`Reabrir o follow-up de ${item.clientName}? Ele voltará para a agenda de hoje do vendedor.`)) return;
    updateItem(item.id, {
      status: "pending",
      scheduledDate: todayKey,
      scheduledTime: "09:00",
      completedAt: undefined,
      convertedAmount: undefined,
    });
    toast.success("Follow-up reaberto", { description: `${item.clientName} voltou para a agenda de hoje.` });
  };

  const nav: Array<{ label: LeaderTab; icon: ReactNode }> = [
    { label: "Painel", icon: <LayoutDashboard className="h-4 w-4" /> },
    { label: "Novo follow-up", icon: <Sparkles className="h-4 w-4" /> },
    { label: "Follow-ups", icon: <Clock3 className="h-4 w-4" /> },
    { label: "Clientes", icon: <Users className="h-4 w-4" /> },
    { label: "Ranking", icon: <Trophy className="h-4 w-4" /> },
    { label: "Relatórios", icon: <BarChart3 className="h-4 w-4" /> },
    { label: "Configurações", icon: <Settings className="h-4 w-4" /> },
  ];

  return <div className="min-h-screen bg-[#05070a] text-slate-100">
    <header className="sticky top-0 z-40 border-b border-slate-800 bg-[#05070a]/95 backdrop-blur-xl"><div className="mx-auto flex min-h-16 max-w-[1500px] items-center gap-5 px-4 lg:px-7"><button onClick={() => setTab("Painel")} className="flex shrink-0 items-center gap-2.5"><span className="grid h-9 w-9 place-items-center rounded-xl border border-blue-500/30 bg-blue-500/10 text-blue-400"><Target className="h-5 w-5" /></span><div className="text-left"><div className="font-black text-white">FollowUp <span className="text-blue-400">PRO</span></div><div className="text-[9px] uppercase tracking-[.18em] text-slate-600">Casa do Aço</div></div></button><nav className="hidden flex-1 items-center gap-1 overflow-x-auto lg:flex">{nav.map((item) => <button key={item.label} onClick={() => setTab(item.label)} className={`flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold ${tab === item.label ? "bg-blue-500/10 text-blue-300" : "text-slate-500 hover:bg-slate-900 hover:text-slate-200"}`}>{item.icon}{item.label}{item.label === "Follow-ups" && active.length > 0 && <span className="rounded-full bg-blue-500/15 px-1.5 py-0.5 text-[9px]">{active.length}</span>}</button>)}</nav><div className="ml-auto flex items-center gap-3"><div className="text-right"><p className="text-xs font-bold text-white">Modo Líder</p><p className="text-[10px] text-slate-600">Gestão comercial</p></div><button onClick={() => onPreviewSeller()} className="hidden items-center gap-2 rounded-xl border border-blue-500/30 bg-blue-500/10 px-3 py-2 text-xs font-bold text-blue-300 md:inline-flex"><Eye className="h-4 w-4" />Ver como vendedor</button></div></div><div className="flex gap-1 overflow-x-auto border-t border-slate-900 px-3 py-2 lg:hidden">{nav.map((item) => <button key={item.label} onClick={() => setTab(item.label)} className={`shrink-0 rounded-lg px-3 py-1.5 text-[11px] ${tab === item.label ? "bg-blue-500/15 text-blue-300" : "text-slate-500"}`}>{item.label}</button>)}</div></header>
    <main className="mx-auto max-w-[1500px] px-4 py-6 lg:px-7 lg:py-8">
      {tab === "Painel" && <LeaderDashboard items={items} today={today} overdue={overdue} hot={hot} active={active} recovered={recovered} opportunity={opportunity} todayKey={todayKey} onNew={() => setTab("Novo follow-up")} onQueue={() => setTab("Follow-ups")} onOutcome={applyOutcome} />}
      {tab === "Novo follow-up" && <FollowUpForm sellers={sellers} onSave={(item) => { setItems((current) => [item, ...current]); setTab("Follow-ups"); }} />}
      {tab === "Follow-ups" && <LeaderFollowUps items={items} todayKey={todayKey} onOutcome={applyOutcome} onReopen={reopenFollowUp} />}
      {tab === "Clientes" && <ClientsView items={items} />}
      {tab === "Ranking" && <RankingView items={items} sellers={sellers} todayKey={todayKey} />}
      {tab === "Relatórios" && <ReportsView items={items} sellers={sellers} todayKey={todayKey} />}
      {tab === "Configurações" && <SettingsView items={items} setItems={setItems} sellers={sellers} setSellers={setSellers} onPreviewSeller={onPreviewSeller} />}
    </main>
  </div>;
}

function LeaderDashboard({ items, today, overdue, hot, active, recovered, opportunity, todayKey, onNew, onQueue, onOutcome }: { items: FollowUpItem[]; today: FollowUpItem[]; overdue: FollowUpItem[]; hot: FollowUpItem[]; active: FollowUpItem[]; recovered: number; opportunity: number; todayKey: string; onNew: () => void; onQueue: () => void; onOutcome: (item: FollowUpItem, outcome: Outcome, returnDate?: string) => void }) {
  const queue = [...overdue, ...today.filter((item) => !overdue.some((row) => row.id === item.id))].slice(0, 8);
  return <div className="space-y-6"><section className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between"><div><p className="text-xs font-semibold uppercase tracking-[.18em] text-blue-400">Central de execução</p><h1 className="mt-2 text-3xl font-black text-white">Comece o dia do zero e acompanhe tudo daqui.</h1><p className="mt-2 text-sm text-slate-500">Cadastre vendedores, registre orçamentos e acompanhe a execução dos follow-ups.</p></div><button onClick={onNew} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-black text-white"><ImagePlus className="h-4 w-4" />Adicionar orçamento</button></section><section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><MetricCard title="Para hoje" value={String(today.length + overdue.length)} subtitle={`${overdue.length} atrasado(s)`} icon={<Clock3 className="h-5 w-5" />} /><MetricCard title="Clientes quentes" value={String(hot.length)} subtitle="prioridade máxima" icon={<Flame className="h-5 w-5" />} /><MetricCard title="Oportunidade ativa" value={formatCurrencyBRL(opportunity)} subtitle={`${active.length} orçamentos abertos`} icon={<CircleDollarSign className="h-5 w-5" />} /><MetricCard title="Valor recuperado" value={formatCurrencyBRL(recovered)} subtitle={`${items.filter((item) => item.status === "won").length} vendas recuperadas`} icon={<CheckCircle2 className="h-5 w-5" />} /></section><section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/60"><div className="flex items-center justify-between border-b border-slate-800 px-5 py-4"><div><h2 className="font-bold text-white">Fila prioritária</h2><p className="text-[11px] text-slate-500">Atrasados primeiro, depois os de hoje.</p></div><button onClick={onQueue} className="text-xs font-bold text-blue-400">Ver todos</button></div><div className="divide-y divide-slate-900">{queue.length ? queue.map((item) => <FollowUpRow key={item.id} item={item} todayKey={todayKey} onOutcome={onOutcome} />) : <EmptyState title="Nenhum follow-up para hoje." subtitle="Cadastre seu primeiro orçamento para começar." />}</div></section></div>;
}

function FollowUpForm({ sellers, fixedSeller, onSave }: { sellers: SellerRecord[]; fixedSeller?: SellerRecord; onSave: (item: FollowUpItem) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [image, setImage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [client, setClient] = useState("");
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [budgetDate, setBudgetDate] = useState("");
  const [reason, setReason] = useState<FollowUpReason>("Vai pensar");
  const [notes, setNotes] = useState("");
  const [priority, setPriority] = useState<FollowUpPriority>("high");
  const [sellerId, setSellerId] = useState(fixedSeller?.id ?? sellers[0]?.id ?? "");
  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>("today");
  const [customDate, setCustomDate] = useState(toDateKey(new Date()));
  const todayKey = toDateKey(new Date());
  const followDate = scheduleMode === "today" ? todayKey : scheduleMode === "tomorrow" ? tomorrowKey() : customDate;
  const phoneValidation = validatePhone(phone);
  const dateValidation = validateBudgetDate(budgetDate);

  useEffect(() => {
    if (fixedSeller) setSellerId(fixedSeller.id);
    else if (!sellers.some((seller) => seller.id === sellerId)) setSellerId(sellers[0]?.id ?? "");
  }, [fixedSeller, sellerId, sellers]);

  const processFile = async (file: File | Blob) => {
    if (file instanceof File && !file.type.startsWith("image/")) return toast.error("Envie uma imagem ou print do orçamento.");
    setLoading(true); setProgress(5);
    const reader = new FileReader(); reader.onload = () => setImage(reader.result as string); reader.readAsDataURL(file);
    try {
      const result = await performCasaDoAcoOCR(file, setProgress);
      setClient(result.clientName);
      setPhone(formatPhone(result.phone));
      setAmount(result.budgetAmount);
      setBudgetDate(formatBudgetDate(result.budgetDate));
      const count = Object.values(result.fieldsDetected).filter(Boolean).length;
      toast[count === 4 ? "success" : "info"](count === 4 ? "4 campos extraídos. Confira e confirme." : `${count}/4 campos lidos. Complete o restante manualmente.`);
    } catch {
      toast.error("Não foi possível ler o orçamento.");
    } finally {
      setLoading(false); setProgress(100);
    }
  };

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const file = Array.from(event.clipboardData?.files || [])[0];
      if (file?.type.startsWith("image/")) { event.preventDefault(); void processFile(file); }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  const save = () => {
    const seller = fixedSeller ?? sellers.find((row) => row.id === sellerId);
    const value = moneyToNumber(amount);
    if (!seller) return toast.error("Cadastre ou selecione um vendedor responsável.");
    if (!client.trim()) return toast.error("Informe o nome do cliente.");
    if (!phoneValidation.valid) return toast.error(phoneValidation.message);
    if (!value) return toast.error("Informe um valor de orçamento válido.");
    if (!dateValidation.valid) return toast.error(dateValidation.message);
    if (!followDate || followDate < todayKey) return toast.error("A data do follow-up deve ser hoje ou futura.");

    const item: FollowUpItem = {
      id: `fup-${Date.now()}`,
      clientName: client.trim(),
      phone: formatPhone(phone),
      budgetAmount: value,
      budgetDate: budgetDate.trim(),
      reason,
      priority,
      scheduledDate: followDate,
      scheduledTime: "09:00",
      status: "pending",
      sellerName: seller.name,
      attempts: 0,
      createdAt: new Date().toISOString(),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    };
    onSave(item);
    toast.success("Follow-up criado", { description: `${client.trim()} entrou na agenda de ${seller.name}.` });
  };

  const drop = (event: DragEvent<HTMLDivElement>) => { event.preventDefault(); setDragging(false); const file = event.dataTransfer.files?.[0]; if (file) void processFile(file); };

  return <div className="space-y-6"><div><p className="text-xs font-semibold uppercase tracking-[.18em] text-blue-400">Novo follow-up</p><h1 className="mt-2 text-3xl font-black text-white">Orçamento → próxima ação.</h1><p className="mt-2 text-sm text-slate-500">Leia o orçamento, confirme os dados e escolha quando o cliente entra na fila.</p></div>{!sellers.length && !fixedSeller ? <div className="rounded-2xl border border-amber-500/20 bg-amber-500/10 p-5 text-sm text-amber-200"><strong>Cadastre um vendedor primeiro.</strong><p className="mt-1 text-amber-300/70">Vá em Configurações → Cadastro de vendedores.</p></div> : null}<div className="grid gap-5 xl:grid-cols-[1fr_1.05fr]"><div onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={drop} onClick={() => inputRef.current?.click()} className={`min-h-[500px] cursor-pointer rounded-2xl border-2 border-dashed p-5 ${dragging ? "border-blue-500 bg-blue-500/5" : "border-slate-800 bg-slate-950/60"}`}><input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void processFile(file); }} />{image ? <div className="relative flex min-h-[450px] items-center justify-center overflow-hidden rounded-xl bg-black"><img src={image} alt="Orçamento" className="max-h-[450px] w-full object-contain" />{loading && <div className="absolute inset-0 grid place-items-center bg-black/70"><p className="font-bold text-blue-300">Lendo orçamento… {progress}%</p></div>}</div> : <div className="flex min-h-[450px] flex-col items-center justify-center text-center"><Upload className="h-9 w-9 text-blue-400" /><p className="mt-4 font-bold text-white">Cole o print com Ctrl+V</p><p className="mt-1 text-xs text-slate-600">Ou clique/arraste uma imagem.</p></div>}</div><div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-5"><h2 className="font-bold text-white">Confirme os dados</h2><div className="mt-5 grid gap-4 sm:grid-cols-2"><Field label="Cliente"><input value={client} onChange={(event) => setClient(event.target.value)} className="input-base" /></Field><Field label="Telefone com DDD"><input inputMode="numeric" value={phone} onChange={(event) => setPhone(formatPhone(event.target.value))} placeholder="(92) 99999-9999" className="input-base" /><Hint valid={phone ? phoneValidation.valid : undefined}>{phone ? phoneValidation.message : "DDD válido + 8 ou 9 dígitos."}</Hint></Field><Field label="Valor do orçamento"><input value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="3.870,00" className="input-base" /></Field><Field label="Data do orçamento"><input inputMode="numeric" value={budgetDate} onChange={(event) => setBudgetDate(formatBudgetDate(event.target.value))} placeholder="DD/MM/AAAA" className="input-base" /><Hint valid={budgetDate ? dateValidation.valid : undefined}>{budgetDate ? dateValidation.message : `DD/MM/AAAA; ano ${new Date().getFullYear()} ou futuro.`}</Hint></Field></div><div className="mt-5"><p className="text-[11px] font-semibold text-slate-500">Motivo da não compra</p><div className="mt-2 flex flex-wrap gap-2">{reasons.map((value) => <button key={value} onClick={() => setReason(value)} className={`rounded-xl border px-3 py-2 text-xs font-bold ${reason === value ? "border-blue-500 bg-blue-500/15 text-blue-300" : "border-slate-800 text-slate-500"}`}>{value}</button>)}</div></div><Field label="Observação livre"><textarea value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={500} rows={3} placeholder="Ex.: cliente está esperando o pedreiro confirmar a medida; ligar depois das 15h." className="mt-2 w-full resize-none rounded-xl border border-slate-800 bg-[#080b10] px-3 py-2.5 text-sm text-white outline-none focus:border-blue-500" /></Field><div className="mt-5"><p className="text-[11px] font-semibold text-slate-500">Temperatura</p><div className="mt-2 grid grid-cols-3 gap-2">{priorities.map((value) => <button key={value} onClick={() => setPriority(value)} className={`rounded-xl border p-3 text-xs font-bold ${priority === value ? priorityClasses[value] : "border-slate-800 text-slate-500"}`}>{priorityLabel(value)}</button>)}</div></div><div className="mt-5"><p className="text-[11px] font-semibold text-slate-500">Quando fazer o primeiro follow-up?</p><div className="mt-2 grid grid-cols-3 gap-2">{(["today", "tomorrow", "custom"] as ScheduleMode[]).map((value) => <button key={value} onClick={() => setScheduleMode(value)} className={`rounded-xl border p-3 text-xs font-bold ${scheduleMode === value ? "border-blue-500 bg-blue-500/15 text-blue-300" : "border-slate-800 text-slate-500"}`}>{value === "today" ? "Hoje" : value === "tomorrow" ? "Amanhã" : "Data personalizada"}</button>)}</div>{scheduleMode === "custom" && <input type="date" min={todayKey} value={customDate} onChange={(event) => setCustomDate(event.target.value)} className="input-base mt-3" />}</div>{fixedSeller ? <div className="mt-5 rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs text-slate-400">Responsável: <strong className="text-white">{fixedSeller.name}</strong></div> : <Field label="Vendedor responsável"><select value={sellerId} onChange={(event) => setSellerId(event.target.value)} className="input-base mt-2" disabled={!sellers.length}><option value="">Selecione</option>{sellers.map((seller) => <option key={seller.id} value={seller.id}>{seller.name}</option>)}</select></Field>}<button onClick={save} disabled={!fixedSeller && !sellers.length} className="mt-6 h-12 w-full rounded-xl bg-blue-600 text-sm font-black text-white disabled:cursor-not-allowed disabled:opacity-40">Salvar e colocar na agenda</button></div></div><style>{`.input-base{height:44px;width:100%;border-radius:12px;border:1px solid rgb(30 41 59);background:#080b10;padding:0 12px;font-size:13px;font-weight:600;color:white;outline:none}.input-base:focus{border-color:rgb(59 130 246)}`}</style></div>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="mt-4 block space-y-1.5"><span className="text-[11px] font-semibold text-slate-500">{label}</span>{children}</label>;
}

function Hint({ children, valid }: { children: ReactNode; valid?: boolean }) {
  return <p className={`text-[10px] ${valid === false ? "text-red-400" : "text-slate-600"}`}>{children}</p>;
}

function applyFollowUpOutcome(item: FollowUpItem, outcome: Outcome, update: (id: string, patch: Partial<FollowUpItem>) => void, returnDate?: string) {
  const now = new Date().toISOString();
  const common = { attempts: (item.attempts || 0) + 1, lastContactAt: now };
  if (outcome === "won") {
    update(item.id, { ...common, status: "won", convertedAmount: item.budgetAmount, completedAt: now });
    toast.success("Venda concluída.");
    return;
  }
  if (outcome === "lost") {
    update(item.id, { ...common, status: "lost", completedAt: now });
    toast.info("Follow-up encerrado como perdido.");
    return;
  }
  if (outcome === "no-answer") {
    update(item.id, { ...common, status: "rescheduled", scheduledDate: tomorrowKey(), scheduledTime: "09:00" });
    toast.info("Não respondeu. Nova tentativa amanhã às 09:00.");
    return;
  }
  if (!returnDate) return toast.error("Escolha a data de retorno.");
  update(item.id, { ...common, status: "rescheduled", scheduledDate: returnDate, scheduledTime: "09:00" });
  toast.success(`Retorno agendado para ${formatDateBR(returnDate)}.`);
}

function FollowUpRow({ item, todayKey, onOutcome, onReopen }: { item: FollowUpItem; todayKey: string; onOutcome: (item: FollowUpItem, outcome: Outcome, returnDate?: string) => void; onReopen?: (item: FollowUpItem) => void }) {
  const [open, setOpen] = useState(false);
  const [returnDate, setReturnDate] = useState(tomorrowKey());
  const isActive = activeStatuses.includes(item.status);
  const isOverdue = isActive && !!item.scheduledDate && item.scheduledDate < todayKey;
  const sold = item.status === "won";
  const lost = item.status === "lost";
  return <div className={`p-4 ${sold ? "bg-emerald-950/5" : lost ? "bg-red-950/5" : ""}`}><div className="flex flex-col gap-4 lg:flex-row lg:items-center"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="font-bold text-slate-200">{item.clientName}</p><TemperatureBadge priority={item.priority} />{isOverdue && <StatusBadge tone="red">ATRASADO</StatusBadge>}{sold && <StatusBadge tone="green">VENDIDO</StatusBadge>}{lost && <StatusBadge tone="red">PERDIDO</StatusBadge>}</div><div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500"><span>{item.phone}</span><span>{formatCurrencyBRL(item.budgetAmount)}</span><span>{item.reason || "Sem motivo"}</span><span>{item.sellerName || "Sem vendedor"}</span></div>{item.notes && <div className="mt-3 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2 text-[11px] leading-relaxed text-slate-400"><strong>Obs.:</strong> {item.notes}</div>}</div><div className="flex items-center gap-3"><div className="text-right"><p className="text-xs font-bold text-slate-300">{scheduleLabel(item.scheduledDate, todayKey)}</p><p className="text-[10px] text-slate-600">{item.scheduledTime}</p></div>{isActive ? <button onClick={() => setOpen((value) => !value)} className="rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-black text-white">Fazer follow-up</button> : sold ? <div className="flex items-center gap-2"><StatusBadge tone="green" large>VENDIDO</StatusBadge>{onReopen && <button type="button" onClick={() => onReopen(item)} className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs font-black text-amber-300">Reabrir</button>}</div> : lost ? <StatusBadge tone="red" large>PERDIDO</StatusBadge> : <StatusBadge tone="gray" large>CONCLUÍDO</StatusBadge>}</div></div>{open && <div className="mt-4 rounded-xl border border-slate-800 bg-[#080b10] p-4"><p className="text-xs font-bold text-white">Qual foi o resultado deste contato?</p><div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4"><OutcomeButton tone="green" title="Comprou" subtitle="Encerra como venda" onClick={() => { onOutcome(item, "won"); setOpen(false); }} /><OutcomeButton tone="amber" title="Não respondeu" subtitle="Nova tentativa amanhã" onClick={() => { onOutcome(item, "no-answer"); setOpen(false); }} /><OutcomeButton tone="red" title="Perdeu" subtitle="Encerra sem venda" onClick={() => { onOutcome(item, "lost"); setOpen(false); }} /><div className="rounded-xl border border-blue-500/25 bg-blue-500/10 p-3"><p className="text-xs font-bold text-blue-300">Retornar depois</p><input type="date" min={todayKey} value={returnDate} onChange={(event) => setReturnDate(event.target.value)} className="mt-2 h-8 w-full rounded-lg border border-blue-500/20 bg-black/20 px-2 text-[11px] text-blue-100" /><button onClick={() => { onOutcome(item, "later", returnDate); setOpen(false); }} className="mt-2 w-full rounded-lg bg-blue-600 py-1.5 text-[10px] font-bold text-white">Agendar</button></div></div></div>}</div>;
}

function StatusBadge({ children, tone, large = false }: { children: ReactNode; tone: "red" | "green" | "gray"; large?: boolean }) {
  const cls = tone === "green" ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300" : tone === "red" ? "border-red-500/25 bg-red-500/10 text-red-300" : "border-slate-700 bg-slate-900 text-slate-400";
  return <span className={`inline-flex items-center justify-center rounded-full border font-black ${cls} ${large ? "min-w-[110px] px-4 py-2.5 text-xs" : "px-2 py-1 text-[10px]"}`}>{children}</span>;
}

function OutcomeButton({ tone, title, subtitle, onClick }: { tone: "green" | "amber" | "red"; title: string; subtitle: string; onClick: () => void }) {
  const cls = tone === "green" ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300" : tone === "amber" ? "border-amber-500/25 bg-amber-500/10 text-amber-300" : "border-red-500/25 bg-red-500/10 text-red-300";
  return <button onClick={onClick} className={`rounded-xl border p-3 text-left text-xs font-bold ${cls}`}>{title}<span className="mt-1 block text-[10px] font-normal opacity-60">{subtitle}</span></button>;
}

function LeaderFollowUps({ items, todayKey, onOutcome, onReopen }: { items: FollowUpItem[]; todayKey: string; onOutcome: (item: FollowUpItem, outcome: Outcome, returnDate?: string) => void; onReopen: (item: FollowUpItem) => void }) {
  const [filter, setFilter] = useState<QueueFilter>("hoje");
  const [search, setSearch] = useState("");
  const [showPeriod, setShowPeriod] = useState(false);
  const now = new Date();
  const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
  const monthEnd = toDateKey(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(monthEnd);
  const [periodActive, setPeriodActive] = useState(false);
  const tomorrow = tomorrowKey();

  const filtered = items.filter((item) => {
    const text = `${item.clientName} ${item.phone} ${item.sellerName || ""} ${item.notes || ""}`.toLowerCase();
    if (!text.includes(search.toLowerCase())) return false;
    if (periodActive && (!item.scheduledDate || item.scheduledDate < from || item.scheduledDate > to)) return false;
    if (filter === "hoje") return item.scheduledDate === todayKey && activeStatuses.includes(item.status);
    if (filter === "amanha") return item.scheduledDate === tomorrow && activeStatuses.includes(item.status);
    if (filter === "atrasados") return !!item.scheduledDate && item.scheduledDate < todayKey && activeStatuses.includes(item.status);
    if (filter === "quentes") return item.priority === "high" && activeStatuses.includes(item.status);
    if (filter === "vendidos") return item.status === "won";
    if (filter === "perdidos") return item.status === "lost";
    return true;
  }).sort((a, b) => {
    const rank = (row: FollowUpItem) => activeStatuses.includes(row.status) ? 0 : row.status === "won" ? 1 : row.status === "lost" ? 3 : 2;
    if (filter === "todos") {
      const diff = rank(a) - rank(b);
      if (diff !== 0) return diff;
    }
    return (a.scheduledDate || "9999").localeCompare(b.scheduledDate || "9999") || a.scheduledTime.localeCompare(b.scheduledTime);
  });

  const labels: Record<QueueFilter, string> = {
    hoje: "Hoje",
    amanha: "Amanhã",
    atrasados: "Atrasados",
    quentes: "Quentes",
    todos: "Todos",
    vendidos: "Vendidos",
    perdidos: "Perdidos",
  };

  return <div className="space-y-5"><div><h1 className="text-3xl font-black text-white">Central de follow-ups</h1><p className="mt-2 text-sm text-slate-500">Filtre sua agenda por situação, cliente ou período.</p></div><div className="flex flex-col gap-3"><div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between"><div className="flex flex-wrap gap-2">{(Object.keys(labels) as QueueFilter[]).map((value) => <button key={value} onClick={() => setFilter(value)} className={`rounded-xl border px-3 py-2 text-xs font-bold ${filter === value ? "border-blue-500 bg-blue-500/15 text-blue-300" : "border-slate-800 bg-slate-950 text-slate-500"}`}>{labels[value]}</button>)}</div><div className="flex flex-col gap-2 sm:flex-row"><div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-600" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar cliente, telefone ou vendedor" className="h-10 w-full rounded-xl border border-slate-800 bg-slate-950 pl-9 pr-3 text-xs outline-none sm:w-72" /></div><button onClick={() => setShowPeriod((value) => !value)} className={`h-10 rounded-xl border px-3 text-xs font-bold ${periodActive ? "border-blue-500 bg-blue-500/15 text-blue-300" : "border-slate-800 bg-slate-950 text-slate-500"}`}><CalendarDays className="mr-1 inline h-4 w-4" />Período</button></div></div>{showPeriod && <div className="ml-auto flex flex-wrap items-end gap-2 rounded-xl border border-slate-800 bg-slate-950 p-3"><Field label="De"><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="input-base" /></Field><Field label="Até"><input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="input-base" /></Field><button onClick={() => { if (from > to) return toast.error("A data inicial não pode ser maior que a final."); setPeriodActive(true); }} className="h-11 rounded-xl bg-blue-600 px-4 text-xs font-black text-white">Aplicar</button>{periodActive && <button onClick={() => setPeriodActive(false)} className="h-11 rounded-xl border border-slate-700 px-4 text-xs font-bold text-slate-400">Limpar</button>}</div>}</div><div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/60"><div className="divide-y divide-slate-900">{filtered.length ? filtered.map((item) => <FollowUpRow key={item.id} item={item} todayKey={todayKey} onOutcome={onOutcome} onReopen={onReopen} />) : <EmptyState title="Nenhum follow-up nesta seleção." subtitle="Altere os filtros ou cadastre um novo orçamento." />}</div></div></div>;
}

function ClientsView({ items }: { items: FollowUpItem[] }) {
  const groups = useMemo(() => {
    const map = new Map<string, FollowUpItem[]>();
    items.forEach((item) => { const key = `${item.phone}-${item.clientName}`; map.set(key, [...(map.get(key) || []), item]); });
    return Array.from(map.values());
  }, [items]);
  return <div className="space-y-5"><div><h1 className="text-3xl font-black text-white">Clientes</h1><p className="mt-2 text-sm text-slate-500">Sua base começa vazia e cresce conforme os orçamentos forem cadastrados.</p></div>{groups.length ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{groups.map((history) => { const item = history[0]!; const sold = history.some((row) => row.status === "won"); return <div key={`${item.clientName}-${item.phone}`} className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4"><div className="flex items-start justify-between"><div><p className="font-bold text-white">{item.clientName}</p><p className="mt-1 text-xs text-slate-500">{item.phone}</p></div><UserRound className="h-5 w-5 text-slate-600" /></div><div className="mt-4 grid grid-cols-2 gap-2 text-xs"><div className="rounded-xl bg-slate-900 p-3"><p className="text-slate-600">Orçamentos</p><p className="mt-1 font-black">{history.length}</p></div><div className="rounded-xl bg-slate-900 p-3"><p className="text-slate-600">Valor</p><p className="mt-1 font-black">{formatCurrencyBRL(history.reduce((sum, row) => sum + row.budgetAmount, 0))}</p></div></div>{item.notes && <p className="mt-3 text-[11px] text-slate-500">Obs.: {item.notes}</p>}<div className="mt-4 flex items-center justify-between"><span className="text-[11px] text-slate-600">{item.sellerName || "Sem vendedor"}</span>{sold && <StatusBadge tone="green">CONVERTIDO</StatusBadge>}</div></div>; })}</div> : <EmptyPanel title="Nenhum cliente cadastrado." subtitle="A base está limpa e pronta para começar." />}</div>;
}

function buildRanking(items: FollowUpItem[], sellers: SellerRecord[], todayKey: string) {
  return sellers.map((seller) => {
    const own = items.filter((item) => item.sellerName === seller.name);
    const completed = own.filter((item) => ["won", "lost", "completed"].includes(item.status));
    const won = own.filter((item) => item.status === "won");
    const revenue = won.reduce((sum, item) => sum + (item.convertedAmount || item.budgetAmount), 0);
    const overdue = own.filter((item) => activeStatuses.includes(item.status) && !!item.scheduledDate && item.scheduledDate < todayKey).length;
    const completionRate = own.length ? completed.length / own.length * 100 : 0;
    const conversionRate = own.length ? won.length / own.length * 100 : 0;
    const baseFollowUpPoints = own.length * 10;
    const conversionBonus = baseFollowUpPoints * (conversionRate / 100);
    const score = Math.round(baseFollowUpPoints + conversionBonus);
    return { seller, total: own.length, completed: completed.length, won: won.length, revenue, overdue, completionRate, conversionRate, score };
  }).sort((a, b) => b.score - a.score || b.conversionRate - a.conversionRate || b.total - a.total);
}

function RankingView({ items, sellers, todayKey }: { items: FollowUpItem[]; sellers: SellerRecord[]; todayKey: string }) {
  const ranking = buildRanking(items, sellers, todayKey);
  return <div className="space-y-5"><div><h1 className="text-3xl font-black text-white">Ranking dos vendedores</h1><p className="mt-2 text-sm text-slate-500">Pontuação: 10 pontos por follow-up cadastrado + bônus proporcional à conversão.</p></div>{ranking.length ? <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/60">{ranking.map((row, index) => <div key={row.seller.id} className="grid gap-4 border-b border-slate-900 p-5 last:border-0 lg:grid-cols-[50px_1.4fr_repeat(5,1fr)] lg:items-center"><div className="grid h-10 w-10 place-items-center rounded-xl bg-slate-900 font-black text-slate-400">{index + 1}</div><div><p className="font-bold text-white">{row.seller.name}</p><p className="text-[11px] text-slate-600">{row.score} pontos</p></div><RankValue label="Follow-ups" value={String(row.total)} /><RankValue label="Concluídos" value={String(row.completed)} /><RankValue label="Conversão" value={`${row.conversionRate.toFixed(1)}%`} /><RankValue label="Recuperado" value={formatCurrencyBRL(row.revenue)} /><RankValue label="Atrasados" value={String(row.overdue)} /></div>)}</div> : <EmptyPanel title="Cadastre seus vendedores." subtitle="O ranking começará a ser formado a partir dos dados reais." />}</div>;
}

function RankValue({ label, value }: { label: string; value: string }) {
  return <div><p className="text-[10px] uppercase tracking-wider text-slate-600">{label}</p><p className="mt-1 text-sm font-black text-slate-200">{value}</p></div>;
}

function ReportsView({ items, sellers, todayKey }: { items: FollowUpItem[]; sellers: SellerRecord[]; todayKey: string }) {
  const completed = items.filter((item) => ["won", "lost", "completed"].includes(item.status));
  const won = items.filter((item) => item.status === "won");
  const recovered = won.reduce((sum, item) => sum + (item.convertedAmount || item.budgetAmount), 0);
  const conversion = items.length ? won.length / items.length * 100 : 0;
  const ranking = buildRanking(items, sellers, todayKey);
  return <div className="space-y-6"><div><h1 className="text-3xl font-black text-white">Relatórios</h1><p className="mt-2 text-sm text-slate-500">Indicadores construídos apenas com os dados reais que você cadastrar.</p></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><MetricCard title="Orçamentos" value={String(items.length)} subtitle="registrados no sistema" icon={<CalendarDays className="h-5 w-5" />} /><MetricCard title="Encerrados" value={String(completed.length)} subtitle="com resultado final" icon={<Phone className="h-5 w-5" />} /><MetricCard title="Conversão" value={`${conversion.toFixed(1)}%`} subtitle={`${won.length} venda(s)`} icon={<TrendingUp className="h-5 w-5" />} /><MetricCard title="Valor recuperado" value={formatCurrencyBRL(recovered)} subtitle="atribuído ao follow-up" icon={<CircleDollarSign className="h-5 w-5" />} /></div>{ranking.length ? <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-5"><h2 className="font-bold text-white">Performance por vendedor</h2><div className="mt-5 space-y-4">{ranking.map((row) => <div key={row.seller.id}><div className="mb-2 flex items-center justify-between text-xs"><span className="font-semibold text-slate-300">{row.seller.name}</span><span className="text-slate-500">{row.completionRate.toFixed(0)}% concluído • {formatCurrencyBRL(row.revenue)}</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-900"><div className="h-full rounded-full bg-blue-500" style={{ width: `${Math.min(100, row.completionRate)}%` }} /></div></div>)}</div></div> : null}</div>;
}

function SettingsView({ items, setItems, sellers, setSellers, onPreviewSeller }: { items: FollowUpItem[]; setItems: React.Dispatch<React.SetStateAction<FollowUpItem[]>>; sellers: SellerRecord[]; setSellers: React.Dispatch<React.SetStateAction<SellerRecord[]>>; onPreviewSeller: (sellerId?: string) => void }) {
  const [name, setName] = useState("");
  const addSeller = () => {
    const clean = name.trim().replace(/\s+/g, " ");
    if (clean.length < 2) return toast.error("Informe o nome do vendedor.");
    if (sellers.some((seller) => seller.name.toLowerCase() === clean.toLowerCase())) return toast.error("Esse vendedor já está cadastrado.");
    const seller: SellerRecord = { id: `seller-${Date.now()}`, name: clean, createdAt: new Date().toISOString() };
    setSellers((current) => [...current, seller]);
    setName("");
    toast.success(`${clean} cadastrado.`);
  };
  const removeSeller = (seller: SellerRecord) => {
    if (items.some((item) => item.sellerName === seller.name)) return toast.error("Esse vendedor possui follow-ups. Limpe ou conclua a base antes de removê-lo.");
    if (!window.confirm(`Remover ${seller.name} do cadastro de vendedores?`)) return;
    setSellers((current) => current.filter((row) => row.id !== seller.id));
  };
  const clearData = () => {
    if (!window.confirm("Isso apagará todos os clientes, follow-ups, vendas e históricos cadastrados neste navegador. Continuar?")) return;
    setItems([]);
    window.localStorage.removeItem(FOLLOWUP_STORAGE_KEY);
    toast.success("Base de clientes e follow-ups zerada.");
  };

  return <div className="space-y-6"><div><h1 className="text-3xl font-black text-white">Configurações</h1><p className="mt-2 text-sm text-slate-500">Cadastre sua equipe e controle a base operacional.</p></div><div className="grid gap-5 xl:grid-cols-[1.2fr_.8fr]"><section className="rounded-2xl border border-slate-800 bg-slate-950/60 p-5"><div className="flex items-center justify-between"><div><h2 className="font-bold text-white">Cadastro de vendedores</h2><p className="mt-1 text-xs text-slate-500">Somente os nomes cadastrados aqui aparecem no sistema.</p></div><UserPlus className="h-5 w-5 text-blue-400" /></div><div className="mt-5 flex gap-2"><input value={name} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") addSeller(); }} placeholder="Nome do vendedor" className="h-11 min-w-0 flex-1 rounded-xl border border-slate-800 bg-[#080b10] px-3 text-sm text-white outline-none focus:border-blue-500" /><button onClick={addSeller} className="rounded-xl bg-blue-600 px-4 text-xs font-black text-white">Cadastrar</button></div><div className="mt-5 space-y-2">{sellers.length ? sellers.map((seller) => <div key={seller.id} className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/50 p-3"><div className="grid h-9 w-9 place-items-center rounded-lg bg-blue-500/10 text-xs font-black text-blue-300">{seller.name.slice(0, 2).toUpperCase()}</div><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-white">{seller.name}</p><p className="text-[10px] text-slate-600">{items.filter((item) => item.sellerName === seller.name).length} follow-up(s)</p></div><button onClick={() => onPreviewSeller(seller.id)} className="rounded-lg border border-blue-500/20 bg-blue-500/10 px-3 py-2 text-[10px] font-bold text-blue-300"><Eye className="mr-1 inline h-3 w-3" />Visualizar</button><button onClick={() => removeSeller(seller)} className="grid h-9 w-9 place-items-center rounded-lg border border-red-500/20 bg-red-500/10 text-red-300"><Trash2 className="h-4 w-4" /></button></div>) : <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center text-sm text-slate-600">Nenhum vendedor cadastrado.</div>}</div></section><section className="space-y-4"><div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-5"><h2 className="font-bold text-white">Base atual</h2><div className="mt-4 grid grid-cols-2 gap-3"><div className="rounded-xl bg-slate-900 p-3"><p className="text-[10px] text-slate-600">Vendedores</p><p className="mt-1 text-xl font-black">{sellers.length}</p></div><div className="rounded-xl bg-slate-900 p-3"><p className="text-[10px] text-slate-600">Follow-ups</p><p className="mt-1 text-xl font-black">{items.length}</p></div></div></div><div className="rounded-2xl border border-red-500/20 bg-red-500/[.04] p-5"><h2 className="font-bold text-red-200">Limpar clientes e follow-ups</h2><p className="mt-2 text-xs leading-relaxed text-slate-500">Apaga clientes, orçamentos, vendas, perdidos e histórico de follow-up. Os vendedores cadastrados permanecem.</p><button onClick={clearData} className="mt-5 inline-flex items-center gap-2 rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-2.5 text-xs font-black text-red-300"><Trash2 className="h-4 w-4" />Zerar base de clientes</button></div></section></div></div>;
}

function SellerApp({ seller, sellers, items, setItems, onSellerChange, onBack }: { seller: SellerRecord; sellers: SellerRecord[]; items: FollowUpItem[]; setItems: React.Dispatch<React.SetStateAction<FollowUpItem[]>>; onSellerChange: (id: string) => void; onBack: () => void }) {
  const [tab, setTab] = useState<SellerTab>("Meu painel");
  const todayKey = toDateKey(new Date());
  const own = items.filter((item) => item.sellerName === seller.name);
  const active = own.filter((item) => activeStatuses.includes(item.status));
  const today = active.filter((item) => item.scheduledDate === todayKey);
  const overdue = active.filter((item) => !!item.scheduledDate && item.scheduledDate < todayKey);
  const hot = active.filter((item) => item.priority === "high");
  const won = own.filter((item) => item.status === "won");
  const recovered = won.reduce((sum, item) => sum + (item.convertedAmount || item.budgetAmount), 0);
  const opportunity = active.reduce((sum, item) => sum + item.budgetAmount, 0);
  const completed = own.filter((item) => ["won", "lost", "completed"].includes(item.status));
  const conversion = own.length ? won.length / own.length * 100 : 0;
  const updateItem = (id: string, patch: Partial<FollowUpItem>) => setItems((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item));
  const applyOutcome = (item: FollowUpItem, outcome: Outcome, returnDate?: string) => applyFollowUpOutcome(item, outcome, updateItem, returnDate);
  const nav: Array<{ label: SellerTab; icon: ReactNode }> = [
    { label: "Meu painel", icon: <LayoutDashboard className="h-4 w-4" /> },
    { label: "Novo follow-up", icon: <Sparkles className="h-4 w-4" /> },
    { label: "Meus follow-ups", icon: <Clock3 className="h-4 w-4" /> },
    { label: "Meus clientes", icon: <Users className="h-4 w-4" /> },
    { label: "Meu desempenho", icon: <TrendingUp className="h-4 w-4" /> },
  ];
  return <div className="min-h-screen bg-[#05070a] text-slate-100"><header className="sticky top-0 z-40 border-b border-slate-800 bg-[#05070a]/95 backdrop-blur-xl"><div className="mx-auto flex min-h-16 max-w-[1450px] items-center gap-5 px-4 lg:px-7"><button onClick={() => setTab("Meu painel")} className="flex items-center gap-2.5"><span className="grid h-9 w-9 place-items-center rounded-xl border border-blue-500/30 bg-blue-500/10 text-blue-400"><Target className="h-5 w-5" /></span><div className="text-left"><div className="font-black text-white">FollowUp <span className="text-blue-400">PRO</span></div><div className="text-[9px] uppercase tracking-[.18em] text-slate-600">Área do vendedor</div></div></button><nav className="hidden flex-1 items-center gap-1 lg:flex">{nav.map((item) => <button key={item.label} onClick={() => setTab(item.label)} className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold ${tab === item.label ? "bg-blue-500/10 text-blue-300" : "text-slate-500"}`}>{item.icon}{item.label}</button>)}</nav><div className="ml-auto flex items-center gap-2"><select value={seller.id} onChange={(event) => onSellerChange(event.target.value)} className="h-9 rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs font-bold text-white">{sellers.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select><button onClick={onBack} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs font-bold text-slate-300"><ArrowLeft className="h-3.5 w-3.5" />Modo líder</button></div></div><div className="flex gap-1 overflow-x-auto border-t border-slate-900 px-3 py-2 lg:hidden">{nav.map((item) => <button key={item.label} onClick={() => setTab(item.label)} className={`shrink-0 rounded-lg px-3 py-1.5 text-[11px] ${tab === item.label ? "bg-blue-500/15 text-blue-300" : "text-slate-500"}`}>{item.label}</button>)}</div></header><div className="border-b border-blue-500/10 bg-blue-500/[.04]"><div className="mx-auto max-w-[1450px] px-4 py-2 text-[11px] text-blue-300 lg:px-7"><Eye className="mr-1 inline h-3.5 w-3.5" /><strong>PRÉVIA DO VENDEDOR:</strong> {seller.name}</div></div><main className="mx-auto max-w-[1450px] px-4 py-6 lg:px-7 lg:py-8">{tab === "Meu painel" && <SellerDashboard seller={seller} today={today} overdue={overdue} hot={hot} active={active} recovered={recovered} opportunity={opportunity} todayKey={todayKey} onNew={() => setTab("Novo follow-up")} onAll={() => setTab("Meus follow-ups")} onOutcome={applyOutcome} />}{tab === "Novo follow-up" && <FollowUpForm sellers={sellers} fixedSeller={seller} onSave={(item) => { setItems((current) => [item, ...current]); setTab("Meus follow-ups"); }} />}{tab === "Meus follow-ups" && <SellerFollowUps items={own} todayKey={todayKey} onOutcome={applyOutcome} />}{tab === "Meus clientes" && <ClientsView items={own} />}{tab === "Meu desempenho" && <SellerPerformance items={own} recovered={recovered} conversion={conversion} overdue={overdue.length} />}</main></div>;
}

function SellerDashboard({ seller, today, overdue, hot, active, recovered, opportunity, todayKey, onNew, onAll, onOutcome }: { seller: SellerRecord; today: FollowUpItem[]; overdue: FollowUpItem[]; hot: FollowUpItem[]; active: FollowUpItem[]; recovered: number; opportunity: number; todayKey: string; onNew: () => void; onAll: () => void; onOutcome: (item: FollowUpItem, outcome: Outcome, returnDate?: string) => void }) {
  const queue = [...overdue, ...today.filter((item) => !overdue.some((row) => row.id === item.id))].slice(0, 8);
  return <div className="space-y-6"><section className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between"><div><p className="text-xs font-semibold uppercase tracking-[.18em] text-blue-400">Bom trabalho, {seller.name}</p><h1 className="mt-2 text-3xl font-black text-white">Sua fila de hoje.</h1><p className="mt-2 text-sm text-slate-500">Aqui aparecem somente seus clientes e suas ações.</p></div><button onClick={onNew} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-black text-white"><ImagePlus className="h-4 w-4" />Novo follow-up</button></section><section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"><MetricCard title="Para fazer hoje" value={String(today.length + overdue.length)} subtitle="fila do dia" icon={<Clock3 className="h-5 w-5" />} /><MetricCard title="Atrasados" value={String(overdue.length)} subtitle="ação imediata" icon={<Clock3 className="h-5 w-5" />} danger /><MetricCard title="Quentes" value={String(hot.length)} subtitle="prioridade máxima" icon={<Flame className="h-5 w-5" />} /><MetricCard title="Oportunidades" value={formatCurrencyBRL(opportunity)} subtitle={`${active.length} ativos`} icon={<CircleDollarSign className="h-5 w-5" />} /><MetricCard title="Vendas recuperadas" value={formatCurrencyBRL(recovered)} subtitle="resultado do follow-up" icon={<CheckCircle2 className="h-5 w-5" />} /></section><section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/60"><div className="flex items-center justify-between border-b border-slate-800 px-5 py-4"><div><h2 className="font-bold text-white">Prioridade de agora</h2><p className="text-[11px] text-slate-500">Atrasados primeiro, depois hoje.</p></div><button onClick={onAll} className="text-xs font-bold text-blue-400">Ver minha agenda</button></div><div className="divide-y divide-slate-900">{queue.length ? queue.map((item) => <FollowUpRow key={item.id} item={item} todayKey={todayKey} onOutcome={onOutcome} />) : <EmptyState title="Sua fila está limpa." subtitle="Nenhum follow-up pendente para hoje." />}</div></section></div>;
}

function SellerFollowUps({ items, todayKey, onOutcome }: { items: FollowUpItem[]; todayKey: string; onOutcome: (item: FollowUpItem, outcome: Outcome, returnDate?: string) => void }) {
  const [filter, setFilter] = useState<SellerQueueFilter>("hoje");
  const [search, setSearch] = useState("");
  const tomorrow = tomorrowKey();
  const filtered = items.filter((item) => {
    if (!`${item.clientName} ${item.phone} ${item.notes || ""}`.toLowerCase().includes(search.toLowerCase())) return false;
    if (filter === "hoje") return item.scheduledDate === todayKey && activeStatuses.includes(item.status);
    if (filter === "amanha") return item.scheduledDate === tomorrow && activeStatuses.includes(item.status);
    if (filter === "atrasados") return !!item.scheduledDate && item.scheduledDate < todayKey && activeStatuses.includes(item.status);
    if (filter === "ativos") return activeStatuses.includes(item.status);
    return true;
  }).sort((a, b) => {
    const rank = (row: FollowUpItem) => activeStatuses.includes(row.status) ? 0 : row.status === "won" ? 1 : row.status === "lost" ? 3 : 2;
    return rank(a) - rank(b) || (a.scheduledDate || "9999").localeCompare(b.scheduledDate || "9999");
  });
  const labels: Record<SellerQueueFilter, string> = { hoje: "Hoje", amanha: "Amanhã", atrasados: "Atrasados", ativos: "Ativos", todos: "Todos" };
  return <div className="space-y-5"><div><h1 className="text-3xl font-black text-white">Meus follow-ups</h1><p className="mt-2 text-sm text-slate-500">Somente sua carteira e sua agenda.</p></div><div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"><div className="flex flex-wrap gap-2">{(Object.keys(labels) as SellerQueueFilter[]).map((value) => <button key={value} onClick={() => setFilter(value)} className={`rounded-xl border px-3 py-2 text-xs font-bold ${filter === value ? value === "atrasados" ? "border-red-500 bg-red-500/15 text-red-300" : "border-blue-500 bg-blue-500/15 text-blue-300" : "border-slate-800 bg-slate-950 text-slate-500"}`}>{labels[value]}</button>)}</div><div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-600" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar meu cliente" className="h-10 rounded-xl border border-slate-800 bg-slate-950 pl-9 pr-3 text-xs outline-none lg:w-72" /></div></div><div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/60"><div className="divide-y divide-slate-900">{filtered.length ? filtered.map((item) => <FollowUpRow key={item.id} item={item} todayKey={todayKey} onOutcome={onOutcome} />) : <EmptyState title="Nenhum follow-up nesta seleção." subtitle="Sua agenda está limpa para esse filtro." />}</div></div></div>;
}

function SellerPerformance({ items, recovered, conversion, overdue }: { items: FollowUpItem[]; recovered: number; conversion: number; overdue: number }) {
  const completed = items.filter((item) => ["won", "lost", "completed"].includes(item.status));
  const won = items.filter((item) => item.status === "won");
  const attempts = items.reduce((sum, item) => sum + (item.attempts || 0), 0);
  return <div className="space-y-6"><div><h1 className="text-3xl font-black text-white">Meu desempenho</h1><p className="mt-2 text-sm text-slate-500">Indicadores apenas da sua execução.</p></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5"><MetricCard title="Cadastrados" value={String(items.length)} subtitle={`${attempts} tentativas`} icon={<CalendarDays className="h-5 w-5" />} /><MetricCard title="Concluídos" value={String(completed.length)} subtitle="com resultado final" icon={<CheckCircle2 className="h-5 w-5" />} /><MetricCard title="Atrasados" value={String(overdue)} subtitle="pendências" icon={<Clock3 className="h-5 w-5" />} danger /><MetricCard title="Minha conversão" value={`${conversion.toFixed(1)}%`} subtitle={`${won.length} venda(s)`} icon={<TrendingUp className="h-5 w-5" />} /><MetricCard title="Valor recuperado" value={formatCurrencyBRL(recovered)} subtitle="dos follow-ups" icon={<CircleDollarSign className="h-5 w-5" />} /></div></div>;
}

function EmptyState({ title, subtitle }: { title: string; subtitle: string }) {
  return <div className="p-12 text-center"><CheckCircle2 className="mx-auto h-8 w-8 text-slate-700" /><p className="mt-3 text-sm font-bold text-slate-400">{title}</p><p className="mt-1 text-xs text-slate-600">{subtitle}</p></div>;
}

function EmptyPanel({ title, subtitle }: { title: string; subtitle: string }) {
  return <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-950/40 p-12 text-center"><Users className="mx-auto h-8 w-8 text-slate-700" /><p className="mt-3 font-bold text-slate-400">{title}</p><p className="mt-1 text-xs text-slate-600">{subtitle}</p></div>;
}
