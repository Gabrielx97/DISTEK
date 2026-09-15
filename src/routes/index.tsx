import { createFileRoute } from "@tanstack/react-router";
import { SupabaseAuthApp } from "@/components/followup/SupabaseAuthApp";
import { ConditionalFreeReasonEnhancer } from "@/components/followup/ConditionalFreeReasonEnhancer";
import { LegacyLeaderNoticeHider } from "@/components/followup/LegacyLeaderNoticeHider";
import { RemoteSyncReload } from "@/components/followup/RemoteSyncReload";
import { SellerBudgetImportEnhancer } from "@/components/followup/SellerBudgetImportEnhancer";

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
      <SellerBudgetImportEnhancer />
    </>
  );
}
