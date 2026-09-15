import { useState, type FormEvent, type ReactNode } from "react";
import {
  CheckCircle2,
  Clock3,
  Copy,
  KeyRound,
  Link2,
  LockKeyhole,
  LogIn,
  LogOut,
  ShieldCheck,
  Trash2,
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
const INVITE_VERSION = 1;

type Role = "leader" | "seller";
type AccessStatus = "pending" | "approved" | "rejected";
type PublicMode = "login" | "invite";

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
  approvedAt?: string;
  lastLoginAt?: string;
  loginCount?: number;
}

interface SellerRecord {
  id: string;
  name: string;
  createdAt: string;
}

interface InvitePayload {
  version: number;
  kind: "seller-invite";
  account: LocalAccount;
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

function saveAccounts(accounts: LocalAccount[]) {
  window.localStorage.setItem(AUTH_KEY, JSON.stringify(accounts));
}

function loadSellers(): SellerRecord[] {
  try {
    const raw = window.localStorage.getItem(SELLER_KEY);
    return raw ? (JSON.parse(raw) as SellerRecord[]) : [];
  } catch {
    return [];
  }
}

function saveSellers(sellers: SellerRecord[]) {
  window.localStorage.setItem(SELLER_KEY, JSON.stringify(sellers));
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

function ensureSeller(account: LocalAccount): LocalAccount {
  const sellers = loadSellers();
  const existing = sellers.find((seller) => seller.id === account.sellerId)
    ?? sellers.find((seller) => seller.name.trim().toLowerCase() === account.name.trim().toLowerCase());
  if (existing) return { ...account, sellerId: existing.id };

  const seller: SellerRecord = {
    id: account.sellerId || `seller-${account.id}`,
    name: account.name.trim(),
    createdAt: account.createdAt,
  };
  saveSellers([...sellers, seller]);
  return { ...account, sellerId: seller.id };
}

function encodeInvite(account: LocalAccount) {
  const payload: InvitePayload = {
    version: INVITE_VERSION,
    kind: "seller-invite",
    account: {
      ...account,
      role: "seller",
      status: "approved",
    },
  };
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return `FUP1.${window.btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")}`;
}

function decodeInvite(code: string): LocalAccount | null {
  try {
    const clean = code.trim();
    if (!clean.startsWith("FUP1.")) return null;
    const raw = clean.slice(5).replace(/-/g, "+").replace(/_/g, "/");
    const padded = raw + "=".repeat((4 - (raw.length % 4)) % 4);
    const binary = window.atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const payload = JSON.parse(new TextDecoder().decode(bytes)) as Partial<InvitePayload>;
    const account = payload.account;
    if (
      payload.version !== INVITE_VERSION
      || payload.kind !== "seller-invite"
      || !account
      || account.role !== "seller"
      || account.status !== "approved"
      || !account.id
      || !account.name
      || !account.email
      || !account.salt
      || !account.passwordHash
      || !account.createdAt
    ) return null;
    return account;
  } catch {
    return null;
  }
}

async function copyText(value: string, message = "Código copiado.") {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(message);
  } catch {
    window.prompt("Copie este código:", value);
  }
}

function formatDateTime(value?: string) {
  if (!value) return "Nunca entrou";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function AuthPortalApp() {
  const [accounts, setAccounts] = useState<LocalAccount[]>(loadAccounts);
  const [sessionId, setSessionId] = useState(() => typeof window === "undefined" ? "" : window.localStorage.getItem(SESSION_KEY) || "");
  const [managerOpen, setManagerOpen] = useState(false);
  const leaderSetupRequested = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("setup") === "leader";
  const hasLeader = accounts.some((account) => account.role === "leader");
  const session = accounts.find((account) => account.id === sessionId && account.status === "approved");

  const commitAccounts = (next: LocalAccount[]) => {
    setAccounts(next);
    saveAccounts(next);
  };

  const login = (account: LocalAccount) => {
    const now = new Date().toISOString();
    const next = accounts.map((row) => row.id === account.id ? {
      ...row,
      lastLoginAt: now,
      loginCount: (row.loginCount || 0) + 1,
    } : row);
    commitAccounts(next);
    window.localStorage.setItem(SESSION_KEY, account.id);
    setSessionId(account.id);
  };

  const logout = () => {
    window.localStorage.removeItem(SESSION_KEY);
    setSessionId("");
    setManagerOpen(false);
  };

  if (!hasLeader && leaderSetupRequested) {
    return <LeaderSetup onCreated={(leader) => { commitAccounts([leader]); login(leader); }} />;
  }

  if (!hasLeader) {
    return <SellerPublicAccess accounts={accounts} onAccountsChange={commitAccounts} onLogin={login} />;
  }

  if (!session) {
    if (sessionId) window.localStorage.removeItem(SESSION_KEY);
    return <KnownDeviceLogin accounts={accounts} onLogin={login} />;
  }

  if (session.role === "seller") {
    return <LocalSellerPortal seller={{ id: session.sellerId || session.id, name: session.name, email: session.email }} onLogout={logout} />;
  }

  const pendingCount = accounts.filter((account) => account.role === "seller" && account.status === "pending").length;

  return <div className="min-h-screen bg-[#05070a]">
    <div className="border-b border-blue-500/10 bg-[#070a10] text-slate-200">
      <div className="mx-auto flex min-h-12 max-w-[1500px] items-center gap-3 px-4 lg:px-7">
        <ShieldCheck className="h-4 w-4 text-blue-400" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-bold text-white">Sessão do líder • {session.name}</p>
          <p className="truncate text-[10px] text-slate-600">{session.email} • login local de teste</p>
        </div>
        <button onClick={() => setManagerOpen(true)} className="relative inline-flex h-9 items-center gap-2 rounded-xl border border-blue-500/25 bg-blue-500/10 px-3 text-xs font-black text-blue-300">
          <Users className="h-4 w-4" />Acessos
          {pendingCount > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-red-500 px-1 text-[9px] text-white">{pendingCount}</span>}
        </button>
        <button onClick={logout} className="inline-flex h-9 items-center gap-2 rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs font-bold text-slate-400"><LogOut className="h-4 w-4" />Sair</button>
      </div>
    </div>
    <FollowUpSystemApp key={accounts.map((account) => `${account.id}:${account.status}:${account.sellerId || ""}`).join("|")} />
    {managerOpen && <LeaderAccessManager accounts={accounts} currentLeaderId={session.id} onAccountsChange={commitAccounts} onClose={() => setManagerOpen(false)} />}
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
      const now = new Date().toISOString();
      onCreated({ id: `leader-${Date.now()}`, name: name.trim(), email: cleanEmail, salt, passwordHash, role: "leader", status: "approved", createdAt: now, approvedAt: now, loginCount: 0 });
      toast.success("Acesso do líder criado.");
    } finally {
      setLoading(false);
    }
  };

  return <AuthLayout icon={<ShieldCheck className="h-7 w-7" />} title="Criar acesso do líder" subtitle="Configuração exclusiva do navegador do líder.">
    <form onSubmit={submit} className="space-y-4">
      <AuthInput label="Nome" value={name} onChange={setName} placeholder="Nome do líder" />
      <AuthInput label="E-mail" value={email} onChange={setEmail} type="email" placeholder="lider@empresa.com" />
      <AuthInput label="Senha" value={password} onChange={setPassword} type="password" placeholder="Mínimo 6 caracteres" />
      <LocalWarning />
      <button disabled={loading} className="h-12 w-full rounded-xl bg-blue-600 text-sm font-black text-white disabled:opacity-50">{loading ? "Criando…" : "Criar acesso do líder"}</button>
    </form>
  </AuthLayout>;
}

function KnownDeviceLogin({ accounts, onLogin }: { accounts: LocalAccount[]; onLogin: (account: LocalAccount) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const account = accounts.find((row) => row.email === email.trim().toLowerCase());
    if (!account) return toast.error("E-mail ou senha inválidos.");
    setLoading(true);
    try {
      const hash = await hashPassword(password, account.salt);
      if (hash !== account.passwordHash) return toast.error("E-mail ou senha inválidos.");
      if (account.status === "pending") return toast.info("Acesso ainda pendente.");
      if (account.status === "rejected") return toast.error("Este acesso está bloqueado.");
      onLogin(account);
    } finally {
      setLoading(false);
    }
  };

  return <AuthLayout icon={<LockKeyhole className="h-7 w-7" />} title="Entrar no FollowUp PRO" subtitle="Use seu e-mail e senha.">
    <form onSubmit={submit} className="space-y-4">
      <AuthInput label="E-mail" value={email} onChange={setEmail} type="email" placeholder="seu@email.com" />
      <AuthInput label="Senha" value={password} onChange={setPassword} type="password" placeholder="Sua senha" />
      <button disabled={loading} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-black text-white disabled:opacity-50"><LogIn className="h-4 w-4" />{loading ? "Entrando…" : "Entrar"}</button>
    </form>
    <div className="mt-5"><LocalWarning /></div>
  </AuthLayout>;
}

function SellerPublicAccess({ accounts, onAccountsChange, onLogin }: { accounts: LocalAccount[]; onAccountsChange: (accounts: LocalAccount[]) => void; onLogin: (account: LocalAccount) => void }) {
  const [mode, setMode] = useState<PublicMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [loading, setLoading] = useState(false);

  const submitLogin = async (event: FormEvent) => {
    event.preventDefault();
    const account = accounts.find((row) => row.email === email.trim().toLowerCase() && row.role === "seller");
    if (!account) return toast.error("Conta não instalada neste aparelho. Use Primeiro acesso e cole o convite.");
    setLoading(true);
    try {
      const hash = await hashPassword(password, account.salt);
      if (hash !== account.passwordHash) return toast.error("E-mail ou senha inválidos.");
      if (account.status !== "approved") return toast.error("Este acesso não está liberado.");
      onLogin(account);
    } finally {
      setLoading(false);
    }
  };

  const activateInvite = () => {
    const imported = decodeInvite(inviteCode);
    if (!imported) return toast.error("Código de convite inválido.");
    const account = ensureSeller(imported);
    const withoutSameUser = accounts.filter((row) => row.id !== account.id && row.email !== account.email);
    onAccountsChange([...withoutSameUser, account]);
    setEmail(account.email);
    setPassword("");
    setInviteCode("");
    setMode("login");
    toast.success("Acesso ativado neste aparelho", { description: "Agora entre com o e-mail e a senha enviados pelo líder." });
  };

  return <AuthLayout icon={<LockKeyhole className="h-7 w-7" />} title={mode === "login" ? "Entrar no FollowUp PRO" : "Primeiro acesso"} subtitle={mode === "login" ? "Use seu e-mail e senha." : "Cole o código de convite enviado pelo líder."}>
    <div className="mb-5 grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-950 p-1">
      <button type="button" onClick={() => setMode("login")} className={`rounded-lg px-3 py-2 text-xs font-bold ${mode === "login" ? "bg-blue-600 text-white" : "text-slate-500"}`}>Entrar</button>
      <button type="button" onClick={() => setMode("invite")} className={`rounded-lg px-3 py-2 text-xs font-bold ${mode === "invite" ? "bg-blue-600 text-white" : "text-slate-500"}`}>Primeiro acesso</button>
    </div>

    {mode === "login" ? <form onSubmit={submitLogin} className="space-y-4">
      <AuthInput label="E-mail" value={email} onChange={setEmail} type="email" placeholder="seu@email.com" />
      <AuthInput label="Senha" value={password} onChange={setPassword} type="password" placeholder="Sua senha" />
      <button disabled={loading} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-black text-white disabled:opacity-50"><LogIn className="h-4 w-4" />{loading ? "Entrando…" : "Entrar"}</button>
    </form> : <div className="space-y-4">
      <label className="block"><span className="text-[11px] font-semibold text-slate-500">Código de convite</span><textarea value={inviteCode} onChange={(event) => setInviteCode(event.target.value)} rows={5} placeholder="Cole aqui o código que o líder enviou" className="mt-1.5 w-full resize-none rounded-xl border border-slate-800 bg-[#080b10] p-3 text-xs text-white outline-none placeholder:text-slate-700 focus:border-blue-500" /></label>
      <button onClick={activateInvite} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-black text-white"><Link2 className="h-4 w-4" />Ativar meu acesso</button>
      <p className="text-[10px] leading-relaxed text-slate-600">Você usa o convite apenas uma vez neste navegador. Depois, basta entrar com e-mail e senha.</p>
    </div>}
    <div className="mt-5"><LocalWarning /></div>
  </AuthLayout>;
}

function LeaderAccessManager({ accounts, currentLeaderId, onAccountsChange, onClose }: { accounts: LocalAccount[]; currentLeaderId: string; onAccountsChange: (accounts: LocalAccount[]) => void; onClose: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [creating, setCreating] = useState(false);
  const [inviteFor, setInviteFor] = useState("");
  const [passwordTarget, setPasswordTarget] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);

  const leaders = accounts.filter((account) => account.role === "leader");
  const sellers = accounts.filter((account) => account.role === "seller");
  const pending = sellers.filter((account) => account.status === "pending");
  const approved = sellers.filter((account) => account.status === "approved");
  const blocked = sellers.filter((account) => account.status === "rejected");

  const createSeller = async (event: FormEvent) => {
    event.preventDefault();
    const cleanName = name.trim().replace(/\s+/g, " ");
    const cleanEmail = email.trim().toLowerCase();
    if (cleanName.length < 2) return toast.error("Informe o nome do vendedor.");
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) return toast.error("Informe um e-mail válido.");
    if (password.length < 6) return toast.error("A senha precisa ter pelo menos 6 caracteres.");
    if (accounts.some((account) => account.email === cleanEmail)) return toast.error("Já existe um acesso com esse e-mail.");

    setCreating(true);
    try {
      const salt = randomSalt();
      const passwordHash = await hashPassword(password, salt);
      const now = new Date().toISOString();
      const base: LocalAccount = {
        id: `seller-auth-${Date.now()}`,
        name: cleanName,
        email: cleanEmail,
        salt,
        passwordHash,
        role: "seller",
        status: "approved",
        createdAt: now,
        approvedAt: now,
        loginCount: 0,
      };
      const account = ensureSeller(base);
      onAccountsChange([...accounts, account]);
      setName(""); setEmail(""); setPassword("");
      setInviteFor(account.id);
      toast.success("Acesso criado e aprovado", { description: `Agora envie o convite, e-mail e senha para ${account.name}.` });
    } finally {
      setCreating(false);
    }
  };

  const setStatus = (id: string, status: AccessStatus) => {
    const next = accounts.map((account) => {
      if (account.id !== id) return account;
      if (status === "approved") return ensureSeller({ ...account, status, approvedAt: new Date().toISOString() });
      return { ...account, status };
    });
    onAccountsChange(next);
    toast.success(status === "approved" ? "Acesso aprovado." : "Acesso bloqueado.");
  };

  const changePassword = async (accountId: string) => {
    if (newPassword.length < 6) return toast.error("A nova senha precisa ter pelo menos 6 caracteres.");
    setChangingPassword(true);
    try {
      const salt = randomSalt();
      const passwordHash = await hashPassword(newPassword, salt);
      onAccountsChange(accounts.map((account) => account.id === accountId ? { ...account, salt, passwordHash } : account));
      setPasswordTarget(""); setNewPassword("");
      toast.success("Senha alterada. Gere e envie um novo convite se este vendedor ainda não ativou o aparelho.");
    } finally {
      setChangingPassword(false);
    }
  };

  const removeLogin = (account: LocalAccount) => {
    if (account.role === "leader") return;
    if (!window.confirm(`Excluir o login de ${account.name}? Os follow-ups históricos serão mantidos.`)) return;
    onAccountsChange(accounts.filter((row) => row.id !== account.id));
    toast.success("Login excluído.");
  };

  const renderAccount = (account: LocalAccount) => {
    const isLeader = account.role === "leader";
    const invite = !isLeader && account.status === "approved" ? encodeInvite(account) : "";
    return <div key={account.id} className="space-y-2">
      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-500/10 font-black text-blue-300">{account.name.slice(0, 2).toUpperCase()}</div>
          <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="truncate text-sm font-bold text-white">{account.name}</p>{isLeader && <span className="rounded-full border border-blue-500/20 bg-blue-500/10 px-2 py-0.5 text-[9px] font-black text-blue-300">LÍDER{account.id === currentLeaderId ? " • VOCÊ" : ""}</span>}</div><p className="truncate text-[11px] text-slate-500">{account.email}</p><div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-slate-600"><span>Cadastro: {formatDateTime(account.createdAt)}</span><span>Último acesso: {formatDateTime(account.lastLoginAt)}</span><span>Entradas: {account.loginCount || 0}</span></div></div>
          <AccessStatusBadge status={account.status} />
          <div className="flex flex-wrap gap-2">
            {account.status === "pending" && <button onClick={() => setStatus(account.id, "approved")} className="h-9 rounded-lg bg-emerald-600 px-3 text-[11px] font-black text-white">Aprovar</button>}
            {account.status === "approved" && !isLeader && <button onClick={() => setStatus(account.id, "rejected")} className="h-9 rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 text-[11px] font-bold text-amber-300">Bloquear</button>}
            {account.status === "rejected" && <button onClick={() => setStatus(account.id, "approved")} className="h-9 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 text-[11px] font-bold text-emerald-300">Aprovar</button>}
            {invite && <button onClick={() => setInviteFor(inviteFor === account.id ? "" : account.id)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-blue-500/20 bg-blue-500/10 px-3 text-[11px] font-bold text-blue-300"><Link2 className="h-3.5 w-3.5" />Convite</button>}
            <button onClick={() => { setPasswordTarget(passwordTarget === account.id ? "" : account.id); setNewPassword(""); }} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-blue-500/20 bg-blue-500/10 px-3 text-[11px] font-bold text-blue-300"><KeyRound className="h-3.5 w-3.5" />Senha</button>
            {!isLeader && <button onClick={() => removeLogin(account)} className="grid h-9 w-9 place-items-center rounded-lg border border-red-500/20 bg-red-500/10 text-red-300"><Trash2 className="h-4 w-4" /></button>}
          </div>
        </div>
      </div>
      {inviteFor === account.id && invite && <div className="rounded-xl border border-blue-500/20 bg-blue-500/[.05] p-4"><p className="text-xs font-black text-blue-300">Convite de primeiro acesso para {account.name}</p><p className="mt-1 text-[10px] text-slate-500">Envie este código junto com o e-mail e a senha. O vendedor cola em “Primeiro acesso”.</p><textarea readOnly value={invite} rows={4} className="mt-3 w-full resize-none rounded-lg border border-slate-800 bg-[#05070a] p-3 text-[10px] text-slate-400 outline-none" /><button onClick={() => void copyText(invite, "Convite copiado.")} className="mt-2 inline-flex h-9 items-center gap-2 rounded-lg bg-blue-600 px-4 text-[11px] font-black text-white"><Copy className="h-3.5 w-3.5" />Copiar convite</button></div>}
      {passwordTarget === account.id && <div className="rounded-xl border border-blue-500/20 bg-blue-500/[.04] p-3"><p className="text-[11px] font-bold text-blue-300">Definir nova senha para {account.name}</p><div className="mt-2 flex flex-col gap-2 sm:flex-row"><input autoFocus type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} placeholder="Nova senha — mínimo 6 caracteres" className="h-10 min-w-0 flex-1 rounded-lg border border-slate-800 bg-[#05070a] px-3 text-xs text-white outline-none focus:border-blue-500" /><button disabled={changingPassword} onClick={() => void changePassword(account.id)} className="h-10 rounded-lg bg-blue-600 px-4 text-[11px] font-black text-white disabled:opacity-50">Salvar nova senha</button><button onClick={() => { setPasswordTarget(""); setNewPassword(""); }} className="h-10 rounded-lg border border-slate-700 px-3 text-[11px] font-bold text-slate-400">Cancelar</button></div></div>}
    </div>;
  };

  return <div className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-black/75 p-4 pt-8 backdrop-blur-sm"><div className="w-full max-w-5xl rounded-2xl border border-slate-800 bg-[#080b10] shadow-2xl">
    <div className="flex items-center justify-between border-b border-slate-800 p-5"><div><h2 className="text-xl font-black text-white">Controle de acessos</h2><p className="mt-1 text-xs text-slate-500">Crie vendedores, envie convites e administre logins locais.</p></div><button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-xl border border-slate-800 text-slate-500"><XCircle className="h-4 w-4" /></button></div>
    <div className="border-b border-slate-800 p-5"><div className="rounded-2xl border border-blue-500/20 bg-blue-500/[.04] p-4"><div className="flex items-center gap-2"><UserPlus className="h-4 w-4 text-blue-400" /><div><h3 className="text-sm font-black text-white">Criar acesso de vendedor</h3><p className="text-[10px] text-slate-500">O acesso já nasce aprovado. Depois copie o convite e envie ao vendedor.</p></div></div><form onSubmit={createSeller} className="mt-4 grid gap-3 md:grid-cols-[1fr_1.2fr_1fr_auto]"><input value={name} onChange={(event) => setName(event.target.value)} placeholder="Nome do vendedor" className="h-11 rounded-xl border border-slate-800 bg-[#05070a] px-3 text-xs text-white outline-none focus:border-blue-500" /><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="E-mail" className="h-11 rounded-xl border border-slate-800 bg-[#05070a] px-3 text-xs text-white outline-none focus:border-blue-500" /><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Senha inicial" className="h-11 rounded-xl border border-slate-800 bg-[#05070a] px-3 text-xs text-white outline-none focus:border-blue-500" /><button disabled={creating} className="h-11 rounded-xl bg-blue-600 px-4 text-xs font-black text-white disabled:opacity-50">{creating ? "Criando…" : "Criar acesso"}</button></form></div></div>
    <div className="grid grid-cols-2 gap-2 border-b border-slate-800 p-4 sm:grid-cols-4"><AccessMetric label="Total" value={accounts.length} /><AccessMetric label="Pendentes" value={pending.length} /><AccessMetric label="Aprovados" value={approved.length} /><AccessMetric label="Bloqueados" value={blocked.length} /></div>
    <div className="space-y-7 p-5"><section><h3 className="text-xs font-black uppercase tracking-[.15em] text-blue-400">Acesso do líder</h3><div className="mt-3 space-y-2">{leaders.map(renderAccount)}</div></section><section><h3 className="text-xs font-black uppercase tracking-[.15em] text-emerald-400">Vendedores aprovados ({approved.length})</h3><div className="mt-3 space-y-2">{approved.length ? approved.map(renderAccount) : <p className="text-xs text-slate-600">Nenhum vendedor aprovado ainda.</p>}</div></section>{pending.length > 0 && <section><h3 className="text-xs font-black uppercase tracking-[.15em] text-amber-400">Pendentes ({pending.length})</h3><div className="mt-3 space-y-2">{pending.map(renderAccount)}</div></section>}{blocked.length > 0 && <section><h3 className="text-xs font-black uppercase tracking-[.15em] text-red-400">Bloqueados ({blocked.length})</h3><div className="mt-3 space-y-2">{blocked.map(renderAccount)}</div></section>}</div>
  </div></div>;
}

function AccessMetric({ label, value }: { label: string; value: number }) {
  return <div className="rounded-xl bg-slate-950 p-3"><p className="text-[10px] text-slate-600">{label}</p><p className="mt-1 text-xl font-black text-white">{value}</p></div>;
}

function AccessStatusBadge({ status }: { status: AccessStatus }) {
  const classes = status === "approved" ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-300" : status === "pending" ? "border-amber-500/20 bg-amber-500/10 text-amber-300" : "border-red-500/20 bg-red-500/10 text-red-300";
  const label = status === "approved" ? "APROVADO" : status === "pending" ? "PENDENTE" : "BLOQUEADO";
  const icon = status === "approved" ? <CheckCircle2 className="h-3.5 w-3.5" /> : status === "pending" ? <Clock3 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />;
  return <span className={`inline-flex w-fit items-center gap-1 rounded-full border px-2 py-1 text-[9px] font-black ${classes}`}>{icon}{label}</span>;
}

function AuthLayout({ icon, title, subtitle, children }: { icon: ReactNode; title: string; subtitle: string; children: ReactNode }) {
  return <div className="grid min-h-screen place-items-center bg-[#05070a] p-4 text-slate-100"><div className="w-full max-w-md"><div className="mb-5 flex items-center justify-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-2xl border border-blue-500/30 bg-blue-500/10 text-blue-400">{icon}</span><div><div className="text-xl font-black text-white">FollowUp <span className="text-blue-400">PRO</span></div><div className="text-[10px] uppercase tracking-[.18em] text-slate-600">Casa do Aço</div></div></div><div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-6 shadow-2xl"><h1 className="text-2xl font-black text-white">{title}</h1><p className="mt-2 text-sm text-slate-500">{subtitle}</p><div className="mt-6">{children}</div></div></div></div>;
}

function AuthInput({ label, value, onChange, type = "text", placeholder }: { label: string; value: string; onChange: (value: string) => void; type?: string; placeholder: string }) {
  return <label className="block"><span className="text-[11px] font-semibold text-slate-500">{label}</span><div className="relative mt-1.5"><KeyRound className="absolute left-3 top-3.5 h-4 w-4 text-slate-700" /><input required type={type} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="h-11 w-full rounded-xl border border-slate-800 bg-[#080b10] pl-9 pr-3 text-sm text-white outline-none placeholder:text-slate-700 focus:border-blue-500" /></div></label>;
}

function LocalWarning() {
  return <div className="rounded-xl border border-amber-500/20 bg-amber-500/[.06] p-3 text-[10px] leading-relaxed text-amber-200/70"><strong className="text-amber-200">Modo local de teste.</strong> Cada aparelho guarda sua própria cópia. Não reutilize uma senha importante de outro serviço.</div>;
}
