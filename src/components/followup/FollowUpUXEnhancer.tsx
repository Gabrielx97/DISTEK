import { useEffect } from "react";
import { toDateKey, type FollowUpItem } from "@/lib/follow-up-types";

const FOLLOWUP_STORAGE_KEY = "casa-do-aco-followup-v5";
const NOTES_STORAGE_KEY = "casa-do-aco-followup-notes-v1";

type NotesMap = Record<string, string>;

function readItems(): FollowUpItem[] {
  try {
    const raw = window.localStorage.getItem(FOLLOWUP_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as FollowUpItem[]) : [];
  } catch {
    return [];
  }
}

function readNotes(): NotesMap {
  try {
    const raw = window.localStorage.getItem(NOTES_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as NotesMap) : {};
  } catch {
    return {};
  }
}

function normalizePhone(value: string) {
  return value.replace(/\D/g, "");
}

function selectedSeller(): string | undefined {
  const previewBanner = Array.from(document.querySelectorAll("strong")).find(
    (node) => node.textContent?.trim() === "PRÉVIA DO VENDEDOR",
  );
  if (!previewBanner) return undefined;
  const select = document.querySelector("header select") as HTMLSelectElement | null;
  return select?.value;
}

function newestMatchingItem(clientName: string, phone: string, seller?: string): FollowUpItem | undefined {
  const phoneDigits = normalizePhone(phone);
  return readItems()
    .filter((item) => normalizePhone(item.phone) === phoneDigits)
    .filter((item) => !seller || item.sellerName === seller)
    .filter((item) => !clientName || item.clientName.trim().toLowerCase() === clientName.trim().toLowerCase())
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];
}

function storeObservation(itemId: string, note: string) {
  const notes = readNotes();
  if (note) notes[itemId] = note;
  else delete notes[itemId];
  window.localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(notes));

  try {
    const items = readItems();
    const patched = items.map((item) => item.id === itemId ? { ...item, notes: note || undefined } : item);
    window.localStorage.setItem(FOLLOWUP_STORAGE_KEY, JSON.stringify(patched));
  } catch {
    // The separate note store remains the source of truth if item patching fails.
  }
}

function makeObservationField(saveButton: HTMLButtonElement, sellerMode: boolean) {
  const existing = saveButton.parentElement?.querySelector("[data-followup-observation-field]");
  if (existing) return;

  const wrap = document.createElement("label");
  wrap.dataset.followupObservationField = "true";
  wrap.className = "mt-5 block space-y-1.5";

  const title = document.createElement("span");
  title.className = "text-[11px] font-semibold text-slate-500";
  title.textContent = "Observação";

  const hint = document.createElement("span");
  hint.className = "ml-2 text-[10px] font-normal text-slate-600";
  hint.textContent = "opcional — escreva qualquer detalhe do cliente";
  title.appendChild(hint);

  const textarea = document.createElement("textarea");
  textarea.rows = 3;
  textarea.maxLength = 500;
  textarea.placeholder = "Ex.: cliente está esperando o pedreiro confirmar a medida; ligar depois das 15h.";
  textarea.className = "w-full resize-none rounded-xl border border-slate-800 bg-[#080b10] px-3 py-2.5 text-sm text-white outline-none placeholder:text-slate-700 focus:border-blue-500";

  wrap.append(title, textarea);
  saveButton.parentElement?.insertBefore(wrap, saveButton);

  saveButton.addEventListener("click", () => {
    const beforeIds = new Set(readItems().map((item) => item.id));
    const note = textarea.value.trim();
    const sellerAtClick = sellerMode ? selectedSeller() : undefined;

    window.setTimeout(() => {
      const created = readItems()
        .filter((item) => !beforeIds.has(item.id))
        .filter((item) => !sellerAtClick || item.sellerName === sellerAtClick)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];
      if (!created) return;
      storeObservation(created.id, note);
      textarea.value = "";
    }, 180);
  });
}

function injectObservationFields() {
  const leaderSave = Array.from(document.querySelectorAll("button")).find(
    (button) => button.textContent?.trim() === "Salvar e colocar na agenda",
  ) as HTMLButtonElement | undefined;
  if (leaderSave) makeObservationField(leaderSave, false);

  const sellerSave = Array.from(document.querySelectorAll("button")).find(
    (button) => button.textContent?.trim() === "Salvar na minha agenda",
  ) as HTMLButtonElement | undefined;
  if (sellerSave) makeObservationField(sellerSave, true);
}

function injectVisibleObservations() {
  const notes = readNotes();
  const seller = selectedSeller();
  const phoneRegex = /\(\d{2}\)\s*\d{4,5}-\d{4}/;

  document.querySelectorAll("div.p-4").forEach((node) => {
    const row = node as HTMLDivElement;
    const text = row.textContent || "";
    const phoneMatch = text.match(phoneRegex);
    if (!phoneMatch) return;

    const nameNode = row.querySelector("p.font-bold, p.text-sm.font-bold") as HTMLElement | null;
    const clientName = nameNode?.textContent?.trim() || "";
    const item = newestMatchingItem(clientName, phoneMatch[0], seller);
    if (!item) return;

    const note = notes[item.id] ?? item.notes ?? "";
    let noteBox = row.querySelector("[data-followup-visible-note]") as HTMLDivElement | null;

    if (!note) {
      noteBox?.remove();
      return;
    }

    if (!noteBox) {
      noteBox = document.createElement("div");
      noteBox.dataset.followupVisibleNote = "true";
      noteBox.className = "mt-3 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2 text-[11px] leading-relaxed text-slate-400";
      const firstBlock = row.firstElementChild;
      if (firstBlock) firstBlock.insertAdjacentElement("afterend", noteBox);
      else row.appendChild(noteBox);
    }
    const nextText = `Obs.: ${note}`;
    if (noteBox.textContent !== nextText) noteBox.textContent = nextText;
  });
}

function sellerOverdueCount() {
  const seller = selectedSeller();
  if (!seller) return 0;
  const today = toDateKey(new Date());
  return readItems().filter(
    (item) => item.sellerName === seller && ["pending", "rescheduled"].includes(item.status) && !!item.scheduledDate && item.scheduledDate < today,
  ).length;
}

function injectSellerOverdueCard() {
  const heading = Array.from(document.querySelectorAll("h1")).find(
    (node) => node.textContent?.trim() === "Sua fila de hoje.",
  );
  const root = heading?.closest("div.space-y-6");
  if (!root) return;

  const metricSection = Array.from(root.querySelectorAll("section")).find(
    (section) => section.textContent?.includes("Para fazer hoje") && section.textContent?.includes("Quentes"),
  ) as HTMLElement | undefined;
  if (!metricSection) return;

  if (metricSection.classList.contains("xl:grid-cols-4")) {
    metricSection.classList.remove("xl:grid-cols-4");
    metricSection.classList.add("xl:grid-cols-5");
  }

  let card = metricSection.querySelector("[data-seller-overdue-card]") as HTMLDivElement | null;
  if (!card) {
    card = document.createElement("div");
    card.dataset.sellerOverdueCard = "true";
    card.className = "rounded-2xl border border-red-500/20 bg-red-500/[.04] p-4";
    card.innerHTML = `<div class="flex items-start justify-between gap-3"><div><p class="text-xs text-slate-500">Atrasados</p><p data-overdue-value class="mt-2 text-2xl font-black text-red-300">0</p><p class="mt-1 text-[10px] text-slate-600">precisam de ação imediata</p></div><span class="grid h-9 w-9 place-items-center rounded-xl border border-red-500/20 bg-red-500/10 text-sm font-black text-red-300">!</span></div>`;
    metricSection.insertBefore(card, metricSection.children[1] ?? null);
  }

  const value = card.querySelector("[data-overdue-value]");
  const countText = String(sellerOverdueCount());
  if (value && value.textContent !== countText) value.textContent = countText;
}

let overdueFilterActive = false;
let programmaticFilterClick = false;

function applyOverdueVisibility(root: Element) {
  const list = root.querySelector("div.divide-y.divide-slate-900");
  if (!list) return;
  Array.from(list.children).forEach((child) => {
    const element = child as HTMLElement;
    const nextDisplay = overdueFilterActive && !element.textContent?.includes("ATRASADO") ? "none" : "";
    if (element.style.display !== nextDisplay) element.style.display = nextDisplay;
  });
}

function injectSellerOverdueFilter() {
  const heading = Array.from(document.querySelectorAll("h1")).find(
    (node) => node.textContent?.trim() === "Meus follow-ups",
  );
  const root = heading?.closest("div.space-y-5");
  if (!root) {
    overdueFilterActive = false;
    return;
  }

  const todayButton = Array.from(root.querySelectorAll("button")).find(
    (button) => button.textContent?.trim().toLowerCase() === "hoje",
  ) as HTMLButtonElement | undefined;
  const buttonsWrap = todayButton?.parentElement;
  if (!todayButton || !buttonsWrap) return;

  let overdueButton = buttonsWrap.querySelector("[data-seller-overdue-filter]") as HTMLButtonElement | null;
  if (!overdueButton) {
    overdueButton = document.createElement("button");
    overdueButton.dataset.sellerOverdueFilter = "true";
    overdueButton.className = "rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-bold text-slate-500";
    buttonsWrap.insertBefore(overdueButton, buttonsWrap.children[2] ?? null);

    overdueButton.addEventListener("click", () => {
      overdueFilterActive = true;
      const activeButton = Array.from(buttonsWrap.querySelectorAll("button")).find(
        (button) => button.textContent?.trim().toLowerCase() === "ativos",
      ) as HTMLButtonElement | undefined;
      if (activeButton) {
        programmaticFilterClick = true;
        activeButton.click();
        window.setTimeout(() => {
          programmaticFilterClick = false;
          applyOverdueVisibility(root);
        }, 0);
      } else {
        applyOverdueVisibility(root);
      }
    });
  }

  const label = `Atrasados (${sellerOverdueCount()})`;
  if (overdueButton.textContent !== label) overdueButton.textContent = label;
  const nextClass = overdueFilterActive
    ? "rounded-xl border border-red-500 bg-red-500/15 px-3 py-2 text-xs font-bold text-red-300"
    : "rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-bold text-slate-500";
  if (overdueButton.className !== nextClass) overdueButton.className = nextClass;

  buttonsWrap.querySelectorAll("button:not([data-seller-overdue-filter])").forEach((button) => {
    const htmlButton = button as HTMLButtonElement & { dataset: DOMStringMap & { overdueResetBound?: string } };
    if (htmlButton.dataset.overdueResetBound) return;
    htmlButton.dataset.overdueResetBound = "true";
    htmlButton.addEventListener("click", () => {
      if (programmaticFilterClick) return;
      overdueFilterActive = false;
      window.setTimeout(() => applyOverdueVisibility(root), 0);
    });
  });

  applyOverdueVisibility(root);
}

export function FollowUpUXEnhancer() {
  useEffect(() => {
    const apply = () => {
      injectObservationFields();
      injectVisibleObservations();
      injectSellerOverdueCard();
      injectSellerOverdueFilter();
    };

    apply();

    // Do not observe our own DOM writes: the previous MutationObserver recursively
    // retriggered itself and could lock the seller preview while changing tabs.
    const timer = window.setInterval(apply, 600);
    const onStorage = () => apply();
    window.addEventListener("storage", onStorage);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  return null;
}
