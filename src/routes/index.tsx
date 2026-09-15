import { createFileRoute } from "@tanstack/react-router";
import { LocalAuthApp } from "@/components/followup/LocalAuthApp";
import { FreeReasonEnhancer } from "@/components/followup/FreeReasonEnhancer";

export const Route = createFileRoute("/")({
  component: FollowUpPage,
});

function FollowUpPage() {
  return (
    <>
      <LocalAuthApp />
      <FreeReasonEnhancer />
    </>
  );
}
