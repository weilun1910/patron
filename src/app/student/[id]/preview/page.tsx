import { notFound } from "next/navigation";
import type { EvidencePreview } from "@/core/types";
import { EmptyState, LinkButton, Title } from "@/components/ui";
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

  return (
    <div>
      <Title>What a startup sees before you say yes</Title>
      <p className="mt-1.5 max-w-[640px] text-ink-2">Founders see a card like this in their shortlist, with reasons written for their role, and it&apos;s all they have when they decide whether to ask for an intro. Your name, email and links stay hidden until you approve.</p>

      <div className="mt-9 grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div>
          {preview && built ? (
            <PreviewCard
              name={student.name}
              email={student.email}
              photo={photoOf(student.id)}
              headline={preview.headline}
              bullets={preview.bullets ?? []}
              evidence={evidence}
              links={links}
              work={work}
            />
          ) : (
            <EmptyState title="Your summary isn't written yet" action={<LinkButton href={`/student/${id}`}>Go to Your work</LinkButton>}>
              Patron writes it after it reads your work. Add a source on Your work and press Read my work, then come back to see the card founders get.
            </EmptyState>
          )}
        </div>

        {/* The card is long and this column is short, so on a laptop it stays in view beside the card. */}
        <div className="space-y-4 lg:sticky lg:top-[76px]">
          <HiddenUntilApproved />
          <PreviewViewers studentId={id} published={student.published} groups={groups} />
        </div>
      </div>
    </div>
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
  return (
    <div>
      <Title>What a startup sees before this student says yes</Title>
      <p className="mt-1.5 max-w-[640px] text-ink-2">Founders see a card like this in their shortlist, with reasons written for their role. The student&apos;s name, email and links stay hidden until they approve an intro.</p>
      <div className="mt-9 grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        {preview?.headline ? (
          <PreviewCard
            anonymousOnly
            name=""
            email=""
            headline={preview.headline}
            bullets={preview.bullets ?? []}
            evidence={preview.evidence.map((e, i) => ({ ...e, evidenceId: `e${i}`, revealed: null }))}
            links={[]}
            work={[]}
          />
        ) : (
          <EmptyState title="This student hasn't shared a summary yet">Their card shows up here once they publish it to startups.</EmptyState>
        )}
        <div className="lg:sticky lg:top-[76px]">
          <HiddenUntilApproved theirs />
        </div>
      </div>
    </div>
  );
}
