import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { RoleWorkspace } from "@/components/startup/role-workspace";
import type { Role } from "@/core/types";
import type { MatchRunView } from "@/server/startups";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/app/actions", () => ({}));

const role: Role = {
  id: "r", startupId: "s", title: "Engineer", location: "NYC", type: "internship", createdAt: "", status: "closed",
  sourceUrl: null, rawText: "", shortlistSize: 3, spec: { summary: "", outcomes: [], requirements: [], greatLooksLike: [], notUsed: [] },
};
const empty: MatchRunView = {
  id: "run", roleId: role.id, status: "done", pool: 0, eligible: 0, judged: 0, shortlisted: 0, filteredBy: {}, costUsd: 0,
  startedAt: "", finishedAt: null, note: null, requirements: [], shortfall: null, shortlistSize: 3, noteIds: [],
};
const startup = { id: role.startupId, name: "Example", verified: true };

it.each([
  { name: "draft", run: null, startEditing: false },
  { name: "failed search", run: { ...empty, status: "failed" as const }, startEditing: false },
  { name: "empty shortlist", run: empty, startEditing: false },
  { name: "direct edit link", run: empty, startEditing: true },
])("only offers reopening on a closed role with a $name", ({ run, startEditing }) => {
  const html = renderToStaticMarkup(createElement(RoleWorkspace, { startup, role, run, startEditing, judged: [], candidates: [] }));
  expect(html).toContain(">Reopen</button>");
  expect(html).not.toMatch(/<textarea|<input|>Find people|>Save|>Try the search again|>Search again|>Edit what|>Request intro/);
});
