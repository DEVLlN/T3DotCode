import { createFileRoute } from "@tanstack/react-router";

// The parent owns the conversation so docking does not remount its composer.
export const Route = createFileRoute("/_chat/dot")({ component: () => null });
