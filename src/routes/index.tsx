import { createFileRoute } from "@tanstack/react-router";
import { SupabaseAuthApp } from "@/components/followup/SupabaseAuthApp";
import { ConditionalFreeReasonEnhancer } from "@/components/followup/ConditionalFreeReasonEnhancer";
import { LegacyLeaderNoticeHider } from "@/components/followup/LegacyLeaderNoticeHider";
import { RemoteSyncReload } from "@/components/followup/RemoteSyncReload";

export const Route = createFileRoute("/")({
  component: FollowUpPage,
});

function FollowUpPage() {
  return (
    <>
      <SupabaseAuthApp />
      <ConditionalFreeReasonEnhancer />
      <LegacyLeaderNoticeHider />
      <RemoteSyncReload />
    </>
  );
}
