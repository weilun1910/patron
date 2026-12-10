import { notFound } from "next/navigation";
import { Board, Subject } from "@/components/kit/tool";
import { Pill, plural } from "@/components/ui";
import { AdminHistory, BackLink, Facts, Lines, Record, RemovedNote, Status } from "@/components/admin/detail";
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
    <Board>
      <BackLink href={s.removedAt ? "/admin/removed" : "/admin/students"}>{s.removedAt ? "Removed" : "All students"}</BackLink>
      {s.removedAt ? <RemovedNote at={s.removedAt} what="profile" /> : null}
      {/* Who this is, what you can do to the profile, and its counts along the foot. */}
      <Subject
        mark={<Avatar name={s.name} photo={s.photo} size={40} />}
        name={s.name}
        tags={
          <span className="inline-flex flex-wrap items-center gap-2">
            <KindTag isSample={s.isSample} />
            {s.removedAt ? <Pill tone="rust">Removed</Pill> : s.published ? <Pill tone="moss" dot>Published</Pill> : <Pill>Not published</Pill>}
          </span>
        }
        facts={<Facts items={[s.email, `Class of ${s.classYear}`, s.major, `Joined ${day(s.createdAt)}`]} />}
        actions={
          s.removedAt ? (
            <PutBackButton id={s.id} name={s.name} size="md" />
          ) : (
            <>
              <OpenWorkspaceButton id={s.id} label="Open the profile" />
              <RemoveButton id={s.id} name={s.name} size="md" />
            </>
          )
        }
        stats={[
          { value: s.sources, label: s.sources === 1 ? "source" : "sources" },
          { value: s.evidence, label: s.evidence === 1 ? "piece of evidence" : "pieces of evidence" },
          { value: s.works, label: s.works === 1 ? "piece of work shown" : "pieces of work shown" },
          { value: shortlisted, label: shortlisted === 1 ? "shortlist" : "shortlists" },
        ]}
      >
        {s.wants.length ? <p className="mt-1 text-small text-ink-3">Wants {listWords(s.wants)}.</p> : null}
      </Subject>

      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
        <Record i={1} title="Sources" hint="What the student linked or uploaded. Patron reads these to build the profile.">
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
        </Record>
        <Record i={2} title="Profile builds" hint="The latest eight times Patron read the sources and built the profile.">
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
        </Record>
        <Record i={3} title="Shortlists" hint="Each role this student was shortlisted for, from that role's latest search.">
          <Lines
            empty="No startup has shortlisted this student yet."
            items={s.cards.map((c) => ({ key: c.id, main: `${c.roleTitle} at ${c.startupName}`, side: <Status value={c.verdict} /> }))}
          />
        </Record>
        <Record i={4} title="Intros">
          <Lines
            empty="No intros yet."
            items={s.intros.map((i) => ({ key: i.id, main: `${i.roleTitle} at ${i.startupName}`, side: <Status value={i.status} word={INTRO_WORD[i.status]} />, sub: `Requested ${day(i.at)}` }))}
          />
        </Record>
        <AdminHistory actions={s.actions} i={5} />
      </div>

      {words ? (
        <div className="mt-4">
          <DeleteForGood id={s.id} name={s.name} goes={words.goes} stays={words.stays} reseed={words.reseed} />
        </div>
      ) : null}
    </Board>
  );
}
