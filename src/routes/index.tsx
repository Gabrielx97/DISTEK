import { createFileRoute } from "@tanstack/react-router";
import { CommercialFollowUpApp } from "@/components/followup/CommercialFollowUpApp";
import { FollowUpDateFilterRefiner } from "@/components/followup/FollowUpDateFilterRefiner";

export const Route = createFileRoute("/")({
  component: FollowUpPage,
});

function FollowUpPage() {
  return (
    <>
      <CommercialFollowUpApp />
      <FollowUpDateFilterRefiner />
    </>
  );
}
