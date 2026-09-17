import { createFileRoute } from "@tanstack/react-router";
import { SyncedSupabaseAuthApp } from "@/components/followup/SyncedSupabaseAuthApp";
import { ConditionalFreeReasonEnhancer } from "@/components/followup/ConditionalFreeReasonEnhancer";
import { LegacyLeaderNoticeHider } from "@/components/followup/LegacyLeaderNoticeHider";
import { SellerBudgetImportEnhancer } from "@/components/followup/SellerBudgetImportEnhancer";
import { LeaderDeleteFollowUpEnhancer } from "@/components/followup/LeaderDeleteFollowUpEnhancer";
import { FollowUpAllFilterEnhancer } from "@/components/followup/FollowUpAllFilterEnhancer";
import { ImmediateFollowUpInsertSync } from "@/components/followup/ImmediateFollowUpInsertSync";

export const Route = createFileRoute("/")({
  component: FollowUpPage,
});

function FollowUpPage() {
  return (
    <>
      <SyncedSupabaseAuthApp />
      <ImmediateFollowUpInsertSync />
      <ConditionalFreeReasonEnhancer />
      <LegacyLeaderNoticeHider />
      <SellerBudgetImportEnhancer />
      <LeaderDeleteFollowUpEnhancer />
      <FollowUpAllFilterEnhancer />
    </>
  );
}
