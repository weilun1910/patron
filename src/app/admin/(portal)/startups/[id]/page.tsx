import Link from "next/link";
import { notFound } from "next/navigation";
import { Pill, Title, roleTypeWord, stageWord } from "@/components/ui";
import { AdminHistory, BackLink, Counts, Facts, Lines, RemovedNote, Section, Status } from "@/components/admin/detail";
import { KindTag, day } from "@/components/admin/rows";
import { OpenWorkspaceButton, PutBackButton, RemoveButton } from "@/components/admin/subject-buttons";
import { adminStartup, deletePreview } from "@/server/admin";
import { DeleteForGood } from "@/components/admin/delete-for-good";
import { deleteWords } from "@/components/admin/delete-words";
import { adminPage } from "@/server/admin-access";

export const dynamic = "force-dynamic";

const INTRO_WORD: Record<string, string> = { withdrawn: "Withdrawn" };

export default async function AdminStartup({ params }: { params: Promise<{ id: string }> }) {
  await adminPage();
  const { id } = await params;
  const s = await adminStartup(id);
  if (!s) notFound();
  // Delete for good is offered only once the row is removed.
  const words = s.removedAt ? deleteWords(await deletePreview("startup", s.id)) : null;

  return (
    <>
      <BackLink href={s.removedAt ? "/admin/removed" : "/admin/startups"}>{s.removedAt ? "Removed" : "All startups"}</BackLink>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <Title className="min-w-0 break-words">{s.name}</Title>
            <KindTag isSample={s.isSample} />
            {s.removedAt ? <Pill tone="rust">Removed</Pill> : s.verified ? <Pill tone="moss" dot>Verified</Pill> : <Pill>Not verified</Pill>}
          </div>
          <Facts items={[s.domain, stageWord(s.stage), s.industry, s.headcount ? `${s.headcount} people` : null, `Added ${day(s.createdAt)}`]} />
          {s.oneLiner ? <p className="mt-1 max-w-[680px] text-small text-ink-3">{s.oneLiner}</p> : null}
        </div>
        <div className="flex flex-wrap items-start gap-2">
          {s.removedAt ? (
            <PutBackButton id={s.id} name={s.name} size="md" />
          ) : (
            <>
              <OpenWorkspaceButton id={s.id} label="Open the workspace" />
              <RemoveButton id={s.id} name={s.name} size="md" />
            </>
          )}
        </div>
      </div>
      {s.removedAt ? <RemovedNote at={s.removedAt} what="startup" /> : null}

      <Counts
        items={[
          { value: s.roles, label: s.roles === 1 ? "role" : "roles" },
          { value: s.searches, label: s.searches === 1 ? "search" : "searches" },
          { value: s.intros, label: s.intros === 1 ? "intro" : "intros" },
        ]}
      />

      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:grid-cols-2">
        <Section title="Roles" hint="What the startup posted, with how its latest search went.">
          <Lines
            empty="No roles posted yet."
            items={s.roleList.map((r) => ({
              key: r.id,
              main: (
                <>
                  {r.title} <span className="text-ink-3">{roleTypeWord(r.type)}</span>
                </>
              ),
              side: <Status value={r.status} />,
              sub:
                r.searches === 0
                  ? `Posted ${day(r.createdAt)}, not searched yet`
                  : `Posted ${day(r.createdAt)}, searched ${r.searches === 1 ? "once" : `${r.searches} times`}${r.lastShortlisted != null ? `, ${r.lastShortlisted} on the latest shortlist` : ""}`,
            }))}
          />
        </Section>
        <Section title="Intros" hint="The students this startup asked to meet.">
          <Lines
            empty="No intros yet."
            items={s.introList.map((i) => ({
              key: i.id,
              main: (
                <>
                  <Link href={`/admin/students/${i.studentId}`} className="font-medium hover:underline hover:decoration-ink-4 hover:underline-offset-4">
                    {i.studentName}
                  </Link>{" "}
                  <span className="text-ink-3">for {i.roleTitle}</span>
                </>
              ),
              side: <Status value={i.status} word={INTRO_WORD[i.status]} />,
              sub: `Requested ${day(i.at)}`,
            }))}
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
