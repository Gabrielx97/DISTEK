import { useEffect } from "react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import type { FollowUpItem } from "@/lib/follow-up-types";

const FOLLOWUP_STORAGE_KEY = "casa-do-aco-followup-v7";
const CUSTOM_REASON_KEYS = ["casa-do-aco-custom-reasons-v1", "casa-do-aco-custom-reasons-v2"];

function readItems(): FollowUpItem[] {
  try {
    const raw = window.localStorage.getItem(FOLLOWUP_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as FollowUpItem[]) : [];
  } catch {
    return [];
  }
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

function isLeaderScreen() {
  if (document.querySelector("[data-seller-portal='true']")) return false;
  const text = document.body.textContent || "";
  if (text.includes("PRÉVIA DO VENDEDOR:")) return false;
  return text.includes("Sessão do líder");
}

function cleanReasonMaps(itemId: string) {
  for (const key of CUSTOM_REASON_KEYS) {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const map = JSON.parse(raw) as Record<string, string>;
      if (!(itemId in map)) continue;
      delete map[itemId];
      window.localStorage.setItem(key, JSON.stringify(map));
    } catch {
      // Ignore legacy/local cleanup errors. The follow-up itself is the source of truth.
    }
  }
}

async function deleteFollowUp(item: FollowUpItem, button: HTMLButtonElement) {
  const confirmed = window.confirm(
    `Excluir o follow-up de ${item.clientName}?\n\n${item.phone} • ${formatCurrency(item.budgetAmount)}\n\nEssa ação remove o registro para líder e vendedor.`,
  );
  if (!confirmed) return;

  button.disabled = true;
  button.textContent = "Excluindo…";

  const { error } = await supabase.from("followups").delete().eq("id", item.id);
  if (error) {
    button.disabled = false;
    button.textContent = "Excluir";
    toast.error("Não foi possível excluir o follow-up", { description: error.message });
    return;
  }

  const next = readItems().filter((row) => row.id !== item.id);
  window.localStorage.setItem(FOLLOWUP_STORAGE_KEY, JSON.stringify(next));
  cleanReasonMaps(item.id);
  toast.success("Follow-up excluído", { description: `${item.clientName} foi removido da base.` });

  // Reabre a tela já com contadores, filtros e listas recalculados.
  window.setTimeout(() => window.location.reload(), 180);
}

function enhanceRows() {
  if (!isLeaderScreen()) return;

  const items = readItems();
  if (!items.length) return;

  const candidateRows = Array.from(document.querySelectorAll<HTMLDivElement>("div.p-4")).filter((row) => {
    const hasAction = Array.from(row.querySelectorAll("button")).some((button) => button.textContent?.trim() === "Fazer follow-up");
    const hasFinalStatus = Array.from(row.querySelectorAll("span")).some((span) => ["VENDIDO", "PERDIDO", "CONCLUÍDO"].includes(span.textContent?.trim() || ""));
    return hasAction || hasFinalStatus;
  });

  const usedRows = new Set<HTMLDivElement>();

  for (const item of items) {
    if (document.querySelector(`[data-leader-delete-followup="${CSS.escape(item.id)}"]`)) continue;

    const expectedAmount = formatCurrency(item.budgetAmount);
    const row = candidateRows.find((candidate) => {
      if (usedRows.has(candidate)) return false;
      const text = candidate.textContent || "";
      return text.includes(item.clientName) && text.includes(item.phone) && text.includes(expectedAmount);
    });
    if (!row) continue;
    usedRows.add(row);

    const actionArea = Array.from(row.querySelectorAll<HTMLDivElement>("div.flex.items-center.gap-3")).at(-1) ?? row;
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.leaderDeleteFollowup = item.id;
    button.textContent = "Excluir";
    button.title = "Excluir follow-up (somente líder)";
    button.className = "rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2.5 text-xs font-black text-red-300 hover:bg-red-500/15 disabled:cursor-not-allowed disabled:opacity-50";
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      void deleteFollowUp(item, button);
    });
    actionArea.appendChild(button);
  }
}

export function LeaderDeleteFollowUpEnhancer() {
  useEffect(() => {
    const apply = () => enhanceRows();
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.body, { childList: true, subtree: true });
    const timer = window.setInterval(apply, 600);
    return () => {
      observer.disconnect();
      window.clearInterval(timer);
    };
  }, []);

  return null;
}
