import { useEffect } from "react";

function setNativeValue(input: HTMLInputElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  descriptor?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function dateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function rowDateKey(row: HTMLElement): string | null {
  const texts = Array.from(row.querySelectorAll("p")).map((node) => node.textContent?.trim() || "");
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  if (texts.includes("Hoje")) return dateKey(today);
  if (texts.includes("Amanhã")) return dateKey(tomorrow);

  const formatted = texts.find((text) => /^\d{2}\/\d{2}\/\d{4}$/.test(text));
  if (!formatted) return null;
  const [day, month, year] = formatted.split("/");
  return `${year}-${month}-${day}`;
}

export function FollowUpDateFilterRefiner() {
  useEffect(() => {
    let customWrap: HTMLDivElement | null = null;
    let customInput: HTMLInputElement | null = null;
    let periodWrap: HTMLDivElement | null = null;
    let periodPanel: HTMLDivElement | null = null;
    let startInput: HTMLInputElement | null = null;
    let endInput: HTMLInputElement | null = null;
    let countLabel: HTMLSpanElement | null = null;
    let rangeActive = false;

    const getRoot = () => {
      const heading = Array.from(document.querySelectorAll("h1")).find(
        (node) => node.textContent?.trim() === "Central de follow-ups",
      );
      return heading?.closest("div.space-y-5") as HTMLDivElement | null;
    };

    const resetRowVisibility = (root: HTMLElement) => {
      root.querySelectorAll<HTMLElement>("div.divide-y.divide-slate-900 > div.p-4").forEach((row) => {
        row.style.display = "";
      });
    };

    const applyRangeFilter = () => {
      if (!rangeActive || !startInput?.value || !endInput?.value) return;
      const root = getRoot();
      if (!root) return;

      let visible = 0;
      const rows = root.querySelectorAll<HTMLElement>("div.divide-y.divide-slate-900 > div.p-4");
      rows.forEach((row) => {
        const scheduled = rowDateKey(row);
        const show = !!scheduled && scheduled >= startInput!.value && scheduled <= endInput!.value;
        row.style.display = show ? "" : "none";
        if (show) visible += 1;
      });

      if (countLabel) countLabel.textContent = `${visible} no período`;
    };

    const activatePeriod = () => {
      if (!startInput?.value || !endInput?.value) return;
      if (endInput.value < startInput.value) {
        endInput.setCustomValidity("A data final deve ser igual ou posterior à inicial.");
        endInput.reportValidity();
        return;
      }
      endInput.setCustomValidity("");
      const root = getRoot();
      if (!root) return;

      rangeActive = true;
      const allButton = Array.from(root.querySelectorAll("button")).find(
        (button) => button.textContent?.trim() === "Todos",
      ) as HTMLButtonElement | undefined;
      allButton?.click();
      window.setTimeout(applyRangeFilter, 20);
    };

    const clearPeriod = () => {
      rangeActive = false;
      const root = getRoot();
      if (root) resetRowVisibility(root);
      if (countLabel) countLabel.textContent = "";
      if (periodPanel) periodPanel.style.display = "none";
    };

    const apply = () => {
      const root = getRoot();

      if (!root) {
        customWrap?.remove();
        periodWrap?.remove();
        customWrap = null;
        customInput = null;
        periodWrap = null;
        periodPanel = null;
        startInput = null;
        endInput = null;
        countLabel = null;
        return;
      }

      const dateButton = Array.from(root.querySelectorAll("button")).find(
        (button) => button.textContent?.trim() === "Data específica",
      ) as HTMLButtonElement | undefined;
      if (dateButton) dateButton.style.display = "none";

      const searchInput = root.querySelector(
        'input[placeholder="Buscar cliente, telefone ou vendedor"]',
      ) as HTMLInputElement | null;
      if (!searchInput) return;

      const searchBox = searchInput.parentElement;
      const toolsRow = searchBox?.parentElement;
      if (!searchBox || !toolsRow) return;
      toolsRow.classList.add("flex-wrap");

      const originalDateInput = Array.from(root.querySelectorAll('input[type="date"]')).find((input) => {
        const parentText = input.parentElement?.textContent ?? "";
        return parentText.includes("Mostrar follow-ups de:");
      }) as HTMLInputElement | undefined;
      if (originalDateInput?.parentElement) originalDateInput.parentElement.style.display = "none";

      if (!customWrap || !document.body.contains(customWrap)) {
        customWrap = document.createElement("div");
        customWrap.dataset.followupDateFilter = "true";
        customWrap.className = "flex h-10 items-center gap-2 rounded-xl border border-slate-800 bg-slate-950 px-3";

        const label = document.createElement("span");
        label.textContent = "📅";
        label.className = "text-sm";

        customInput = document.createElement("input");
        customInput.type = "date";
        customInput.title = "Filtrar por uma data personalizada";
        customInput.className = "h-8 w-[145px] bg-transparent text-xs text-slate-300 outline-none [color-scheme:dark]";

        customInput.addEventListener("change", () => {
          if (!customInput?.value) return;
          rangeActive = false;
          resetRowVisibility(root);

          const currentDateButton = Array.from(root.querySelectorAll("button")).find(
            (button) => button.textContent?.trim() === "Data específica",
          ) as HTMLButtonElement | undefined;
          currentDateButton?.click();

          window.setTimeout(() => {
            const realInput = Array.from(root.querySelectorAll('input[type="date"]')).find((input) => {
              if (input === customInput || input === startInput || input === endInput) return false;
              const parentText = input.parentElement?.textContent ?? "";
              return parentText.includes("Mostrar follow-ups de:");
            }) as HTMLInputElement | undefined;
            if (realInput) setNativeValue(realInput, customInput!.value);
          }, 0);
        });

        customWrap.append(label, customInput);
        toolsRow.appendChild(customWrap);
      }

      if (!periodWrap || !document.body.contains(periodWrap)) {
        periodWrap = document.createElement("div");
        periodWrap.className = "relative";
        periodWrap.dataset.followupPeriodFilter = "true";

        const periodButton = document.createElement("button");
        periodButton.type = "button";
        periodButton.className = "h-10 rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs font-semibold text-slate-400 hover:border-blue-500/50 hover:text-blue-300";
        periodButton.textContent = "Período";

        periodPanel = document.createElement("div");
        periodPanel.className = "absolute right-0 top-12 z-50 w-[340px] rounded-2xl border border-slate-700 bg-[#080b10] p-4 shadow-2xl";
        periodPanel.style.display = "none";

        const title = document.createElement("p");
        title.className = "text-xs font-bold text-white";
        title.textContent = "Filtrar por período";

        const description = document.createElement("p");
        description.className = "mt-1 text-[10px] text-slate-500";
        description.textContent = "Ex.: 01/09 até 30/09. Usa a data agendada do follow-up.";

        const fields = document.createElement("div");
        fields.className = "mt-3 grid grid-cols-2 gap-2";

        const startLabel = document.createElement("label");
        startLabel.className = "space-y-1";
        const startText = document.createElement("span");
        startText.className = "text-[10px] font-semibold text-slate-500";
        startText.textContent = "De";
        startInput = document.createElement("input");
        startInput.type = "date";
        startInput.className = "h-9 w-full rounded-lg border border-slate-800 bg-slate-950 px-2 text-xs text-white [color-scheme:dark]";

        const endLabel = document.createElement("label");
        endLabel.className = "space-y-1";
        const endText = document.createElement("span");
        endText.className = "text-[10px] font-semibold text-slate-500";
        endText.textContent = "Até";
        endInput = document.createElement("input");
        endInput.type = "date";
        endInput.className = "h-9 w-full rounded-lg border border-slate-800 bg-slate-950 px-2 text-xs text-white [color-scheme:dark]";

        const now = new Date();
        startInput.value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
        const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);
        endInput.value = dateKey(lastDay);

        startLabel.append(startText, startInput);
        endLabel.append(endText, endInput);
        fields.append(startLabel, endLabel);

        const footer = document.createElement("div");
        footer.className = "mt-3 flex items-center justify-between gap-2";
        countLabel = document.createElement("span");
        countLabel.className = "text-[10px] font-semibold text-slate-500";

        const actions = document.createElement("div");
        actions.className = "flex gap-2";
        const clearButton = document.createElement("button");
        clearButton.type = "button";
        clearButton.className = "rounded-lg border border-slate-700 px-3 py-2 text-[10px] font-bold text-slate-400";
        clearButton.textContent = "Limpar";
        clearButton.addEventListener("click", clearPeriod);

        const applyButton = document.createElement("button");
        applyButton.type = "button";
        applyButton.className = "rounded-lg bg-blue-600 px-3 py-2 text-[10px] font-bold text-white";
        applyButton.textContent = "Aplicar";
        applyButton.addEventListener("click", activatePeriod);

        actions.append(clearButton, applyButton);
        footer.append(countLabel, actions);
        periodPanel.append(title, description, fields, footer);
        periodWrap.append(periodButton, periodPanel);
        toolsRow.appendChild(periodWrap);

        periodButton.addEventListener("click", () => {
          if (!periodPanel) return;
          periodPanel.style.display = periodPanel.style.display === "none" ? "block" : "none";
        });
      }

      if (customInput && originalDateInput && document.activeElement !== customInput && !rangeActive) {
        customInput.value = originalDateInput.value;
      }

      if (rangeActive) window.setTimeout(applyRangeFilter, 0);
    };

    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      customWrap?.remove();
      periodWrap?.remove();
    };
  }, []);

  return null;
}
