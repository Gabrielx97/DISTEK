import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  CheckCircle2,
  Clock3,
  KeyRound,
  LockKeyhole,
  LogIn,
  LogOut,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { FollowUpSystemApp } from "@/components/followup/FollowUpSystemApp";
import { LocalSellerPortal } from "@/components/followup/LocalSellerPortal";

const AUTH_KEY = "casa-do-aco-local-auth-v1";
const SESSION_KEY = "casa-do-aco-local-session-v1";
const SELLER_KEY = "casa-do-aco-sellers-v1";

type Role = "leader" | "seller";
type AccessStatus = "pending" | "approved" | "rejected";
type ScreenMode = "login" | "request";

interface LocalAccount {
  id: string;
  name: string;
  email: string;
  salt: string;
  passwordHash: string;
  role: Role;
  status: AccessStatus;
  createdAt: string;
  sellerId?: string;
}

interface SellerRecord {
  id: string;
  name: string;
  createdAt: string;
}

function loadAccounts(): LocalAccount[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(AUTH_KEY);
    return raw ? (JSON.parse(raw) as LocalAccount[]) : [];
  } catch {
    return [];
  }
}

function loadSessionId(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(SESSION_KEY) || "";
}

function saveAccounts(accounts: LocalAccount[]) {
  window.localStorage.setItem(AUTH_KEY, JSON.stringify(accounts));
}

function randomSalt() {
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
}

async function hashPassword(password: string, salt: string) {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const hash = await window.crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash), (value) => value.toString(16).padStart(2, "0")).join("");
}

function syncApprovedSeller(account: LocalAccount): LocalAccount {
  let sellers: SellerRecord[] = [];
  try {
    const raw = window.localStorage.getItem(SELLER_KEY);
    sellers = raw ? (JSON.parse(raw) as SellerRecord[]) : [];
  } catch {
    sellers = [];
  }

  const existing = sellers.find((seller) => seller.name.trim().toLowerCase() === account.name.trim().toLowerCase());
  if (existing) return { ...account, sellerId: existing.id };

  const seller: SellerRecord = {
    id: `seller-${account.id}`,
    name: account.name.trim(),
    createdAt: new Date().toISOString(),
  };
  window.localStorage.setItem(SELLER_KEY, JSON.stringify([...sellers, seller]));
  return { ...account, sellerId: seller.id };
}

export function LocalAuthApp() {
  const [accounts, setAccounts] = useState<LocalAccount[]>(loadAccounts);
  const [sessionId, setSessionId] = useState(loadSessionId);
  const [managerOpen, setManagerOpen] = useState(false);
  const session = accounts.find((account) => account.id === sessionId && account.status === "approved");
  const hasLeader = accounts.some((account) => account.role === "leader");

  const commitAccounts = (next: LocalAccount[]) => {
    setAccounts(next);
    saveAccounts(next);
  };

  const login = (account: LocalAccount) => {
    window.localStorage.setItem(SESSION_KEY, account.id);
    setSessionId(account.id);
  };

  const logout = () => {
    window.localStorage.removeItem(SESSION_KEY);
    setSessionId("");
    setManagerOpen(false);
  };

  if (!hasLeader) {
    return <LeaderSetup onCreated={(leader) => { commitAccounts([leader]); login(leader); }} />;
  }

  if (!session) {
    if (sessionId) window.localStorage.removeItem(SESSION_KEY);
    return <LoginScreen accounts={accounts} onAccountsChange={commitAccounts} onLogin={login} />;
  }

  if (session.role === "seller") {
    return <LocalSellerPortal seller={{ id: session.sellerId || session.id, name: session.name, email: session.email }} onLogout={logout} />;
  }

  const pending = accounts.filter((account) => account.role === "seller" && account.status === "pending");
  const sellerAccounts = accounts.filter((account) => account.role === "seller");

  const approve = (accountId: string) => {
    const next = accounts.map((account) => {
      if (account.id !== accountId) return account;
      return syncApprovedSeller({ ...account, status: "approved" });
    });
    commitAccounts(next);
    toast.success("Acesso aprovado", { description: "O vendedor já pode entrar com e-mail e senha." });
  };

  const reject = (accountId: string) => {
    const next = accounts.map((account) => account.id === accountId ? { ...account, status: "rejected" as const } : account);
    commitAccounts(next);
    toast.info("Acesso recusado.");
  };

  const revoke = (accountId: string) => {
    const next = accounts.map((account) => account.id === accountId ? { ...account, status: "rejected" as const } : account);
    commitAccounts(next);
    toast.info("Acesso do vendedor bloqueado.");
  };

  const remountKey = accounts.map((account) => `${account.id}:${account.status}:${account.sellerId || ""}`).join("|");

  return <div className="min-h-screen bg-[#05070a]">
    <div className="border-b border-blue-500/10 bg-[#070a10] text-slate-200"><div className="mx-auto flex min-h-12 max-w-[1500px] items-center gap-3 px-4 lg:px-7"><ShieldCheck className="h-4 w-4 text-blue-400" /><div className="min-w-0 flex-1"><p className="truncate text-xs font-bold text-white">Sessão do líder • {session.name}</p><p className="truncate text-[10px] text-slate-600">{session.email} • login local de teste</p></div><button onClick={() => setManagerOpen(true)} className="relative inline-flex h-9 items-center gap-2 rounded-xl border border-blue-500/25 bg-blue-500/10 px-3 text-xs font-black text-blue-300"><Users className="h-4 w-4" />Acessos{pending.length > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-red-500 px-1 text-[9px] text-white">{pending.length}</span>}</button><button onClick={logout} className="inline-flex h-9 items-center gap-2 rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs font-bold text-slate-400"><LogOut className="h-4 w-4" />Sair</button></div></div>
    <FollowUpSystemApp key={remountKey} />
    {managerOpen && <AccessManager accounts={sellerAccounts} onClose={() => setManagerOpen(false)} onApprove={approve} onReject={reject} onRevoke={revoke} />}
  </div>;
}

function LeaderSetup({ onCreated }: { onCreated: (leader: LocalAccount) => void }) {
  const [name, setName] = useState("Líder");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (name.trim().length < 2) return toast.error("Informe o nome do líder.");
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) return toast.error("Informe um e-mail válido.");
    if (password.length < 6) return toast.error("A senha precisa ter pelo menos 6 caracteres.");
    setLoading(true);
    try {
      const salt = randomSalt();
      const passwordHash = await hashPassword(password, salt);
      onCreated({ id: `leader-${Date.now()}`, name: name.trim(), email: cleanEmail, salt, passwordHash, role: "leader", status: "approved", createdAt: new Date().toISOString() });
      toast.success("Acesso do líder criado.");
    } finally { setLoading(false); }
  };

  return <AuthLayout icon={<ShieldCheck className="h-7 w-7" />} title="Criar acesso do líder" subtitle="Primeira configuração deste navegador."><form onSubmit={submit} className="space-y-4"><AuthInput label="Nome" value={name} onChange={setName} placeholder="Nome do líder" /><AuthInput label="E-mail" value={email} onChange={setEmail} placeholder="lider@empresa.com" type="email" /><AuthInput label="Senha" value={password} onChange={setPassword} placeholder="Mínimo 6 caracteres" type="password" /><LocalWarning /><button disabled={loading} className="h-12 w-full rounded-xl bg-blue-600 text-sm font-black text-white disabled:opacity-50">{loading ? "Criando…" : "Criar acesso do líder"}</button></form></AuthLayout>;
}

function LoginScreen({ accounts, onAccountsChange, onLogin }: { accounts: LocalAccount[]; onAccountsChange: (accounts: LocalAccount[]) => void; onLogin: (account: LocalAccount) => void }) {
  const [mode, setMode] = useState<ScreenMode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const reset = () => { setName(""); setEmail(""); setPassword(""); };

  const submitLogin = async (event: FormEvent) => {
    event.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    const account = accounts.find((row) => row.email === cleanEmail);
    if (!account) return toast.error("E-mail ou senha inválidos.");
    setLoading(true);
    try {
      const hash = await hashPassword(password, account.salt);
      if (hash !== account.passwordHash) return toast.error("E-mail ou senha inválidos.");
      if (account.status === "pending") return toast.info("Seu acesso ainda está aguardando aprovação do líder.");
      if (account.status === "rejected") return toast.error("Seu acesso está bloqueado ou foi recusado.");
      onLogin(account);
    } finally { setLoading(false); }
  };

  const submitRequest = async (event: FormEvent) => {
    event.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (name.trim().length < 2) return toast.error("Informe seu nome.");
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) return toast.error("Informe um e-mail válido.");
    if (password.length < 6) return toast.error("A senha precisa ter pelo menos 6 caracteres.");
    if (accounts.some((row) => row.email === cleanEmail)) return toast.error("Já existe um acesso com esse e-mail.");
    setLoading(true);
    try {
      const salt = randomSalt();
      const passwordHash = await hashPassword(password, salt);
      const account: LocalAccount = { id: `seller-auth-${Date.now()}`, name: name.trim(), email: cleanEmail, salt, passwordHash, role: "seller", status: "pending", createdAt: new Date().toISOString() };
      onAccountsChange([...accounts, account]);
      reset(); setMode("login");
      toast.success("Solicitação enviada", { description: "Agora o líder precisa aprovar seu acesso." });
    } finally { setLoading(false); }
  };

  return <AuthLayout icon={<LockKeyhole className="h-7 w-7" />} title={mode === "login" ? "Entrar no FollowUp PRO" : "Solicitar acesso"} subtitle={mode === "login" ? "Use seu e-mail e senha." : "O líder precisa aprovar antes do primeiro login."}><div className="mb-5 grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-950 p-1"><button type="button" onClick={() => { setMode("login"); reset(); }} className={`rounded-lg px-3 py-2 text-xs font-bold ${mode === "login" ? "bg-blue-600 text-white" : "text-slate-500"}`}>Entrar</button><button type="button" onClick={() => { setMode("request"); reset(); }} className={`rounded-lg px-3 py-2 text-xs font-bold ${mode === "request" ? "bg-blue-600 text-white" : "text-slate-500"}`}>Solicitar acesso</button></div>{mode === "login" ? <form onSubmit={submitLogin} className="space-y-4"><AuthInput label="E-mail" value={email} onChange={setEmail} type="email" placeholder="seu@email.com" /><AuthInput label="Senha" value={password} onChange={setPassword} type="password" placeholder="Sua senha" /><button disabled={loading} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-black text-white disabled:opacity-50"><LogIn className="h-4 w-4" />{loading ? "Entrando…" : "Entrar"}</button></form> : <form onSubmit={submitRequest} className="space-y-4"><AuthInput label="Nome" value={name} onChange={setName} placeholder="Seu nome" /><AuthInput label="E-mail" value={email} onChange={setEmail} type="email" placeholder="seu@email.com" /><AuthInput label="Crie uma senha" value={password} onChange={setPassword} type="password" placeholder="Mínimo 6 caracteres" /><button disabled={loading} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-black text-white disabled:opacity-50"><UserPlus className="h-4 w-4" />{loading ? "Enviando…" : "Enviar para aprovação"}</button></form>}<div className="mt-5"><LocalWarning /></div></AuthLayout>;
}

function AccessManager({ accounts, onClose, onApprove, onReject, onRevoke }: { accounts: LocalAccount[]; onClose: () => void; onApprove: (id: string) => void; onReject: (id: string) => void; onRevoke: (id: string) => void }) {
  const pending = accounts.filter((account) => account.status === "pending");
  const others = accounts.filter((account) => account.status !== "pending");
  return <div className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-black/75 p-4 pt-12 backdrop-blur-sm"><div className="w-full max-w-3xl rounded-2xl border border-slate-800 bg-[#080b10] shadow-2xl"><div className="flex items-center justify-between border-b border-slate-800 p-5"><div><h2 className="text-xl font-black text-white">Solicitações de acesso</h2><p className="mt-1 text-xs text-slate-500">Aprovação local dos vendedores.</p></div><button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-xl border border-slate-800 text-slate-500"><XCircle className="h-4 w-4" /></button></div><div className="p-5"><h3 className="text-xs font-black uppercase tracking-[.15em] text-blue-400">Pendentes ({pending.length})</h3><div className="mt-3 space-y-2">{pending.length ? pending.map((account) => <AccessRow key={account.id} account={account} actions={<><button onClick={() => onApprove(account.id)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-[11px] font-black text-white"><UserCheck className="h-3.5 w-3.5" />Aprovar</button><button onClick={() => onReject(account.id)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-500/25 bg-red-500/10 px-3 text-[11px] font-black text-red-300"><XCircle className="h-3.5 w-3.5" />Recusar</button></>} />) : <div className="rounded-xl border border-dashed border-slate-800 p-7 text-center text-sm text-slate-600">Nenhuma solicitação pendente.</div>}</div><h3 className="mt-7 text-xs font-black uppercase tracking-[.15em] text-slate-500">Acessos já analisados</h3><div className="mt-3 space-y-2">{others.length ? others.map((account) => <AccessRow key={account.id} account={account} actions={account.status === "approved" ? <button onClick={() => onRevoke(account.id)} className="h-9 rounded-lg border border-red-500/20 bg-red-500/10 px-3 text-[11px] font-bold text-red-300">Bloquear</button> : <button onClick={() => onApprove(account.id)} className="h-9 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 text-[11px] font-bold text-emerald-300">Aprovar</button>} />) : <p className="text-xs text-slate-600">Nenhum acesso analisado ainda.</p>}</div></div></div></div>;
}

function AccessRow({ account, actions }: { account: LocalAccount; actions: ReactNode }) {
  const statusClass = account.status === "approved" ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-300" : account.status === "pending" ? "border-amber-500/20 bg-amber-500/10 text-amber-300" : "border-red-500/20 bg-red-500/10 text-red-300";
  const statusLabel = account.status === "approved" ? "APROVADO" : account.status === "pending" ? "PENDENTE" : "BLOQUEADO";
  const icon = account.status === "approved" ? <CheckCircle2 className="h-4 w-4" /> : account.status === "pending" ? <Clock3 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />;
  return <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4 sm:flex-row sm:items-center"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-500/10 font-black text-blue-300">{account.name.slice(0, 2).toUpperCase()}</div><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-white">{account.name}</p><p className="truncate text-[11px] text-slate-500">{account.email}</p></div><span className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[9px] font-black ${statusClass}`}>{icon}{statusLabel}</span><div className="flex gap-2">{actions}</div></div>;
}

function AuthLayout({ icon, title, subtitle, children }: { icon: ReactNode; title: string; subtitle: string; children: ReactNode }) {
  return <div className="grid min-h-screen place-items-center bg-[#05070a] p-4 text-slate-100"><div className="w-full max-w-md"><div className="mb-5 flex items-center justify-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-2xl border border-blue-500/30 bg-blue-500/10 text-blue-400">{icon}</span><div><div className="text-xl font-black text-white">FollowUp <span className="text-blue-400">PRO</span></div><div className="text-[10px] uppercase tracking-[.18em] text-slate-600">Casa do Aço</div></div></div><div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-6 shadow-2xl"><h1 className="text-2xl font-black text-white">{title}</h1><p className="mt-2 text-sm text-slate-500">{subtitle}</p><div className="mt-6">{children}</div></div></div></div>;
}

function AuthInput({ label, value, onChange, type = "text", placeholder }: { label: string; value: string; onChange: (value: string) => void; type?: string; placeholder: string }) {
  return <label className="block"><span className="text-[11px] font-semibold text-slate-500">{label}</span><div className="relative mt-1.5"><KeyRound className="absolute left-3 top-3.5 h-4 w-4 text-slate-700" /><input required type={type} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="h-11 w-full rounded-xl border border-slate-800 bg-[#080b10] pl-9 pr-3 text-sm text-white outline-none placeholder:text-slate-700 focus:border-blue-500" /></div></label>;
}

function LocalWarning() {
  return <div className="rounded-xl border border-amber-500/20 bg-amber-500/[.06] p-3 text-[10px] leading-relaxed text-amber-200/70"><strong className="text-amber-200">Modo local de teste.</strong> Contas e aprovações existem somente neste navegador/dispositivo. Não reutilize uma senha importante de outro serviço.</div>;
}
