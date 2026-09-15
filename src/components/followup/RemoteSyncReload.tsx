import { useEffect } from "react";
import { FOLLOWUP_REMOTE_SYNC_EVENT } from "@/components/followup/SupabaseFollowUpSync";

export function RemoteSyncReload() {
  useEffect(() => {
    const reload = () => window.location.reload();
    window.addEventListener(FOLLOWUP_REMOTE_SYNC_EVENT, reload);
    return () => window.removeEventListener(FOLLOWUP_REMOTE_SYNC_EVENT, reload);
  }, []);
  return null;
}
