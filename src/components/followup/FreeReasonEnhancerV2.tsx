import { useEffect } from "react";
import { toast } from "sonner";
import type { FollowUpItem } from "@/lib/follow-up-types";

const FOLLOWUP_STORAGE_KEY = "casa-do-aco-followup-v7";
const CUSTOM_REASON_STORAGE_KEY = "casa-do-aco-custom-reasons-v2";
const PRESET_REASONS = ["Vai pensar", "Sem dinheiro", "Vai falar com a esposa", "Não atendeu", "Pediu desconto"];

type CustomReasonMap = Record<string, string>;

function readItems(): FollowUpItem[] {
  try {
    const raw = window.localStorage.getItem(FOLLOWUP_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as FollowUpItem[]) : [];
  } catch {
    return [];
  }
}

function writeItems(items: FollowUpItem[]) {
  window.localStorage.setItem(FOLLOWUP_STORAGE_KEY, JSON.stringify(items));
}

function readCustomReasons(): CustomReasonMap {
  try {
    const raw = window.localStorage.getItem(CUSTOM_REASON_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as CustomReasonMap) : {};
  } catch {
    return {};
  }
}

function saveCustomReason(itemId: string, reason: string) {
  const map = readCustomReasons();
  map[itemId] = reason;
  window.localStorage.setItem(CUSTOM_REASON_STORAGE_KEY, JSON.stringify(map));
}

function patchReason(itemId: string, reason: string) {
  const items = readItems();
  let changed = false;
  const next = items.map((item) => {
    if (item.id !== itemId || item.reason === reason) return item;
    changed = true;
    return { ...item, reason } as FollowUpItem;
  });
  if (changed) writeItems(next);
}

function restoreKnownCustomReasons() {
  const map = readCustomReasons();
  for (const [itemId, reason] of Object.entries(map)) patchReason(itemId, reason);
}

function patchVisibleReason(itemId: string, reason: string) {
  const item = readItems().find((row) => row.id === itemId);
  if (!item) return;

  const rows = Array.from(document.querySelectorAll("div.p-4"));
  const row = rows.find((node) => {
    const text = node.textContent || "";
    return text.includes(item.clientName) && text.includes(item.phone);
  });
  if (!row) return;

  const span = Array.from(row.querySelectorAll("span")).find((node) => {
    const text = node.textContent?.trim() || "";
    return PRESET_REASONS.includes(text) || text === "Sem motivo";
  });
  if (span) span.textContent = reason;
}

function keepReasonUntilSynced(itemId: string, reason: string) {
  const startedAt = Date.now();
  const timer = window.setInterval(() => {
    patchReason(itemId, reason);
    patchVisibleReason(itemId, reason);
    if (Date.now() - startedAt < 3400) return;
    window.clearInterval(timer);
    patchReason(itemId, reason);
    window.location.reload();
  }, 150);
}

function waitForCreatedItem(beforeIds: Set<string>, reason: string, attempt = 0) {
  const created = readItems()
    .filter((item) => !beforeIds.has(item.id))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];

  if (!created) {
    if (attempt < 40) window.setTimeout(() => waitForCreatedItem(beforeIds, reason, attempt + 1), 100);
    return;
  }

  saveCustomReason(created.id, reason);
  patchReason(created.id, reason);
  patchVisibleReason(created.id, reason);
  toast.success("Motivo livre salvo", { description: reason });
  keepReasonUntilSynced(created.id, reason);
}

function clearPresetVisualState(buttonsWrap: HTMLDivElement) {
  Array.from(buttonsWrap.querySelectorAll("button")).forEach((button) => {
    const element = button as HTMLButtonElement;
    if (element.dataset.freeReasonButton === "true") return;
    element.classList.remove("border-blue-500", "bg-blue-500/15", "text-blue-300");
    element.classList.add("border-slate-800", "text-slate-500");
    element.setAttribute("aria-pressed", "false");
  });
}

function enhanceReasonForm() {
  const title = Array.from(document.querySelectorAll("p")).find(
    (node) => node.textContent?.trim() === "Motivo da não compra",
  );
  const block = title?.parentElement as HTMLDivElement | null;
  if (!block) return;

  const buttonsWrap = block.querySelector("div.mt-2.flex.flex-wrap.gap-2") as HTMLDivElement | null;
  if (!buttonsWrap) return;

  let freeButton = buttonsWrap.querySelector("[data-free-reason-v2]") as HTMLButtonElement | null;
  let freeWrap = block.querySelector("[data-free-reason-wrap-v2]") as HTMLDivElement | null;

  if (!freeButton) {
    freeButton = document.createElement("button");
    freeButton.type = "button";
    freeButton.dataset.freeReasonV2 = "true";
    freeButton.dataset.freeReasonButton = "true";
    freeButton.textContent = "Outro / opção livre";
    freeButton.className = "rounded-xl border border-slate-800 px-3 py-2 text-xs font-bold text-slate-500";
    buttonsWrap.appendChild(freeButton);
  }

  if (!freeWrap) {
    freeWrap = document.createElement("div");
    freeWrap.dataset.freeReasonWrapV2 = "true";
    freeWrap.className = "mt-3 hidden rounded-xl border border-blue-500/20 bg-blue-500/[.05] p-3";
    freeWrap.innerHTML = `
      <p class="text-[11px] font-bold text-blue-300">Motivo livre</p>
      <input data-free-reason-input-v2="true" maxlength="120" placeholder="Escreva o motivo da não compra" class="mt-2 h-11 w-full rounded-xl border border-slate-800 bg-[#080b10] px-3 text-sm text-white outline-none placeholder:text-slate-700 focus:border-blue-500" />
      <div class="mt-2 flex items-center justify-between gap-3">
        <span data-free-reason-hint-v2="true" class="text-[10px] text-slate-600">Este texto substitui totalmente o motivo pronto.</span>
        <button type="button" data-free-reason-back-v2="true" class="text-[10px] font-bold text-blue-400">Usar motivo pronto</button>
      </div>`;
    block.appendChild(freeWrap);
  }

  if (freeButton.dataset.bound !== "true") {
    freeButton.dataset.bound = "true";
    freeButton.addEventListener("click", () => {
      block.dataset.freeReasonActiveV2 = "true";
      clearPresetVisualState(buttonsWrap);
      Array.from(buttonsWrap.querySelectorAll("button")).forEach((button) => {
        const element = button as HTMLButtonElement;
        if (element.dataset.freeReasonButton !== "true") element.style.display = "none";
      });
      freeButton!.className = "rounded-xl border border-blue-500 bg-blue-500/15 px-3 py-2 text-xs font-bold text-blue-300";
      freeWrap!.classList.remove("hidden");
      (freeWrap!.querySelector("[data-free-reason-input-v2]") as HTMLInputElement | null)?.focus();
    });
  }

  const backButton = freeWrap.querySelector("[data-free-reason-back-v2]") as HTMLButtonElement | null;
  if (backButton && backButton.dataset.bound !== "true") {
    backButton.dataset.bound = "true";
    backButton.addEventListener("click", () => {
      block.dataset.freeReasonActiveV2 = "false";
      Array.from(buttonsWrap.querySelectorAll("button")).forEach((button) => {
        const element = button as HTMLButtonElement;
        if (element.dataset.freeReasonButton !== "true") element.style.display = "";
      });
      freeButton!.className = "rounded-xl border border-slate-800 px-3 py-2 text-xs font-bold text-slate-500";
      freeWrap!.classList.add("hidden");
      const input = freeWrap!.querySelector("[data-free-reason-input-v2]") as HTMLInputElement | null;
      if (input) input.value = "";
    });
  }

  const formCard = block.closest("div.rounded-2xl.border.border-slate-800.bg-slate-950\\/60.p-5");
  const saveButton = formCard
    ? Array.from(formCard.querySelectorAll("button")).find((button) => button.textContent?.trim() === "Salvar e colocar na agenda") as HTMLButtonElement | undefined
    : undefined;

  if (saveButton && saveButton.dataset.freeReasonV2Bound !== "true") {
    saveButton.dataset.freeReasonV2Bound = "true";
    saveButton.addEventListener("click", (event) => {
      if (block.dataset.freeReasonActiveV2 !== "true") return;
      const input = freeWrap!.querySelector("[data-free-reason-input-v2]") as HTMLInputElement | null;
      const reason = input?.value.trim() || "";
      const hint = freeWrap!.querySelector("[data-free-reason-hint-v2]") as HTMLElement | null;

      if (!reason) {
        event.preventDefault();
        event.stopPropagation();
        if (hint) {
          hint.textContent = "Escreva o motivo livre antes de salvar.";
          hint.className = "text-[10px] font-semibold text-red-400";
        }
        toast.error("Escreva o motivo da não compra.");
        return;
      }

      clearPresetVisualState(buttonsWrap);
      const beforeIds = new Set(readItems().map((item) => item.id));
      waitForCreatedItem(beforeIds, reason);
    });
  }
}

export function FreeReasonEnhancerV2() {
  useEffect(() => {
    const apply = () => {
      restoreKnownCustomReasons();
      enhanceReasonForm();
    };
    apply();
    const timer = window.setInterval(apply, 250);
    return () => window.clearInterval(timer);
  }, []);

  return null;
}
