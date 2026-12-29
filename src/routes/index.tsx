import { createFileRoute, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "MindDesk" },
      { name: "description", content: "Notes and mind maps in MindDesk." },
      { property: "og:title", content: "MindDesk" },
      { property: "og:description", content: "Notes and mind maps in MindDesk." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  // Signed-out visitors are sent to sign in by the protected layout of /notes.
  component: () => <Navigate to="/notes" replace />,
});
