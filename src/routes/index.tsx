import { createFileRoute } from "@tanstack/react-router";
import PrivateCalls from "../components/PrivateCalls";

export const Route = createFileRoute("/")({ component: PrivateCalls });
