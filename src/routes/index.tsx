import { createFileRoute } from "@tanstack/react-router";
import { FollowUpSystemApp } from "@/components/followup/FollowUpSystemApp";

export const Route = createFileRoute("/")({
  component: FollowUpPage,
});

function FollowUpPage() {
  return <FollowUpSystemApp />;
}
