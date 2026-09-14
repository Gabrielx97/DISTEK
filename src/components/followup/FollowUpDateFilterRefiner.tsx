import { useEffect } from "react";

function setNativeValue(input: HTMLInputElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  descriptor?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

export function FollowUpDateFilterRefiner() {
  useEffect(() => {
    let customWrap: HTMLDivElement | null = null;
    let customInput: HTMLInputElement | null = null;

    const apply = () => {
      const heading = Array.from(document.querySelectorAll("h1")).find(
        (node) => node.textContent?.trim() === "Central de follow-ups",
      );

      if (!heading) {
        customWrap?.remove();
        customWrap = null;
        customInput = null;
        return;
      }

      const root = heading.closest("div.space-y-5");
      if (!root) return;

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

      const originalDateInput = Array.from(root.querySelectorAll('input[type="date"]')).find((input) => {
        const parentText = input.parentElement?.textContent ?? "";
        return parentText.includes("Mostrar follow-ups de:");
      }) as HTMLInputElement | undefined;

      if (originalDateInput?.parentElement) {
        originalDateInput.parentElement.style.display = "none";
      }

      if (!customWrap || !document.body.contains(customWrap)) {
        customWrap = document.createElement("div");
        customWrap.dataset.followupDateFilter = "true";
        customWrap.className =
          "flex h-10 items-center gap-2 rounded-xl border border-slate-800 bg-slate-950 px-3";

        const label = document.createElement("span");
        label.textContent = "📅";
        label.className = "text-sm";

        customInput = document.createElement("input");
        customInput.type = "date";
        customInput.title = "Filtrar por uma data personalizada";
        customInput.className =
          "h-8 w-[145px] bg-transparent text-xs text-slate-300 outline-none [color-scheme:dark]";

        customInput.addEventListener("change", () => {
          if (!customInput?.value) return;

          const currentDateButton = Array.from(root.querySelectorAll("button")).find(
            (button) => button.textContent?.trim() === "Data específica",
          ) as HTMLButtonElement | undefined;

          currentDateButton?.click();

          window.setTimeout(() => {
            const realInput = Array.from(root.querySelectorAll('input[type="date"]')).find((input) => {
              if (input === customInput) return false;
              const parentText = input.parentElement?.textContent ?? "";
              return parentText.includes("Mostrar follow-ups de:");
            }) as HTMLInputElement | undefined;

            if (realInput) setNativeValue(realInput, customInput!.value);
          }, 0);
        });

        customWrap.append(label, customInput);
        toolsRow.appendChild(customWrap);
      }

      if (customInput && originalDateInput && document.activeElement !== customInput) {
        customInput.value = originalDateInput.value;
      }
    };

    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true });

    return () => {
      observer.disconnect();
      customWrap?.remove();
    };
  }, []);

  return null;
}
