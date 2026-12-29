import { createFileRoute } from "@tanstack/react-router";
import { NotesList } from "@/components/notes/NotesMobile";
import { useCreatePageNav } from "@/components/notes/PageWorkspace";
import { usePages } from "@/lib/pages";

export const Route = createFileRoute("/_authenticated/notes/")({
  component: NotesHome,
});

function NotesHome() {
  const { create, pending } = useCreatePageNav({ kind: "notes" });
  const { data = [] } = usePages();
  return (
    <NotesList
      pages={data.filter((p) => p.project_id === null)}
      pending={pending}
      onCreate={(kind) => create(null, kind)}
    />
  );
}
