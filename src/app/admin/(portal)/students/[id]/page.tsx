import { notFound } from "next/navigation";
import { Pill, Title, plural } from "@/components/ui";
import { AdminHistory, BackLink, Counts, Facts, Lines, RemovedNote, Section, Status } from "@/components/admin/detail";
import { KindTag, day, when } from "@/components/admin/rows";
import { OpenWorkspaceButton, PutBackButton, RemoveButton } from "@/components/admin/subject-buttons";
import { adminStudent, deletePreview } from "@/server/admin";
import { DeleteForGood } from "@/components/admin/delete-for-good";
import { deleteWords } from "@/components/admin/delete-words";
import { adminPage } from "@/server/admin-access";
import { Avatar } from "@/components/faces";

export const dynamic = "force-dynamic";

const SOURCE_WORD: Record<string, string> = { github_repo: "GitHub repo", url: "Link", pdf: "PDF", text: "In their words", sample_pack: "Sample documents" };
const INTRO_WORD: Record<string, string> = { withdrawn: "Withdrawn" };

/** "a, b and c" */
function listWords(parts: string[]): string {
  return parts.length <= 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

function seconds(a: string, b: string | null): string | null {
  if (!b) return null;
  const s = Math.round((new Date(b).getTime() - new Date(a).getTime()) / 1000);
  return s < 90 ? `${s} s` : `${Math.round(s / 60)} min`;
}

export default async function AdminStudent({ params }: { params: Promise<{ id: string }> }) {
  await adminPage();
  const { id } = await params;
  const s = await adminStudent(id);
  if (!s) notFound();
  // Delete for good is offered only once the row is removed.
  const words = s.removedAt ? deleteWords(await deletePreview("student", s.id)) : null;
  const shortlisted = s.cards.filter((c) => c.verdict === "shortlisted").length;

  return (
    <>
      <BackLink href={s.removedAt ? "/admin/removed" : "/admin/students"}>{s.removedAt ? "Removed" : "All students"}</BackLink>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <Avatar name={s.name} photo={s.photo} size={40} className="mr-0.5" />
            <Title className="min-w-0 break-words">{s.name}</Title>
            <KindTag isSample={s.isSample} />
            {s.removedAt ? <Pill tone="rust">Removed</Pill> : s.published ? <Pill tone="moss" dot>Published</Pill> : <Pill>Not published</Pill>}
          </div>
          <Facts items={[s.email, `Class of ${s.classYear}`, s.major, `Joined ${day(s.createdAt)}`]} />
          {s.wants.length ? <p className="mt-1 text-small text-ink-3">Wants {listWords(s.wants)}.</p> : null}
        </div>
        <div className="flex flex-wrap items-start gap-2">
          {s.removedAt ? (
            <PutBackButton id={s.id} name={s.name} size="md" />
          ) : (
            <>
              <OpenWorkspaceButton id={s.id} label="Open the profile" />
              <RemoveButton id={s.id} name={s.name} size="md" />
            </>
          )}
        </div>
      </div>
      {s.removedAt ? <RemovedNote at={s.removedAt} what="profile" /> : null}

      <Counts
        items={[
          { value: s.sources, label: s.sources === 1 ? "source" : "sources" },
          { value: s.evidence, label: s.evidence === 1 ? "piece of evidence" : "pieces of evidence" },
          { value: s.works, label: s.works === 1 ? "piece of work shown" : "pieces of work shown" },
          { value: shortlisted, label: shortlisted === 1 ? "shortlist" : "shortlists" },
        ]}
      />

      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:grid-cols-2">
        <Section title="Sources" hint="What the student linked or uploaded. Patron reads these to build the profile.">
          <Lines
            empty="No sources yet."
            items={s.sourceList.map((x) => ({
              key: x.id,
              main: (
                <>
                  <span className="text-ink-3">{SOURCE_WORD[x.kind] ?? x.kind}</span> {x.label}
                </>
              ),
              side: <Status value={x.status} />,
              sub: `Added ${day(x.addedAt)}${x.upload ? ", uploaded file" : ""}`,
            }))}
          />
        </Section>
        <Section title="Profile builds" hint="The latest eight times Patron read the sources and built the profile.">
          <Lines
            empty="The profile hasn't been built yet."
            items={s.builds.map((b) => ({
              key: b.id,
              main: (
                <>
                  {b.kind === "recheck" ? "Re-check" : "Build"} on {when(b.startedAt)}
                </>
              ),
              side: <Status value={b.status} />,
              sub:
                b.status === "failed"
                  ? `The student saw: "${b.error}"`
                  : [b.works != null ? plural(b.works, "piece of work", "pieces of work") : null, b.evidence != null ? plural(b.evidence, "piece of evidence", "pieces of evidence") : null, seconds(b.startedAt, b.finishedAt)].filter(Boolean).join(", ") || undefined,
            }))}
          />
        </Section>
        <Section title="Shortlists" hint="Each role this student was shortlisted for, from that role's latest search.">
          <Lines
            empty="No startup has shortlisted this student yet."
            items={s.cards.map((c) => ({ key: c.id, main: `${c.roleTitle} at ${c.startupName}`, side: <Status value={c.verdict} /> }))}
          />
        </Section>
        <Section title="Intros">
          <Lines
            empty="No intros yet."
            items={s.intros.map((i) => ({ key: i.id, main: `${i.roleTitle} at ${i.startupName}`, side: <Status value={i.status} word={INTRO_WORD[i.status]} />, sub: `Requested ${day(i.at)}` }))}
          />
        </Section>
        <AdminHistory actions={s.actions} />
        {words ? (
          <div className="lg:col-span-2">
            <DeleteForGood id={s.id} name={s.name} goes={words.goes} stays={words.stays} reseed={words.reseed} />
          </div>
        ) : null}
      </div>
    </>
  );
}
