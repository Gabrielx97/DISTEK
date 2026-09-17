import { useEffect } from "react";

export function FollowUpAllFilterEnhancer() {
  useEffect(() => {
    const handled = new WeakSet<Element>();

    const apply = () => {
      const heading = Array.from(document.querySelectorAll("h1")).find(
        (node) => node.textContent?.trim() === "Central de follow-ups",
      );
      if (!heading || handled.has(heading)) return;
      handled.add(heading);

      window.setTimeout(() => {
        const container = heading.closest("div.space-y-5") ?? heading.parentElement?.parentElement;
        if (!container) return;
        const allButton = Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find(
          (button) => button.textContent?.trim() === "Todos",
        );
        allButton?.click();
      }, 60);
    };

    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  return null;
}
