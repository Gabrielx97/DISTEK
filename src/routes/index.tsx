import { createFileRoute } from "@tanstack/react-router";
import { FollowUpSystemApp } from "@/components/followup/FollowUpSystemApp";
import { FreeReasonEnhancer } from "@/components/followup/FreeReasonEnhancer";

export const Route = createFileRoute("/")({
  component: FollowUpPage,
});

function FollowUpPage() {
  return (
    <>
      <FollowUpSystemApp />
      <FreeReasonEnhancer />
    </>
  );
}
