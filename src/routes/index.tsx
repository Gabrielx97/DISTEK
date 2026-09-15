import { createFileRoute } from "@tanstack/react-router";
import { LocalAuthApp } from "@/components/followup/LocalAuthApp";
import { ConditionalFreeReasonEnhancer } from "@/components/followup/ConditionalFreeReasonEnhancer";

export const Route = createFileRoute("/")({
  component: FollowUpPage,
});

function FollowUpPage() {
  return (
    <>
      <LocalAuthApp />
      <ConditionalFreeReasonEnhancer />
    </>
  );
}
