import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { CheckCircle2, Clock3, KeyRound, LockKeyhole, LogIn, LogOut, ShieldCheck, UserCheck, UserPlus, Users, XCircle } from "lucide-react";
import { toast } from "sonner";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { FollowUpSystemApp } from "@/components/followup/FollowUpSystemApp";
import { LocalSellerPortal } from "@/components/followup/LocalSellerPortal";
import { SupabaseFollowUpSync } from "@/components/followup/SupabaseFollowUpSync";

const LEGACY_AUTH_KEY = "casa-do-aco-local-auth-v1";
const RECOVERY_REDIRECT_URL = "https://comfy-sheet-tester.lovable.app/";

type Role = "leader" | "seller";
type AccessStatus = "pending" | "approved" | "rejected";
type AuthMode = "login" | "register" | "forgot";

type Profile = {
  id: string;
  email: string;
  display_name: string;
  role: Role;
  status: AccessStatus;
  created_at: string;
  approved_at: string | null;
  last_seen_at: string | null;
};

function hasLegacyLeader() {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(LEGACY_AUTH_KEY);
    if (!raw) return false;
    const accounts = JSON.parse(raw) as Array<{ role?: string; status?: string }>;
    return accounts.some((account) => account.role === "leader" && account.status === "approved");
  } catch {
    return false;
  }
}

async function fetchProfile(userId: string) {
  const { data, error } = await supabase.from("profiles").select("id,email,display_name,role,status,created_at,approved_at,last_seen_at").eq("id", userId).single();
  if (error) throw error;
  return data as Profile;
}

export function SupabaseAuthApp() {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [accessOpen, setAccessOpen] = useState(false);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const legacyLeader = useMemo(hasLegacyLeader, []);

  const refreshProfile = async (activeSession = session) => {
    if (!activeSession?.user.id) {
      setProfile(null);
      return;
    }
    const next = await fetchProfile(activeSession.user.id);
    setProfile(next);
  };

  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      setSession(data.session);
      if (data.session) {
        try { setProfile(await fetchProfile(data.session.user.id)); } catch (error) { console.error(error); }
      }
      setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === "PASSWORD_RECOVERY") setPasswordRecovery(true);
      setSession(nextSession);
      if (!nextSession) {
        setProfile(null);
        setLoading(false);
        return;
      }
      window.setTimeout(() => void refreshProfile(nextSession).finally(() => setLoading(false)), 0);
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const logout = async () => {
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
    setAccessOpen(false);
    setPasswordRecovery(false);
  };

  if (loading) return <LoadingScreen text="Conectando ao banco do FollowUp PRO…" />;
  if (passwordRecovery && session) return <PasswordRecovery onDone={() => void logout()} />;
  if (!session) return <SupabaseLogin legacyLeader={legacyLeader} />;
  if (!profile) return <LoadingScreen text="Carregando seu perfil…" />;

  if (profile.status === "pending") {
    return legacyLeader ? <LeaderActivation profile={profile} onActivated={() => void refreshProfile()} onLogout={logout} /> : <PendingAccess profile={profile} onLogout={logout} />;
  }

  if (profile.status === "rejected") {
    return <StatusScreen icon={<XCircle className="h-7 w-7" />} title="Acesso bloqueado" subtitle="Seu acesso foi recusado ou bloqueado pelo líder." email={profile.email} onLogout={logout} />;
  }

  if (profile.role === "seller") {
    return <SupabaseFollowUpSync userId={profile.id} role="seller"><LocalSellerPortal seller={{ id: profile.id, name: profile.display_name, email: profile.email }} onLogout={() => void logout()} /></SupabaseFollowUpSync>;
  }

  return <div className="min-h-screen bg-[#05070a]">
    <div className="border-b border-blue-500/10 bg-[#070a10] text-slate-200">
      <div className="mx-auto flex min-h-12 max-w-[1500px] items-center gap-3 px-4 lg:px-7">
        <ShieldCheck className="h-4 w-4 text-blue-400" />
        <div className="min-w-0 flex-1"><p className="truncate text-xs font-bold text-white">Sessão do líder • {profile.display_name}</p><p className="truncate text-[10px] text-slate-600">{profile.email}</p></div>
        <button onClick={() => setAccessOpen(true)} className="inline-flex h-9 items-center gap-2 rounded-xl border border-blue-500/25 bg-blue-500/10 px-3 text-xs font-black text-blue-300"><Users className="h-4 w-4" />Acessos</button>
        <button onClick={() => void logout()} className="inline-flex h-9 items-center gap-2 rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs font-bold text-slate-400"><LogOut className="h-4 w-4" />Sair</button>
      </div>
    </div>
    <SupabaseFollowUpSync userId={profile.id} role="leader"><FollowUpSystemApp /></SupabaseFollowUpSync>
    {accessOpen && <SupabaseAccessManager onClose={() => setAccessOpen(false)} />}
  </div>;
}

function SupabaseLogin({ legacyLeader }: { legacyLeader: boolean }) {
  const [mode, setMode] = useState<AuthMode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const login = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    setBusy(false);
    if (error) {
      const status = (error as { status?: number }).status;
      const quotaBlocked = status === 402 || /restricted|egress|quota/i.test(error.message);
      toast.error("Não foi possível entrar", {
        description: quotaBlocked
          ? "O Supabase está indisponível por cota."
          : "Primeiro acesso após a migração? Clique em Cadastrar, use o mesmo e-mail e escolha uma nova senha.",
      });
    }
  };

  const register = async (event: FormEvent) => {
    event.preventDefault();
    if (name.trim().length < 2) return toast.error("Informe seu nome.");
    if (password.length < 6) return toast.error("A senha precisa ter pelo menos 6 caracteres.");
    setBusy(true);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: { data: { display_name: name.trim() } },
    });
    setBusy(false);
    if (error) return toast.error("Não foi possível cadastrar", { description: error.message });
    if (!data.user) return;
    try {
      const migratedProfile = await fetchProfile(data.user.id);
      if (migratedProfile.status === "approved") {
        toast.success("Acesso restaurado", { description: "Sua conta e seus follow-ups foram vinculados ao novo banco." });
      } else {
        toast.success("Cadastro criado", { description: "Cadastro recebido. Aguarde a aprovação do líder." });
      }
    } catch {
      toast.success("Cadastro criado");
    }
  };

  const forgotPassword = async (event: FormEvent) => {
    event.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return toast.error("Informe seu e-mail.");
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: RECOVERY_REDIRECT_URL,
    });
    setBusy(false);
    if (error) {
      const status = (error as { status?: number }).status;
      const quotaBlocked = status === 402 || /restricted|egress|quota/i.test(error.message);
      return toast.error("Não foi possível enviar a recuperação", {
        description: quotaBlocked
          ? "O Supabase desta organização está bloqueado por cota de egress."
          : error.message,
      });
    }
    toast.success("Link enviado", { description: "Confira seu e-mail e abra o link para criar uma nova senha." });
  };

  const title = mode === "forgot" ? "Recuperar senha" : mode === "login" ? "Entrar no FollowUp PRO" : "Criar acesso";
  const subtitle = mode === "forgot" ? "Informe seu e-mail para receber o link de recuperação." : mode === "login" ? "Acesse sua conta para continuar." : "O vendedor fica aguardando aprovação do líder.";

  return <AuthLayout icon={<LockKeyhole className="h-7 w-7" />} title={title} subtitle={subtitle}>
    {mode !== "forgot" && <div className="mb-5 grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-950 p-1">
      <button type="button" onClick={() => setMode("login")} className={`rounded-lg px-3 py-2 text-xs font-bold ${mode === "login" ? "bg-blue-600 text-white" : "text-slate-500"}`}>Entrar</button>
      <button type="button" onClick={() => setMode("register")} className={`rounded-lg px-3 py-2 text-xs font-bold ${mode === "register" ? "bg-blue-600 text-white" : "text-slate-500"}`}>Cadastrar</button>
    </div>}
    {mode === "login" && <form onSubmit={login} className="space-y-4">
      <AuthInput label="E-mail" type="email" value={email} onChange={setEmail} placeholder="seu@email.com" />
      <AuthInput label="Senha" type="password" value={password} onChange={setPassword} placeholder="Sua senha" />
      <div className="flex justify-end"><button type="button" onClick={() => setMode("forgot")} className="text-xs font-bold text-blue-400 hover:text-blue-300">Esqueci minha senha</button></div>
      <button disabled={busy} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-black text-white disabled:opacity-50"><LogIn className="h-4 w-4" />{busy ? "Entrando…" : "Entrar"}</button>
    </form>}
    {mode === "register" && <form onSubmit={register} className="space-y-4"><AuthInput label="Nome" value={name} onChange={setName} placeholder="Seu nome" /><AuthInput label="E-mail" type="email" value={email} onChange={setEmail} placeholder="seu@email.com" /><AuthInput label="Crie uma senha" type="password" value={password} onChange={setPassword} placeholder="Mínimo 6 caracteres" /><button disabled={busy} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-black text-white disabled:opacity-50"><UserPlus className="h-4 w-4" />{busy ? "Criando…" : "Cadastrar"}</button></form>}
    {mode === "forgot" && <form onSubmit={forgotPassword} className="space-y-4">
      <AuthInput label="E-mail da conta" type="email" value={email} onChange={setEmail} placeholder="seu@email.com" />
      <button disabled={busy} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-black text-white disabled:opacity-50"><KeyRound className="h-4 w-4" />{busy ? "Enviando…" : "Enviar link de recuperação"}</button>
      <button type="button" onClick={() => setMode("login")} className="h-10 w-full rounded-xl border border-slate-800 text-xs font-bold text-slate-400">Voltar para entrar</button>
    </form>}
    {mode === "login" && <div className="mt-5 rounded-xl border border-amber-500/20 bg-amber-500/[.05] p-3 text-[11px] text-amber-200">Primeiro acesso no banco novo: clique em <strong>Cadastrar</strong>, use o mesmo e-mail da conta antiga e escolha uma nova senha. Seu perfil e seus follow-ups serão restaurados automaticamente.</div>}
    {legacyLeader && mode !== "forgot" && <div className="mt-3 rounded-xl border border-blue-500/20 bg-blue-500/[.05] p-3 text-[11px] text-blue-200">Este navegador possui o antigo acesso local de líder; sua permissão atual vem do novo banco.</div>}
  </AuthLayout>;
}

function PasswordRecovery({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const savePassword = async (event: FormEvent) => {
    event.preventDefault();
    if (password.length < 6) return toast.error("A senha precisa ter pelo menos 6 caracteres.");
    if (password !== confirmPassword) return toast.error("As duas senhas precisam ser iguais.");
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) return toast.error("Não foi possível alterar a senha", { description: error.message });
    toast.success("Senha alterada", { description: "Agora entre novamente usando sua nova senha." });
    onDone();
  };

  return <AuthLayout icon={<KeyRound className="h-7 w-7" />} title="Criar nova senha" subtitle="Digite e confirme a nova senha da sua conta.">
    <form onSubmit={savePassword} className="space-y-4">
      <AuthInput label="Nova senha" type="password" value={password} onChange={setPassword} placeholder="Mínimo 6 caracteres" />
      <AuthInput label="Confirmar nova senha" type="password" value={confirmPassword} onChange={setConfirmPassword} placeholder="Repita a nova senha" />
      <button disabled={busy} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-black text-white disabled:opacity-50"><ShieldCheck className="h-4 w-4" />{busy ? "Salvando…" : "Salvar nova senha"}</button>
    </form>
  </AuthLayout>;
}

function LeaderActivation({ profile, onActivated, onLogout }: { profile: Profile; onActivated: () => void; onLogout: () => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const activate = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const { error } = await supabase.rpc("claim_first_leader", { p_code: code.trim().toUpperCase() });
    setBusy(false);
    if (error) return toast.error("Não foi possível ativar o líder", { description: error.message });
    toast.success("Acesso de líder ativado");
    onActivated();
  };
  return <AuthLayout icon={<ShieldCheck className="h-7 w-7" />} title="Ativar acesso de líder" subtitle={`Conta conectada: ${profile.email}`}><form onSubmit={activate} className="space-y-4"><AuthInput label="Código de ativação do líder" value={code} onChange={setCode} placeholder="FU-XXXX-XXXX-XXXX" /><button disabled={busy} className="h-12 w-full rounded-xl bg-blue-600 text-sm font-black text-white disabled:opacity-50">{busy ? "Ativando…" : "Ativar meu acesso de líder"}</button><button type="button" onClick={onLogout} className="h-10 w-full rounded-xl border border-slate-800 text-xs font-bold text-slate-400">Sair</button></form></AuthLayout>;
}

function PendingAccess({ profile, onLogout }: { profile: Profile; onLogout: () => void }) {
  return <StatusScreen icon={<Clock3 className="h-7 w-7" />} title="Aguardando aprovação" subtitle="Sua solicitação já foi recebida. Assim que o líder aprovar, seu acesso será liberado." email={profile.email} onLogout={onLogout} />;
}

function StatusScreen({ icon, title, subtitle, email, onLogout }: { icon: ReactNode; title: string; subtitle: string; email: string; onLogout: () => void }) {
  return <AuthLayout icon={icon} title={title} subtitle={subtitle}><div className="rounded-xl border border-slate-800 bg-slate-950 p-4 text-sm text-slate-400">{email}</div><button onClick={onLogout} className="mt-4 h-11 w-full rounded-xl border border-slate-800 text-xs font-bold text-slate-400">Voltar para o login</button></AuthLayout>;
}

function SupabaseAccessManager({ onClose }: { onClose: () => void }) {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase.from("profiles").select("id,email,display_name,role,status,created_at,approved_at,last_seen_at").order("created_at", { ascending: false });
    setLoading(false);
    if (error) return toast.error("Erro ao carregar acessos", { description: error.message });
    setProfiles((data || []) as Profile[]);
  };
  useEffect(() => { void load(); }, []);

  const updateStatus = async (profile: Profile, status: AccessStatus) => {
    const patch = status === "approved" ? { status, approved_at: new Date().toISOString() } : { status, approved_at: null };
    const { error } = await supabase.from("profiles").update(patch).eq("id", profile.id);
    if (error) return toast.error("Não foi possível alterar o acesso", { description: error.message });
    toast.success(status === "approved" ? "Acesso aprovado" : status === "rejected" ? "Acesso bloqueado" : "Acesso atualizado");
    await load();
  };

  const sellers = profiles.filter((profile) => profile.role === "seller");
  const pending = sellers.filter((profile) => profile.status === "pending");
  const approved = sellers.filter((profile) => profile.status === "approved");
  const rejected = sellers.filter((profile) => profile.status === "rejected");

  return <div className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-black/75 p-4 pt-8 backdrop-blur-sm"><div className="w-full max-w-4xl rounded-2xl border border-slate-800 bg-[#080b10] text-slate-100 shadow-2xl"><div className="flex items-center justify-between border-b border-slate-800 p-5"><div><h2 className="text-xl font-black text-white">Controle de acessos</h2><p className="mt-1 text-xs text-slate-500">Solicitações de acesso dos vendedores.</p></div><button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-xl border border-slate-800 text-slate-500"><XCircle className="h-4 w-4" /></button></div><div className="p-5">{loading ? <p className="text-sm text-slate-500">Carregando…</p> : <div className="space-y-7"><AccessSection title={`Pendentes (${pending.length})`} tone="amber" profiles={pending} onApprove={(p) => void updateStatus(p, "approved")} onBlock={(p) => void updateStatus(p, "rejected")} /><AccessSection title={`Aprovados (${approved.length})`} tone="emerald" profiles={approved} onApprove={(p) => void updateStatus(p, "approved")} onBlock={(p) => void updateStatus(p, "rejected")} /><AccessSection title={`Bloqueados (${rejected.length})`} tone="red" profiles={rejected} onApprove={(p) => void updateStatus(p, "approved")} onBlock={(p) => void updateStatus(p, "rejected")} /></div>}</div></div></div>;
}

function AccessSection({ title, tone, profiles, onApprove, onBlock }: { title: string; tone: "amber" | "emerald" | "red"; profiles: Profile[]; onApprove: (profile: Profile) => void; onBlock: (profile: Profile) => void }) {
  const toneClass = tone === "amber" ? "text-amber-400" : tone === "emerald" ? "text-emerald-400" : "text-red-400";
  return <section><h3 className={`text-xs font-black uppercase tracking-[.15em] ${toneClass}`}>{title}</h3><div className="mt-3 space-y-2">{profiles.length ? profiles.map((profile) => <div key={profile.id} className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4 sm:flex-row sm:items-center"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-500/10 font-black text-blue-300">{profile.display_name.slice(0, 2).toUpperCase()}</div><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-white">{profile.display_name}</p><p className="truncate text-[11px] text-slate-500">{profile.email}</p></div><span className="text-[10px] font-black uppercase text-slate-500">{profile.status}</span><div className="flex gap-2">{profile.status !== "approved" && <button onClick={() => onApprove(profile)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-[11px] font-black text-white"><UserCheck className="h-3.5 w-3.5" />Aprovar</button>}{profile.status !== "rejected" && <button onClick={() => onBlock(profile)} className="h-9 rounded-lg border border-red-500/20 bg-red-500/10 px-3 text-[11px] font-bold text-red-300">Bloquear</button>}</div></div>) : <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-600">Nenhum acesso nesta categoria.</div>}</div></section>;
}

function LoadingScreen({ text }: { text: string }) { return <div className="grid min-h-screen place-items-center bg-[#05070a] text-sm font-bold text-slate-400">{text}</div>; }

function AuthLayout({ icon, title, subtitle, children }: { icon: ReactNode; title: string; subtitle: string; children: ReactNode }) {
  return <div className="grid min-h-screen place-items-center bg-[#05070a] p-4 text-slate-100"><div className="w-full max-w-md"><div className="mb-5 flex items-center justify-center gap-3"><span className="grid h-12 w-12 place-items-center rounded-2xl border border-blue-500/30 bg-blue-500/10 text-blue-400">{icon}</span><div><div className="text-xl font-black text-white">FollowUp <span className="text-blue-400">PRO</span></div><div className="text-[10px] uppercase tracking-[.18em] text-slate-600">Casa do Aço</div></div></div><div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-6 shadow-2xl"><h1 className="text-2xl font-black text-white">{title}</h1><p className="mt-2 text-sm text-slate-500">{subtitle}</p><div className="mt-6">{children}</div></div></div></div>;
}

function AuthInput({ label, value, onChange, type = "text", placeholder }: { label: string; value: string; onChange: (value: string) => void; type?: string; placeholder: string }) {
  return <label className="block"><span className="text-[11px] font-semibold text-slate-500">{label}</span><div className="relative mt-1.5"><KeyRound className="absolute left-3 top-3.5 h-4 w-4 text-slate-700" /><input required type={type} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="h-11 w-full rounded-xl border border-slate-800 bg-[#080b10] pl-9 pr-3 text-sm text-white outline-none placeholder:text-slate-700 focus:border-blue-500" /></div></label>;
}
