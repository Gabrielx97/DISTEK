import { useEffect, useRef } from "react";
import { supabase } from "@/lib/supabase";
import type { FollowUpItem } from "@/lib/follow-up-types";

const FOLLOWUP_STORAGE_KEY = "casa-do-aco-followup-v7";
const LOCAL_SYNC_EVENT = "followup:local-changed";
const FALLBACK_INTERVAL_MS = 60_000;

type ProfileRow = {
  id: string;
  display_name: string;
  role: "leader" | "seller";
  status: "pending" | "approved" | "rejected";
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

function buildRow(item: FollowUpItem, userId: string, currentProfile: ProfileRow, profiles: ProfileRow[]) {
  const matchingSeller = profiles.find(
    (profile) => profile.display_name.trim().toLowerCase() === (item.sellerName || "").trim().toLowerCase(),
  );
  const sellerUserId = currentProfile.role === "seller" ? userId : matchingSeller?.id ?? null;
  const sellerName = currentProfile.role === "seller"
    ? currentProfile.display_name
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

export function ImmediateFollowUpInsertSync() {
  const confirmedIdsRef = useRef(new Set<string>());
  const inFlightRef = useRef(new Set<string>());
  const bootedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session || cancelled) return;
      const { data } = await supabase.from("followups").select("id");
      if (cancelled) return;
      confirmedIdsRef.current = new Set((data || []).map((row) => String(row.id)));
      bootedRef.current = true;
    };

    const flushNewItems = async () => {
      if (!bootedRef.current || cancelled) return;

      const localItems = readLocalItems();
      const pending = localItems.filter(
        (item) => !confirmedIdsRef.current.has(item.id) && !inFlightRef.current.has(item.id),
      );
      if (!pending.length) return;

      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData.session?.user.id;
      if (!userId) return;

      const { data: profileData, error: profileError } = await supabase
        .from("profiles")
        .select("id,display_name,role,status")
        .eq("id", userId)
        .single();
      if (profileError || !profileData) return;
      const currentProfile = profileData as ProfileRow;
      if (currentProfile.status !== "approved") return;

      const { data: allProfilesData, error: profilesError } = await supabase
        .from("profiles")
        .select("id,display_name,role,status");
      if (profilesError) return;
      const profiles = (allProfilesData || []) as ProfileRow[];

      for (const item of pending) {
        if (cancelled) return;
        inFlightRef.current.add(item.id);
        try {
          const row = buildRow(item, userId, currentProfile, profiles);
          const { error } = await supabase.from("followups").upsert(row, { onConflict: "id" });
          if (!error) confirmedIdsRef.current.add(item.id);
        } finally {
          inFlightRef.current.delete(item.id);
        }
      }
    };

    const onLocalChanged = () => void flushNewItems();
    window.addEventListener(LOCAL_SYNC_EVENT, onLocalChanged);

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        bootedRef.current = false;
        confirmedIdsRef.current.clear();
        return;
      }
      if (!bootedRef.current) void bootstrap().then(() => void flushNewItems());
    });

    void bootstrap().then(() => void flushNewItems());
    const timer = window.setInterval(() => void flushNewItems(), FALLBACK_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.removeEventListener(LOCAL_SYNC_EVENT, onLocalChanged);
      authListener.subscription.unsubscribe();
      window.clearInterval(timer);
    };
  }, []);

  return null;
}
