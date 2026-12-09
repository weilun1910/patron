import Link from "next/link";
import { notFound } from "next/navigation";
import { IconArrowLeft } from "@/components/icons";
import { Card, EmptyState, LinkButton, Title } from "@/components/ui";
import { NewRoleForm } from "@/components/startup/new-role-form";
import { getStartup } from "@/server/startups";
import { startupPage } from "@/server/ownership";

const NEXT_STEPS = [
  "Patron turns the posting into four to seven requirements. Each one describes something a person has done, so Patron can check it against real work.",
  "You adjust them and answer up to three questions about what great looks like in this role.",
  "Patron sends up to three people, each with reasons tied to real work you can check. You see who they are once they say yes.",
];

export default async function PostRole({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await startupPage(id);
  const startup = await getStartup(id).catch(() => null);
  if (!startup) notFound();

  return (
    <div>
      <Link href={`/startup/${id}`} className="inline-flex items-center gap-1 text-small text-ink-3 hover:text-ink">
        <IconArrowLeft className="size-3.5" />
        Roles
      </Link>
      <Title className="mt-3">Paste the job post</Title>

      {startup.verified ? (
        <div className="mt-8 grid grid-cols-[minmax(0,1fr)] items-start gap-10 lg:grid-cols-[minmax(0,1fr)_320px]">
          <NewRoleForm startupId={startup.id} />
          <Card as="section" className="p-5">
            <p className="text-small font-semibold text-ink">What happens next</p>
            <ol className="mt-3 space-y-3">
              {NEXT_STEPS.map((step, i) => (
                <li key={i} className="flex gap-3">
                  <span className="grid size-5 shrink-0 place-items-center rounded-full bg-sunken text-[11px] font-semibold tabular-nums text-ink-2">{i + 1}</span>
                  <span className="text-small text-ink-2">{step}</span>
                </li>
              ))}
            </ol>
            <p className="mt-4 border-t border-hairline pt-3 text-label text-ink-3">Posting is free. Patron charges $1,000 only when you hire.</p>
          </Card>
        </div>
      ) : (
        <EmptyState className="mt-8" title={`Verify that you work at ${startup.name} first`} action={<LinkButton href={`/startup/${id}`}>Back to roles</LinkButton>}>
          Students only see requests from verified startups. Verify with your work email on the roles page, then come back here.
        </EmptyState>
      )}
    </div>
  );
}
