import { notFound } from "next/navigation";
import type { EvidencePreview } from "@/core/types";
import { EmptyState, LinkButton } from "@/components/ui";
import { Arrive, Section, SectionHeading } from "@/components/kit";
import { PreviewCard, type PreviewLink, type PreviewWork } from "@/components/student/preview-card";
import { HiddenUntilApproved, PreviewViewers, type ViewerGroup } from "@/components/student/preview-viewers";
import { getViewLog } from "@/server/startups";
import { getAnonymizedPreview, getProfile } from "@/server/students";
import { introSeer, studentPreviewAccess } from "@/server/ownership";
import { photoOf } from "@/core/photos";

const WORK_TYPES = new Set(["project", "experience", "writing", "course"]);

export default async function PreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // With the owner check on, someone else's profile gets the founder's view only (src/server/ownership.ts).
  const access = await studentPreviewAccess(id);
  if (access === "none") notFound();
  // A real profile shown to everyone shows the card founders get. Who looked at it stays the owner's.
  if (access === "preview" || access === "shown") return <AnonymousPreview id={id} />;
  const graph = await getProfile(id).catch(() => null);
  if (!graph) notFound();
  const [preview, log] = await Promise.all([getAnonymizedPreview(id).catch(() => null), getViewLog(id, await introSeer())]);

  const { student } = graph;
  // An unbuilt profile still returns a placeholder headline, so "built" comes from the stored one.
  const built = !!student.anonymizedHeadline && !!preview?.headline;

  // Where each piece of evidence leads once a founder may open it.
  const evidenceById = new Map(graph.evidence.map((e) => [e.id, e]));
  const artifactById = new Map(graph.artifacts.map((a) => [a.id, a]));
  const evidence: EvidencePreview[] = preview?.evidence ?? [];
  const links: PreviewLink[] = evidence.map((p) => {
    const ev = evidenceById.get(p.evidenceId);
    // A private repo never has a link or a title to show, even after an intro.
    if (p.privateSource || ev?.private) return { title: "", url: null, private: true };
    if (p.revealed) return { title: p.revealed.title, url: p.revealed.url };
    const art = ev ? artifactById.get(ev.artifactId) : undefined;
    return art ? { title: art.title, url: art.url } : null;
  });

  const work: PreviewWork[] = graph.nodes
    .filter((n) => WORK_TYPES.has(n.type) && n.visible)
    .map((n) => ({ id: n.id, type: n.type, label: n.label, url: typeof n.meta?.url === "string" && /^https?:\/\//.test(n.meta.url) ? n.meta.url : null, ...(n.meta?.private === true ? { private: true } : {}) }));

  // One group per startup, newest first. Repeat reads of the same thing collapse to the latest.
  const blocked = new Set((student.preferences?.blockedCompanies ?? []).map((b) => b.trim().toLowerCase()));
  const groups: ViewerGroup[] = [];
  for (const v of log) {
    let g = groups.find((x) => x.startupId === v.startupId);
    if (!g) {
      g = { startupId: v.startupId, startupName: v.startupName, startupLogo: v.startupLogo, withdrawn: blocked.has(v.startupName.trim().toLowerCase()), views: [] };
      groups.push(g);
    }
    if (!g.views.some((x) => x.roleId === v.roleId && x.what === v.what)) g.views.push({ roleId: v.roleId, roleTitle: v.roleTitle, what: v.what, at: v.at });
  }

  const card = preview && built ? preview : null;

  // The title on the sheet, the card lit on the night ground as the one thing the page is about, then who has it.
  return (
    <>
      <Section tight>
        <SectionHeading
          as="h1"
          lead="Founders see a card like this in their shortlist, with reasons written for their role, and it's all they have when they decide whether to ask for an intro. Your name, email and links stay hidden until you approve."
        >
          What a startup sees before you say yes
        </SectionHeading>
        {card ? null : (
          <Arrive i={2} className="mt-10">
            <EmptyState title="Your summary isn't written yet" action={<LinkButton href={`/student/${id}`}>Go to Your work</LinkButton>}>
              Patron writes it after it reads your work. Add a source on Your work and press Read my work, then come back to see the card founders get.
            </EmptyState>
          </Arrive>
        )}
      </Section>

      {card ? (
        <Section tone="night">
          <PreviewCard
            name={student.name}
            email={student.email}
            photo={photoOf(student.id)}
            headline={card.headline}
            bullets={card.bullets ?? []}
            evidence={evidence}
            links={links}
            work={work}
            aside={<HiddenUntilApproved />}
          />
        </Section>
      ) : null}

      {/* A night section hands back to paper. With no card there is no night, so this one steps down to the floor. */}
      <Section tone={card ? "paper" : "floor"}>
        <PreviewViewers studentId={id} published={student.published} groups={groups} />
      </Section>
    </>
  );
}

/**
 * Someone else's profile, as a founder sees it in a shortlist before the student says yes: no name, email, links or
 * view log, and nothing at all until the student has published.
 */
async function AnonymousPreview({ id }: { id: string }) {
  const graph = await getProfile(id).catch(() => null);
  if (!graph) notFound();
  const { student } = graph;
  const preview = student.published && student.anonymizedHeadline ? await getAnonymizedPreview(id).catch(() => null) : null;
  const card = preview?.headline ? preview : null;
  return (
    <>
      <Section tight>
        <SectionHeading as="h1" lead="Founders see a card like this in their shortlist, with reasons written for their role. The student's name, email and links stay hidden until they approve an intro.">
          What a startup sees before this student says yes
        </SectionHeading>
        {card ? null : (
          <Arrive i={2} className="mt-10">
            <EmptyState title="This student hasn't shared a summary yet">Their card shows up here once they publish it to startups.</EmptyState>
          </Arrive>
        )}
      </Section>
      {card ? (
        <Section tone="night">
          <PreviewCard
            anonymousOnly
            name=""
            email=""
            headline={card.headline}
            bullets={card.bullets ?? []}
            evidence={card.evidence.map((e, i) => ({ ...e, evidenceId: `e${i}`, revealed: null }))}
            links={[]}
            work={[]}
            aside={<HiddenUntilApproved theirs />}
          />
        </Section>
      ) : null}
    </>
  );
}
