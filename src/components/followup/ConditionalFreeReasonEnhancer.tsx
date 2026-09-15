import { FreeReasonEnhancer } from "@/components/followup/FreeReasonEnhancer";

const AUTH_KEY = "casa-do-aco-local-auth-v1";
const SESSION_KEY = "casa-do-aco-local-session-v1";

type StoredAccount = {
  id: string;
  role: "leader" | "seller";
  status: "pending" | "approved" | "rejected";
};

export function ConditionalFreeReasonEnhancer() {
  if (typeof window !== "undefined") {
    try {
      const sessionId = window.localStorage.getItem(SESSION_KEY);
      const raw = window.localStorage.getItem(AUTH_KEY);
      const accounts = raw ? (JSON.parse(raw) as StoredAccount[]) : [];
      const account = accounts.find((row) => row.id === sessionId);
      if (account?.role === "seller" && account.status === "approved") return null;
    } catch {
      // If local auth data is unreadable, keep the leader enhancer available.
    }
  }

  return <FreeReasonEnhancer />;
}
