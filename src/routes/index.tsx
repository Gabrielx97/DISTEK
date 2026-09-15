import { createFileRoute } from "@tanstack/react-router";
import { AuthPortalApp } from "@/components/followup/AuthPortalApp";
import { ConditionalFreeReasonEnhancer } from "@/components/followup/ConditionalFreeReasonEnhancer";

export const Route = createFileRoute("/")({
  component: FollowUpPage,
});

function FollowUpPage() {
  return (
    <>
      <AuthPortalApp />
      <ConditionalFreeReasonEnhancer />
    </>
  );
}
