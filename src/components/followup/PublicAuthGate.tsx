import { useState, type FormEvent, type ReactNode } from "react";
import { KeyRound, LockKeyhole, LogIn, ShieldCheck, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { LocalAuthApp } from "@/components/followup/LocalAuthApp";
import { LocalSellerPortal } from "@/components/followup/LocalSellerPortal";

const AUTH_KEY = "casa-do-aco-local-auth-v1";
const SESSION_KEY = "casa-do-aco-local-session-v1";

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
  approvedAt?: string;
  lastLoginAt?: string;
  loginCount?: number;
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

export function PublicAuthGate() {
  const [accounts, setAccounts] = useState<LocalAccount[]>(loadAccounts);
  const [sellerSessionId, setSellerSessionId] = useState(() => {
    if (typeof window === "undefined") return "";
    return window.localStorage.getItem(SESSION_KEY) || "";
  });

  const hasLeader = accounts.some((account) => account.role === "leader");
  const leaderSetupRequested = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("setup") === "leader";

  // Navegadores que já pertencem ao líder continuam usando toda a gestão normal.
  // Em um navegador novo, a criação do líder só aparece com ?setup=leader.
  if (hasLeader || leaderSetupRequested) {
    return <LocalAuthApp />;
  }

  const sellerSession = accounts.find(
    (account) => account.id === sellerSessionId && account.role === "seller" && account.status === "approved",
  );

  if (sellerSession) {
    return (
      <LocalSellerPortal
        seller={{ id: sellerSession.sellerId || sellerSession.id, name: sellerSession.name, email: sellerSession.email }}
        onLogout={() => {
          window.localStorage.removeItem(SESSION_KEY);
          setSellerSessionId("");
        }}
      />
    );
  }

  const commitAccounts = (next: LocalAccount[]) => {
    setAccounts(next);
    saveAccounts(next);
  };

  const loginSeller = (account: LocalAccount) => {
    const now = new Date().toISOString();
    const next = accounts.map((row) => row.id === account.id ? {
      ...row,
      lastLoginAt: now,
      loginCount: (row.loginCount || 0) + 1,
    } : row);
    commitAccounts(next);
    window.localStorage.setItem(SESSION_KEY, account.id);
    setSellerSessionId(account.id);
  };

  return <SellerFirstContact accounts={accounts} onAccountsChange={commitAccounts} onLogin={loginSeller} />;
}

function SellerFirstContact({ accounts, onAccountsChange, onLogin }: { accounts: LocalAccount[]; onAccountsChange: (accounts: LocalAccount[]) => void; onLogin: (account: LocalAccount) => void }) {
  const [mode, setMode] = useState<ScreenMode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const reset = () => {
    setName("");
    setEmail("");
    setPassword("");
  };

  const submitLogin = async (event: FormEvent) => {
    event.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    const account = accounts.find((row) => row.email === cleanEmail && row.role === "seller");
    if (!account) return toast.error("E-mail ou senha inválidos.");

    setLoading(true);
    try {
      const hash = await hashPassword(password, account.salt);
      if (hash !== account.passwordHash) return toast.error("E-mail ou senha inválidos.");
      if (account.status === "pending") return toast.info("Seu acesso ainda está aguardando aprovação do líder.");
      if (account.status === "rejected") return toast.error("Seu acesso está bloqueado ou foi recusado.");
      onLogin(account);
    } finally {
      setLoading(false);
    }
  };

  const submitRequest = async (event: FormEvent) => {
    event.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (name.trim().length < 2) return toast.error("Informe seu nome.");
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) return toast.error("Informe um e-mail válido.");
    if (password.length < 6) return toast.error("A senha precisa ter pelo menos 6 caracteres.");
    if (accounts.some((row) => row.email === cleanEmail)) return toast.error("Já existe um acesso com esse e-mail neste dispositivo.");

    setLoading(true);
    try {
      const salt = randomSalt();
      const passwordHash = await hashPassword(password, salt);
      const account: LocalAccount = {
        id: `seller-auth-${Date.now()}`,
        name: name.trim(),
        email: cleanEmail,
        salt,
        passwordHash,
        role: "seller",
        status: "pending",
        createdAt: new Date().toISOString(),
        loginCount: 0,
      };
      onAccountsChange([...accounts, account]);
      reset();
      setMode("login");
      toast.success("Cadastro realizado", { description: "Seu acesso ficou aguardando aprovação." });
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      icon={<LockKeyhole className="h-7 w-7" />}
      title={mode === "login" ? "Entrar no FollowUp PRO" : "Solicitar acesso"}
      subtitle={mode === "login" ? "Use seu e-mail e senha." : "Cadastre seus dados para solicitar acesso."}
    >
      <div className="mb-5 grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-950 p-1">
        <button type="button" onClick={() => { setMode("login"); reset(); }} className={`rounded-lg px-3 py-2 text-xs font-bold ${mode === "login" ? "bg-blue-600 text-white" : "text-slate-500"}`}>Entrar</button>
        <button type="button" onClick={() => { setMode("request"); reset(); }} className={`rounded-lg px-3 py-2 text-xs font-bold ${mode === "request" ? "bg-blue-600 text-white" : "text-slate-500"}`}>Solicitar acesso</button>
      </div>

      {mode === "login" ? (
        <form onSubmit={submitLogin} className="space-y-4">
          <AuthInput label="E-mail" value={email} onChange={setEmail} type="email" placeholder="seu@email.com" />
          <AuthInput label="Senha" value={password} onChange={setPassword} type="password" placeholder="Sua senha" />
          <button disabled={loading} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-black text-white disabled:opacity-50"><LogIn className="h-4 w-4" />{loading ? "Entrando…" : "Entrar"}</button>
        </form>
      ) : (
        <form onSubmit={submitRequest} className="space-y-4">
          <AuthInput label="Nome" value={name} onChange={setName} placeholder="Seu nome" />
          <AuthInput label="E-mail" value={email} onChange={setEmail} type="email" placeholder="seu@email.com" />
          <AuthInput label="Crie uma senha" value={password} onChange={setPassword} type="password" placeholder="Mínimo 6 caracteres" />
          <button disabled={loading} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-black text-white disabled:opacity-50"><UserPlus className="h-4 w-4" />{loading ? "Enviando…" : "Enviar para aprovação"}</button>
        </form>
      )}

      <div className="mt-5">
        <LocalWarning />
      </div>
    </AuthLayout>
  );
}

function AuthLayout({ icon, title, subtitle, children }: { icon: ReactNode; title: string; subtitle: string; children: ReactNode }) {
  return <div className="grid min-h-screen place-items-center bg-[#05070a] p-4 text-slate-100"><div className="w-full max-w-md"><div className="mb-5 flex items-center justify-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-2xl border border-blue-500/30 bg-blue-500/10 text-blue-400">{icon}</span><div><div className="text-xl font-black text-white">FollowUp <span className="text-blue-400">PRO</span></div><div className="text-[10px] uppercase tracking-[.18em] text-slate-600">Casa do Aço</div></div></div><div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-6 shadow-2xl"><h1 className="text-2xl font-black text-white">{title}</h1><p className="mt-2 text-sm text-slate-500">{subtitle}</p><div className="mt-6">{children}</div></div></div></div>;
}

function AuthInput({ label, value, onChange, type = "text", placeholder }: { label: string; value: string; onChange: (value: string) => void; type?: string; placeholder: string }) {
  return <label className="block"><span className="text-[11px] font-semibold text-slate-500">{label}</span><div className="relative mt-1.5"><KeyRound className="absolute left-3 top-3.5 h-4 w-4 text-slate-700" /><input required type={type} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="h-11 w-full rounded-xl border border-slate-800 bg-[#080b10] pl-9 pr-3 text-sm text-white outline-none placeholder:text-slate-700 focus:border-blue-500" /></div></label>;
}

function LocalWarning() {
  return <div className="rounded-xl border border-amber-500/20 bg-amber-500/[.06] p-3 text-[10px] leading-relaxed text-amber-200/70"><strong className="text-amber-200">Modo local de teste.</strong> Este cadastro fica somente neste navegador/dispositivo. Sem um backend, solicitações feitas no aparelho do vendedor não aparecem automaticamente no aparelho do líder.</div>;
}

export function LeaderSetupHint() {
  return <div className="hidden"><ShieldCheck /></div>;
}
