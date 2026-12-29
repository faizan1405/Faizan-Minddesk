import { createFileRoute } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { AppearanceSection, DataSection, ProfileSection, SecuritySection } from "@/components/settings/sections";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Settings — MindDesk" },
      { name: "description", content: "Account, theme and backup settings for your MindDesk workspace." },
      { property: "og:title", content: "Settings — MindDesk" },
      { property: "og:description", content: "Account, theme and backup settings for your MindDesk workspace." },
    ],
  }),
  component: SettingsPage,
});

const GROUPS = [
  { title: "Account", Body: [ProfileSection, SecuritySection] },
  { title: "Appearance", Body: [AppearanceSection] },
  { title: "Data", Body: [DataSection] },
];

/** Everything on one page: no sub-screens to hunt through. */
function SettingsPage() {
  const { user } = useAuth();
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-10 pt-5 md:px-6 md:py-8">
      <h1 className="text-xl font-semibold tracking-tight">Settings</h1>
      <p className="mb-5 text-xs text-muted-foreground">{user?.preview ? "Preview Mode — changes are temporary." : "Saved to your account."}</p>
      <div className="space-y-6">
        {GROUPS.map((g) => (
          <section key={g.title} aria-label={g.title} className="space-y-3">
            <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{g.title}</h2>
            {g.Body.map((Body) => <Body key={Body.name} />)}
          </section>
        ))}
      </div>
    </div>
  );
}
