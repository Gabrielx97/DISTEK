import { useEffect, useState } from "react";
import { SupabaseAuthApp } from "@/components/followup/SupabaseAuthApp";
import { FOLLOWUP_REMOTE_SYNC_EVENT } from "@/components/followup/SupabaseFollowUpSync";

export function SyncedSupabaseAuthApp() {
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const refresh = () => setRevision((value) => value + 1);
    window.addEventListener(FOLLOWUP_REMOTE_SYNC_EVENT, refresh);
    return () => window.removeEventListener(FOLLOWUP_REMOTE_SYNC_EVENT, refresh);
  }, []);

  return <SupabaseAuthApp key={revision} />;
}
