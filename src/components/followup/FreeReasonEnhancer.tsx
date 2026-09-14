import { useEffect } from "react";
import { toast } from "sonner";
import type { FollowUpItem } from "@/lib/follow-up-types";

const FOLLOWUP_STORAGE_KEY = "casa-do-aco-followup-v7";
const CUSTOM_REASON_STORAGE_KEY = "casa-do-aco-custom-reasons-v1";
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

function readCustomReasons(): CustomReasonMap {
  try {
    const raw = window.localStorage.getItem(CUSTOM_REASON_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as CustomReasonMap) : {};
  } catch {
    return {};
  }
}

function writeCustomReasons(value: CustomReasonMap) {
  window.localStorage.setItem(CUSTOM_REASON_STORAGE_KEY, JSON.stringify(value));
}

function cleanCustomReasons() {
  const items = readItems();
  const ids = new Set(items.map((item) => item.id));
  const current = readCustomReasons();
  const next = Object.fromEntries(Object.entries(current).filter(([id]) => ids.has(id)));
  if (JSON.stringify(next) !== JSON.stringify(current)) writeCustomReasons(next);
}

function syncCustomReasonsIntoStoredItems() {
  const custom = readCustomReasons();
  if (!Object.keys(custom).length) return;

  const items = readItems();
  let changed = false;
  const patched = items.map((item) => {
    const customReason = custom[item.id];
    if (!customReason || item.reason === customReason) return item;
    changed = true;
    return { ...item, reason: customReason } as FollowUpItem;
  });

  if (changed) window.localStorage.setItem(FOLLOWUP_STORAGE_KEY, JSON.stringify(patched));
}

function patchVisibleReasons() {
  const custom = readCustomReasons();
  if (!Object.keys(custom).length) return;
  const items = readItems();

  for (const [id, reason] of Object.entries(custom)) {
    const item = items.find((row) => row.id === id);
    if (!item) continue;

    const candidates = Array.from(document.querySelectorAll("div.p-4"));
    const row = candidates.find((node) => {
      const text = node.textContent || "";
      return text.includes(item.clientName) && text.includes(item.phone);
    });
    if (!row) continue;

    const spans = Array.from(row.querySelectorAll("span"));
    const reasonSpan = spans.find((span) => PRESET_REASONS.includes(span.textContent?.trim() || "") || span.textContent?.trim() === "Sem motivo");
    if (reasonSpan && reasonSpan.textContent !== reason) reasonSpan.textContent = reason;
  }
}

function waitForCreatedItem(beforeIds: Set<string>, customReason: string, attempt = 0) {
  const created = readItems()
    .filter((item) => !beforeIds.has(item.id))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];

  if (!created) {
    if (attempt < 20) window.setTimeout(() => waitForCreatedItem(beforeIds, customReason, attempt + 1), 100);
    return;
  }

  const custom = readCustomReasons();
  custom[created.id] = customReason;
  writeCustomReasons(custom);

  const items = readItems();
  const patched = items.map((item) => item.id === created.id ? { ...item, reason: customReason } as FollowUpItem : item);
  window.localStorage.setItem(FOLLOWUP_STORAGE_KEY, JSON.stringify(patched));

  toast.success("Motivo livre salvo", { description: customReason });

  // Recarrega uma vez para o estado React nascer já com o motivo livre como valor oficial,
  // evitando que o motivo padrão (ex.: “Vai pensar”) reapareça na tela.
  window.setTimeout(() => window.location.reload(), 120);
}

function enhanceReasonForm() {
  const label = Array.from(document.querySelectorAll("p")).find(
    (node) => node.textContent?.trim() === "Motivo da não compra",
  );
  const block = label?.parentElement as HTMLDivElement | null;
  if (!block) return;

  const buttonsWrap = block.querySelector("div.mt-2.flex.flex-wrap.gap-2") as HTMLDivElement | null;
  if (!buttonsWrap) return;

  let freeButton = buttonsWrap.querySelector("[data-free-reason-button]") as HTMLButtonElement | null;
  let freeWrap = block.querySelector("[data-free-reason-wrap]") as HTMLDivElement | null;

  if (!freeButton) {
    freeButton = document.createElement("button");
    freeButton.type = "button";
    freeButton.dataset.freeReasonButton = "true";
    freeButton.textContent = "Outro / opção livre";
    freeButton.className = "rounded-xl border border-slate-800 px-3 py-2 text-xs font-bold text-slate-500";
    buttonsWrap.appendChild(freeButton);
  }

  if (!freeWrap) {
    freeWrap = document.createElement("div");
    freeWrap.dataset.freeReasonWrap = "true";
    freeWrap.className = "mt-3 hidden rounded-xl border border-blue-500/20 bg-blue-500/[.05] p-3";

    const title = document.createElement("p");
    title.className = "text-[11px] font-bold text-blue-300";
    title.textContent = "Motivo livre";

    const input = document.createElement("input");
    input.type = "text";
    input.maxLength = 120;
    input.placeholder = "Escreva o motivo da não compra";
    input.dataset.freeReasonInput = "true";
    input.className = "mt-2 h-11 w-full rounded-xl border border-slate-800 bg-[#080b10] px-3 text-sm text-white outline-none placeholder:text-slate-700 focus:border-blue-500";

    const footer = document.createElement("div");
    footer.className = "mt-2 flex items-center justify-between gap-3";

    const hint = document.createElement("span");
    hint.dataset.freeReasonHint = "true";
    hint.className = "text-[10px] text-slate-600";
    hint.textContent = "Este texto será o único motivo salvo.";

    const back = document.createElement("button");
    back.type = "button";
    back.dataset.freeReasonBack = "true";
    back.className = "text-[10px] font-bold text-blue-400";
    back.textContent = "Usar motivo pronto";

    footer.append(hint, back);
    freeWrap.append(title, input, footer);
    block.appendChild(freeWrap);
  }

  if (freeButton.dataset.bound !== "true") {
    freeButton.dataset.bound = "true";
    freeButton.addEventListener("click", () => {
      block.dataset.freeReasonActive = "true";
      Array.from(buttonsWrap.querySelectorAll("button")).forEach((button) => {
        const htmlButton = button as HTMLButtonElement;
        if (htmlButton.dataset.freeReasonButton === "true") return;
        htmlButton.style.display = "none";
        htmlButton.classList.remove("border-blue-500", "bg-blue-500/15", "text-blue-300");
      });
      freeButton!.className = "rounded-xl border border-blue-500 bg-blue-500/15 px-3 py-2 text-xs font-bold text-blue-300";
      freeWrap!.classList.remove("hidden");
      const input = freeWrap!.querySelector("[data-free-reason-input]") as HTMLInputElement | null;
      input?.focus();
    });
  }

  const back = freeWrap.querySelector("[data-free-reason-back]") as HTMLButtonElement | null;
  if (back && back.dataset.bound !== "true") {
    back.dataset.bound = "true";
    back.addEventListener("click", () => {
      block.dataset.freeReasonActive = "false";
      Array.from(buttonsWrap.querySelectorAll("button")).forEach((button) => {
        const htmlButton = button as HTMLButtonElement;
        if (htmlButton.dataset.freeReasonButton === "true") return;
        htmlButton.style.display = "";
      });
      freeButton!.className = "rounded-xl border border-slate-800 px-3 py-2 text-xs font-bold text-slate-500";
      freeWrap!.classList.add("hidden");
      const input = freeWrap!.querySelector("[data-free-reason-input]") as HTMLInputElement | null;
      if (input) input.value = "";
      const hint = freeWrap!.querySelector("[data-free-reason-hint]") as HTMLElement | null;
      if (hint) {
        hint.textContent = "Este texto será o único motivo salvo.";
        hint.className = "text-[10px] text-slate-600";
      }
    });
  }

  const formCard = block.closest("div.rounded-2xl.border.border-slate-800.bg-slate-950\/60.p-5");
  const saveButton = formCard
    ? Array.from(formCard.querySelectorAll("button")).find((button) => button.textContent?.trim() === "Salvar e colocar na agenda") as HTMLButtonElement | undefined
    : undefined;

  if (saveButton && saveButton.dataset.freeReasonBound !== "true") {
    saveButton.dataset.freeReasonBound = "true";
    saveButton.addEventListener("click", (event) => {
      if (block.dataset.freeReasonActive !== "true") return;

      const input = freeWrap!.querySelector("[data-free-reason-input]") as HTMLInputElement | null;
      const customReason = input?.value.trim() || "";
      const hint = freeWrap!.querySelector("[data-free-reason-hint]") as HTMLElement | null;

      if (!customReason) {
        event.preventDefault();
        event.stopPropagation();
        if (hint) {
          hint.textContent = "Escreva o motivo livre antes de salvar.";
          hint.className = "text-[10px] font-semibold text-red-400";
        }
        toast.error("Escreva o motivo da não compra.");
        return;
      }

      const beforeIds = new Set(readItems().map((item) => item.id));
      waitForCreatedItem(beforeIds, customReason);
    });
  }
}

export function FreeReasonEnhancer() {
  useEffect(() => {
    const apply = () => {
      cleanCustomReasons();
      syncCustomReasonsIntoStoredItems();
      enhanceReasonForm();
      patchVisibleReasons();
    };

    apply();
    const timer = window.setInterval(apply, 500);
    return () => window.clearInterval(timer);
  }, []);

  return null;
}
