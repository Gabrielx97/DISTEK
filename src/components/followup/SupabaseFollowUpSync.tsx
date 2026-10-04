import { useEffect, useRef, useState, type ReactNode } from "react";
import { supabase } from "@/lib/supabase";
import type { FollowUpItem } from "@/lib/follow-up-types";

const FOLLOWUP_STORAGE_KEY = "casa-do-aco-followup-v7";
const SELLER_STORAGE_KEY = "casa-do-aco-sellers-v1";
const SYNC_EVENT = "followup:remote-sync";
const LOCAL_SYNC_EVENT = "followup:local-changed";

// A primeira carga traz a lista visível. Depois disso, só buscamos registros alterados.
const REMOTE_SYNC_INTERVAL_MS = 60_000;
const LOCAL_FALLBACK_INTERVAL_MS = 120_000;
const METADATA_REFRESH_INTERVAL_MS = 300_000;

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
  status: string;
  seller_user_id: string | null;
  seller_name: string | null;
  attempts: number | null;
  converted_amount: number | string | null;
  last_contact_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

const REMOTE_COLUMNS = "id,client_name,phone,budget_amount,budget_date,reason,return_period,priority,scheduled_date,scheduled_time,notes,status,seller_user_id,seller_name,attempts,converted_amount,last_contact_at,completed_at,created_at,updated_at";

function compactItemsForStorage(items: FollowUpItem[]) {
  return items.map(({ quoteImage: _quoteImage, ...item }) => item as FollowUpItem);
}

function readLocalItems(): FollowUpItem[] {
  try {
    const raw = window.localStorage.getItem(FOLLOWUP_STORAGE_KEY);
    return raw ? compactItemsForStorage(JSON.parse(raw) as FollowUpItem[]) : [];
  } catch {
    return [];
  }
}

function writeLocalItems(items: FollowUpItem[], notify = false) {
  const serialized = JSON.stringify(compactItemsForStorage(items));
  try {
    window.localStorage.setItem(FOLLOWUP_STORAGE_KEY, serialized);
  } catch (error) {
    console.warn("Cache local cheio; recriando somente com dados leves.", error);
    window.localStorage.removeItem(FOLLOWUP_STORAGE_KEY);
    window.localStorage.setItem(FOLLOWUP_STORAGE_KEY, serialized);
  }
  if (notify) window.dispatchEvent(new Event(SYNC_EVENT));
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
    status: row.status as FollowUpItem["status"],
    ...(row.seller_name ? { sellerName: row.seller_name } : {}),
    attempts: row.attempts || 0,
    ...(row.converted_amount != null ? { convertedAmount: Number(row.converted_amount) } : {}),
    ...(row.last_contact_at ? { lastContactAt: row.last_contact_at } : {}),
    ...(row.completed_at ? { completedAt: row.completed_at } : {}),
    createdAt: row.created_at,
  };
}

function sellerNameForUser(profiles: ProfileRow[], userId: string) {
  return profiles.find((profile) => profile.id === userId)?.display_name.trim().toLowerCase() ?? "";
}

function filterVisibleLocalItems(
  items: FollowUpItem[],
  role: Role,
  userId: string,
  profiles: ProfileRow[],
  deletedIds: Set<string>,
) {
  const notDeleted = items.filter((item) => !deletedIds.has(item.id));
  if (role === "leader") return notDeleted;

  const ownName = sellerNameForUser(profiles, userId);
  return notDeleted.filter((item) => (item.sellerName || "").trim().toLowerCase() === ownName);
}

function sortItems(items: FollowUpItem[]) {
  return [...items].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

function mergeRemoteWithUnsyncedLocal(remoteItems: FollowUpItem[], localItems: FollowUpItem[]) {
  const remoteIds = new Set(remoteItems.map((item) => item.id));
  const localOnly = localItems.filter((item) => !remoteIds.has(item.id));
  return sortItems([...remoteItems, ...localOnly]);
}

function mergeRemoteChanges(localItems: FollowUpItem[], changedRemoteItems: FollowUpItem[]) {
  const merged = new Map(localItems.map((item) => [item.id, item]));
  for (const item of changedRemoteItems) merged.set(item.id, item);
  return sortItems([...merged.values()]);
}

function itemFingerprint(item: FollowUpItem) {
  return JSON.stringify(item);
}

function snapshotItems(items: FollowUpItem[]) {
  return new Map(items.map((item) => [item.id, itemFingerprint(item)]));
}

function toDb(item: FollowUpItem, userId: string, role: Role, profiles: ProfileRow[]) {
  const matchingSeller = profiles.find(
    (profile) => profile.display_name.trim().toLowerCase() === (item.sellerName || "").trim().toLowerCase(),
  );
  const sellerUserId = role === "seller" ? userId : matchingSeller?.id ?? null;
  const sellerName = role === "seller"
    ? profiles.find((profile) => profile.id === userId)?.display_name ?? item.sellerName ?? null
    : item.sellerName ?? matchingSeller?.display_name ?? null;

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
    quote_image: null,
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

async function loadProfiles(): Promise<ProfileRow[]> {
  const { data, error } = await supabase.from("profiles").select("id,display_name,email,role,status");
  if (error) throw error;
  return (data || []) as ProfileRow[];
}

async function loadDeletedIds() {
  const { data, error } = await supabase.from("followup_deletions").select("followup_id");
  if (error) throw error;
  return new Set((data || []).map((row) => String(row.followup_id)));
}

async function loadRemoteItems(updatedAfter?: string) {
  const baseQuery = supabase
    .from("followups")
    .select(REMOTE_COLUMNS)
    .order("updated_at", { ascending: true });

  const { data, error } = updatedAfter
    ? await baseQuery.gt("updated_at", updatedAfter)
    : await baseQuery;

  if (error) throw error;

  const rows = (data || []) as DbFollowUp[];
  const cursor = rows.length ? rows[rows.length - 1].updated_at : null;
  return { items: rows.map(fromDb), cursor };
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
  const lastPushedItemsRef = useRef(new Map<string, string>());
  const remoteCursorRef = useRef("");
  const syncingRef = useRef(false);
  const profilesRef = useRef<ProfileRow[]>([]);
  const deletedIdsRef = useRef(new Set<string>());
  const metadataLoadedAtRef = useRef(0);

  useEffect(() => {
    let cancelled = false;

    const refreshMetadata = async (force = false) => {
      const now = Date.now();
      if (!force && profilesRef.current.length && now - metadataLoadedAtRef.current < METADATA_REFRESH_INTERVAL_MS) return;
      const [profiles, deletedIds] = await Promise.all([loadProfiles(), loadDeletedIds()]);
      profilesRef.current = profiles;
      deletedIdsRef.current = deletedIds;
      metadataLoadedAtRef.current = now;
      if (role === "leader") writeApprovedSellers(profiles);
    };

    const pushLocal = async () => {
      if (syncingRef.current || cancelled) return;
      syncingRef.current = true;
      try {
        await refreshMetadata();

        const profiles = profilesRef.current;
        const deletedIds = deletedIdsRef.current;
        const rawLocalItems = readLocalItems();
        const localItems = filterVisibleLocalItems(rawLocalItems, role, userId, profiles, deletedIds);
        const localJson = JSON.stringify(localItems);

        if (JSON.stringify(rawLocalItems) !== localJson) writeLocalItems(localItems, true);

        const changedItems = localItems.filter(
          (item) => lastPushedItemsRef.current.get(item.id) !== itemFingerprint(item),
        );

        if (changedItems.length) {
          const rows = changedItems.map((item) => toDb(item, userId, role, profiles));
          const { error } = await supabase.from("followups").upsert(rows, { onConflict: "id" });
          if (error) throw error;

          for (const item of changedItems) {
            lastPushedItemsRef.current.set(item.id, itemFingerprint(item));
          }
        }

        lastLocalRef.current = localJson;
      } finally {
        syncingRef.current = false;
      }
    };

    const applyRemote = async () => {
      if (syncingRef.current || cancelled) return;

      const localBeforePull = JSON.stringify(readLocalItems());
      if (lastLocalRef.current && localBeforePull !== lastLocalRef.current) {
        await pushLocal();
        return;
      }

      syncingRef.current = true;
      try {
        await refreshMetadata();

        const profiles = profilesRef.current;
        const deletedIds = deletedIdsRef.current;
        const rawLocalItems = readLocalItems();
        const localItems = filterVisibleLocalItems(rawLocalItems, role, userId, profiles, deletedIds);

        const remote = await loadRemoteItems(remoteCursorRef.current || undefined);
        const mergedItems = filterVisibleLocalItems(
          mergeRemoteChanges(localItems, remote.items),
          role,
          userId,
          profiles,
          deletedIds,
        );

        const mergedJson = JSON.stringify(mergedItems);
        const rawJson = JSON.stringify(rawLocalItems);

        if (rawJson !== mergedJson) writeLocalItems(mergedItems, true);

        lastLocalRef.current = mergedJson;
        lastPushedItemsRef.current = snapshotItems(mergedItems);
        if (remote.cursor) remoteCursorRef.current = remote.cursor;
      } finally {
        syncingRef.current = false;
      }
    };

    const start = async () => {
      try {
        await refreshMetadata(true);

        const profiles = profilesRef.current;
        const deletedIds = deletedIdsRef.current;
        const rawLocalItems = readLocalItems();
        const localItems = filterVisibleLocalItems(rawLocalItems, role, userId, profiles, deletedIds);

        const remote = await loadRemoteItems();
        const mergedItems = mergeRemoteWithUnsyncedLocal(remote.items, localItems);
        const remoteIds = new Set(remote.items.map((item) => item.id));
        const unsynced = mergedItems.filter((item) => !remoteIds.has(item.id));

        if (unsynced.length) {
          const rows = unsynced.map((item) => toDb(item, userId, role, profiles));
          const { error } = await supabase.from("followups").upsert(rows, { onConflict: "id" });
          if (error) throw error;
        }

        writeLocalItems(mergedItems);
        lastLocalRef.current = JSON.stringify(mergedItems);
        lastPushedItemsRef.current = snapshotItems(mergedItems);
        if (remote.cursor) remoteCursorRef.current = remote.cursor;

        if (!cancelled) {
          setErrorText("");
          setReady(true);
        }
      } catch (error) {
        if (!cancelled) {
          setErrorText(error instanceof Error ? error.message : "Falha ao sincronizar com o banco.");
          setReady(true);
        }
      }
    };

    const onLocalChanged = () => void pushLocal().catch(console.error);
    window.addEventListener(LOCAL_SYNC_EVENT, onLocalChanged);

    void start();

    const localFallbackTimer = window.setInterval(
      () => void pushLocal().catch(console.error),
      LOCAL_FALLBACK_INTERVAL_MS,
    );
    const remoteTimer = window.setInterval(
      () => void applyRemote().catch(console.error),
      REMOTE_SYNC_INTERVAL_MS,
    );

    return () => {
      cancelled = true;
      window.removeEventListener(LOCAL_SYNC_EVENT, onLocalChanged);
      window.clearInterval(localFallbackTimer);
      window.clearInterval(remoteTimer);
    };
  }, [role, userId]);

  if (!ready) {
    return <div className="grid min-h-screen place-items-center bg-[#05070a] text-sm font-bold text-slate-400">Sincronizando dados…</div>;
  }

  if (errorText) {
    return <div className="grid min-h-screen place-items-center bg-[#05070a] p-6 text-center text-sm text-red-300">Não foi possível carregar os dados: {errorText}</div>;
  }

  return <>{children}</>;
}

export const FOLLOWUP_REMOTE_SYNC_EVENT = SYNC_EVENT;
