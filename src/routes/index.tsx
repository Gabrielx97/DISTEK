import { createFileRoute } from "@tanstack/react-router";
import { CommercialFollowUpApp } from "@/components/followup/CommercialFollowUpApp";

export const Route = createFileRoute("/")({
  component: CommercialFollowUpApp,
});
