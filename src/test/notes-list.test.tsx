import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import { NotesList } from "@/components/notes/NotesList";
import { staleEmptyNotes } from "@/lib/empty-notes";
import type { PageMeta } from "@/lib/pages";

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useRouterState: () => "/notes",
  Link: ({ children }: { children: React.ReactNode }) => <a href="#note">{children}</a>,
}));

const page = (id: string, title: string, more: Partial<PageMeta> = {}): PageMeta => ({
  id, title, project_id: null, parent_id: null, position: 1, is_pinned: false, version: 1,
  created_at: "2026-01-01T00:00:00.000Z", updated_at: "2026-01-01T00:00:00.000Z", preview: "", ...more,
});

const pages = [
  page("sales", "Sales", { is_pinned: true }),
  page("s1", "Call script", { parent_id: "sales" }),
  page("s2", "Objections", { parent_id: "sales" }),
  page("price", "Pricing", { is_pinned: true }),
  page("ideas", "Ideas"),
];

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NotesList pages={pages} activeId={undefined} pending={false} onCreate={() => {}} onDeleted={() => {}} />
    </QueryClientProvider>,
  );

describe("notes list", () => {
  it("shows only the pinned notes themselves under Pinned", () => {
    show();
    const pinned = screen.getByRole("region", { name: "Pinned notes" });
    expect(within(pinned).getByText("Sales")).toBeInTheDocument();
    expect(within(pinned).getByText("Pricing")).toBeInTheDocument();
    expect(within(pinned).queryByText("Call script")).toBeNull();
    expect(screen.queryByText("Call script")).toBeNull();
    // A pinned note without sub-notes is not listed a second time.
    expect(within(screen.getByRole("region", { name: "All notes" })).queryByText("Pricing")).toBeNull();
  });

  it("opens the notes inside a note on request and searches all of them", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Show notes inside Sales" }));
    expect(screen.getByText("Call script")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "Search notes" }), { target: { value: "objec" } });
    expect(screen.getByText("Objections")).toBeInTheDocument();
    expect(screen.queryByText("Ideas")).toBeNull();
  });

  it("only clears away blank, old, unpinned notes with nothing inside", () => {
    const blank = { is_empty: true };
    const list = [
      page("a", "", blank),
      page("b", "Untitled", blank),
      page("c", "Shopping", blank),
      page("d", "", { ...blank, is_pinned: true }),
      page("e", "", blank),
      page("f", "child", { parent_id: "e" }),
      page("g", "", { ...blank, updated_at: new Date().toISOString() }),
      page("h", "", { is_empty: false }),
    ];
    expect(staleEmptyNotes(list, Date.now()).map((p) => p.id)).toEqual(["a", "b"]);
  });
});
