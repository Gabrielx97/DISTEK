import { useEffect, useRef, useState, type ReactNode } from "react";
import { supabase } from "@/lib/supabase";
import type { FollowUpItem } from "@/lib/follow-up-types";

const FOLLOWUP_STORAGE_KEY = "casa-do-aco-followup-v7";
const SELLER_STORAGE_KEY = "casa-do-aco-sellers-v1";
const SYNC_EVENT = "followup:remote-sync";

type Role = "leader" | "seller";

type ProfileRow = {
  id: string;
  display_name: string;
  email: string;
  role: Role;
  status: "pending" | "approved" | "rejected";
};

type DbFollowUp = {
  id: string;
  client_name: string;
  phone: string;
  budget_amount: number | string;
  budget_date: string | null;
  reason: string | null;
  return_period: string | null;
  priority: "high" | "medium" | "low";
  scheduled_date: string | null;
  scheduled_time: string | null;
  notes: string | null;
  quote_image: string | null;
  status: string;
  seller_user_id: string | null;
  seller_name: string | null;
  attempts: number | null;
  converted_amount: number | string | null;
  last_contact_at: string | null;
  completed_at: string | null;
  created_at: string;
};

function readLocalItems(): FollowUpItem[] {
  try {
    const raw = window.localStorage.getItem(FOLLOWUP_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as FollowUpItem[]) : [];
  } catch {
    return [];
  }
}

function brDateToIso(value?: string) {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const match = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : null;
}

function isoDateToBr(value: string | null) {
  if (!value) return "";
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

function fromDb(row: DbFollowUp): FollowUpItem {
  return {
    id: row.id,
    clientName: row.client_name,
    phone: row.phone || "",
    budgetAmount: Number(row.budget_amount || 0),
    budgetDate: isoDateToBr(row.budget_date),
    ...(row.reason ? { reason: row.reason as FollowUpItem["reason"] } : {}),
    ...(row.return_period ? { returnPeriod: row.return_period as FollowUpItem["returnPeriod"] } : {}),
    priority: row.priority,
    ...(row.scheduled_date ? { scheduledDate: row.scheduled_date } : {}),
    scheduledTime: (row.scheduled_time || "09:00").slice(0, 5),
    ...(row.notes ? { notes: row.notes } : {}),
    ...(row.quote_image ? { quoteImage: row.quote_image } : {}),
    status: row.status as FollowUpItem["status"],
    ...(row.seller_name ? { sellerName: row.seller_name } : {}),
    attempts: row.attempts || 0,
    ...(row.converted_amount != null ? { convertedAmount: Number(row.converted_amount) } : {}),
    ...(row.last_contact_at ? { lastContactAt: row.last_contact_at } : {}),
    ...(row.completed_at ? { completedAt: row.completed_at } : {}),
    createdAt: row.created_at,
  };
}

function mergeLocalOnlyFields(remoteItems: FollowUpItem[], localItems: FollowUpItem[]) {
  const localById = new Map(localItems.map((item) => [item.id, item]));
  return remoteItems.map((remote) => {
    const local = localById.get(remote.id);
    if (!local?.quoteImage || remote.quoteImage) return remote;
    return { ...remote, quoteImage: local.quoteImage };
  });
}

function toDb(item: FollowUpItem, userId: string, role: Role, profiles: ProfileRow[]) {
  const matchingSeller = profiles.find((profile) => profile.display_name.trim().toLowerCase() === (item.sellerName || "").trim().toLowerCase());
  const sellerUserId = role === "seller" ? userId : matchingSeller?.id ?? null;
  const sellerName = role === "seller" ? profiles.find((profile) => profile.id === userId)?.display_name ?? item.sellerName ?? null : item.sellerName ?? matchingSeller?.display_name ?? null;
  const image = item.quoteImage && item.quoteImage.length < 500_000 ? item.quoteImage : null;

  return {
    id: item.id,
    client_name: item.clientName,
    phone: item.phone,
    budget_amount: item.budgetAmount,
    budget_date: brDateToIso(item.budgetDate),
    reason: item.reason ?? null,
    return_period: item.returnPeriod ?? null,
    priority: item.priority,
    scheduled_date: item.scheduledDate ?? null,
    scheduled_time: item.scheduledTime || "09:00",
    notes: item.notes ?? null,
    quote_image: image,
    status: item.status,
    seller_user_id: sellerUserId,
    seller_name: sellerName,
    attempts: item.attempts ?? 0,
    converted_amount: item.convertedAmount ?? null,
    last_contact_at: item.lastContactAt ?? null,
    completed_at: item.completedAt ?? null,
    created_at: item.createdAt,
    updated_at: new Date().toISOString(),
  };
}

async function loadProfiles(role: Role): Promise<ProfileRow[]> {
  if (role === "leader") {
    const { data, error } = await supabase.from("profiles").select("id,display_name,email,role,status");
    if (error) throw error;
    return (data || []) as ProfileRow[];
  }
  const { data, error } = await supabase.from("profiles").select("id,display_name,email,role,status");
  if (error) throw error;
  return (data || []) as ProfileRow[];
}

function writeApprovedSellers(profiles: ProfileRow[]) {
  const sellers = profiles
    .filter((profile) => profile.role === "seller" && profile.status === "approved")
    .map((profile) => ({ id: profile.id, name: profile.display_name, createdAt: new Date().toISOString() }));
  window.localStorage.setItem(SELLER_STORAGE_KEY, JSON.stringify(sellers));
}

export function SupabaseFollowUpSync({ userId, role, children }: { userId: string; role: Role; children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [errorText, setErrorText] = useState("");
  const lastLocalRef = useRef("");
  const profilesRef = useRef<ProfileRow[]>([]);
  const syncingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    const applyRemote = async () => {
      if (syncingRef.current) return;
      syncingRef.current = true;
      try {
        const profiles = await loadProfiles(role);
        profilesRef.current = profiles;
        if (role === "leader") writeApprovedSellers(profiles);

        const { data, error } = await supabase.from("followups").select("*").order("created_at", { ascending: false });
        if (error) throw error;
        const localItems = readLocalItems();
        const remoteItems = mergeLocalOnlyFields(((data || []) as DbFollowUp[]).map(fromDb), localItems);
        const remoteJson = JSON.stringify(remoteItems);
        const localJson = JSON.stringify(localItems);
        if (localJson !== remoteJson) {
          window.localStorage.setItem(FOLLOWUP_STORAGE_KEY, remoteJson);
          lastLocalRef.current = remoteJson;
          window.dispatchEvent(new Event(SYNC_EVENT));
        } else {
          lastLocalRef.current = remoteJson;
        }
      } finally {
        syncingRef.current = false;
      }
    };

    const pushLocal = async () => {
      if (syncingRef.current) return;
      const localItems = readLocalItems();
      const localJson = JSON.stringify(localItems);
      if (localJson === lastLocalRef.current) return;
      syncingRef.current = true;
      try {
        const profiles = await loadProfiles(role);
        profilesRef.current = profiles;
        if (role === "leader") writeApprovedSellers(profiles);
        const rows = localItems.map((item) => toDb(item, userId, role, profiles));
        if (rows.length) {
          const { error } = await supabase.from("followups").upsert(rows, { onConflict: "id" });
          if (error) throw error;
        }
        const { data: existing, error: existingError } = await supabase.from("followups").select("id");
        if (existingError) throw existingError;
        const localIds = new Set(localItems.map((item) => item.id));
        const deletedIds = (existing || []).map((row) => row.id as string).filter((id) => !localIds.has(id));
        if (deletedIds.length) {
          const { error: deleteError } = await supabase.from("followups").delete().in("id", deletedIds);
          if (deleteError) throw deleteError;
        }
        lastLocalRef.current = localJson;
      } finally {
        syncingRef.current = false;
      }
    };

    const start = async () => {
      try {
        const profiles = await loadProfiles(role);
        profilesRef.current = profiles;
        if (role === "leader") writeApprovedSellers(profiles);
        const { data, error } = await supabase.from("followups").select("*").order("created_at", { ascending: false });
        if (error) throw error;
        const localItems = readLocalItems();
        const remoteItems = mergeLocalOnlyFields(((data || []) as DbFollowUp[]).map(fromDb), localItems);

        if (role === "leader" && remoteItems.length === 0 && localItems.length > 0) {
          const rows = localItems.map((item) => toDb(item, userId, role, profiles));
          const { error: migrateError } = await supabase.from("followups").upsert(rows, { onConflict: "id" });
          if (migrateError) throw migrateError;
          lastLocalRef.current = JSON.stringify(localItems);
        } else {
          const remoteJson = JSON.stringify(remoteItems);
          window.localStorage.setItem(FOLLOWUP_STORAGE_KEY, remoteJson);
          lastLocalRef.current = remoteJson;
        }
        if (!cancelled) setReady(true);
      } catch (error) {
        if (!cancelled) {
          setErrorText(error instanceof Error ? error.message : "Falha ao sincronizar com o banco.");
          setReady(true);
        }
      }
    };

    void start();
    const localTimer = window.setInterval(() => void pushLocal().catch(console.error), 1200);
    const remoteTimer = window.setInterval(() => void applyRemote().catch(console.error), 3500);
    return () => {
      cancelled = true;
      window.clearInterval(localTimer);
      window.clearInterval(remoteTimer);
    };
  }, [role, userId]);

  if (!ready) return <div className="grid min-h-screen place-items-center bg-[#05070a] text-sm font-bold text-slate-400">Sincronizando dados…</div>;
  if (errorText) return <div className="grid min-h-screen place-items-center bg-[#05070a] p-6 text-center text-sm text-red-300">Não foi possível carregar os dados: {errorText}</div>;
  return <>{children}</>;
}

export const FOLLOWUP_REMOTE_SYNC_EVENT = SYNC_EVENT;
