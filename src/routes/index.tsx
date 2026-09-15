import { createFileRoute } from "@tanstack/react-router";
import { PublicAuthGate } from "@/components/followup/PublicAuthGate";
import { ConditionalFreeReasonEnhancer } from "@/components/followup/ConditionalFreeReasonEnhancer";

export const Route = createFileRoute("/")({
  component: FollowUpPage,
});

function FollowUpPage() {
  return (
    <>
      <PublicAuthGate />
      <ConditionalFreeReasonEnhancer />
    </>
  );
}
