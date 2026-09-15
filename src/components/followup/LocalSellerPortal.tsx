import { useEffect, useState } from "react";
import { LogOut, ShieldCheck } from "lucide-react";
import { FollowUpSystemApp } from "@/components/followup/FollowUpSystemApp";

const SELLER_STORAGE_KEY = "casa-do-aco-sellers-v1";

type SellerIdentity = {
  id: string;
  name: string;
  email: string;
};

function applySellerAccessView(root: HTMLElement, seller: SellerIdentity) {
  const blockedLabels = new Set(["Ranking", "Configurações", "Ver como vendedor"]);

  root.querySelectorAll<HTMLElement>("button").forEach((button) => {
    const label = button.textContent?.trim() ?? "";
    if (blockedLabels.has(label)) button.style.display = "none";
  });

  root.querySelectorAll<HTMLElement>("p").forEach((paragraph) => {
    const text = paragraph.textContent?.trim();
    if (text === "Modo Líder") paragraph.textContent = seller.name;
    if (text === "Gestão comercial") paragraph.textContent = "Vendedor";
  });
}

export function LocalSellerPortal({ seller, onLogout }: { seller: SellerIdentity; onLogout: () => void }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const sellerRecord = [{ id: seller.id, name: seller.name, createdAt: new Date().toISOString() }];
    window.localStorage.setItem(SELLER_STORAGE_KEY, JSON.stringify(sellerRecord));
    setReady(true);
  }, [seller.id, seller.name]);

  useEffect(() => {
    if (!ready) return;
    const root = document.querySelector<HTMLElement>("[data-seller-parity-root='true']");
    if (!root) return;

    const apply = () => applySellerAccessView(root, seller);
    apply();

    const observer = new MutationObserver(apply);
    observer.observe(root, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [ready, seller]);

  if (!ready) {
    return <div className="grid min-h-screen place-items-center bg-[#05070a] text-sm font-bold text-slate-400">Preparando seu painel…</div>;
  }

  return (
    <div data-seller-parity-root="true" data-seller-portal="true" className="min-h-screen bg-[#05070a]">
      <div className="border-b border-blue-500/10 bg-[#070a10] text-slate-200">
        <div className="mx-auto flex min-h-12 max-w-[1500px] items-center gap-3 px-4 lg:px-7">
          <ShieldCheck className="h-4 w-4 text-blue-400" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold text-white">Sessão do vendedor • {seller.name}</p>
            <p className="truncate text-[10px] text-slate-600">{seller.email}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex h-9 items-center gap-2 rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs font-bold text-slate-400"
          >
            <LogOut className="h-4 w-4" />
            Sair
          </button>
        </div>
      </div>
      <FollowUpSystemApp />
    </div>
  );
}
