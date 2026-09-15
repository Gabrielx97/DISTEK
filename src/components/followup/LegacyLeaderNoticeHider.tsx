import { useEffect } from "react";

const OBSOLETE_NOTICE = "Este navegador já possui o antigo acesso de líder. Cadastre ou entre com sua conta do Supabase; na próxima tela você poderá ativar o perfil de líder.";

export function LegacyLeaderNoticeHider() {
  useEffect(() => {
    const removeNotice = () => {
      const target = Array.from(document.querySelectorAll("div")).find(
        (element) => element.textContent?.trim() === OBSOLETE_NOTICE,
      );
      target?.remove();
    };

    removeNotice();
    const observer = new MutationObserver(removeNotice);
    observer.observe(document.body, { childList: true, subtree: true });

    return () => observer.disconnect();
  }, []);

  return null;
}
