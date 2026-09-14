import { createFileRoute } from "@tanstack/react-router";
import { RolePreviewApp } from "@/components/followup/RolePreviewApp";
import { FollowUpDateFilterRefiner } from "@/components/followup/FollowUpDateFilterRefiner";
import { FollowUpUXEnhancer } from "@/components/followup/FollowUpUXEnhancer";

export const Route = createFileRoute("/")({
  component: FollowUpPage,
});

function FollowUpPage() {
  return (
    <>
      <RolePreviewApp />
      <FollowUpDateFilterRefiner />
      <FollowUpUXEnhancer />
    </>
  );
}
