import { notFound } from "next/navigation";
import type { FounderIntro } from "@/match/views";
import { Board, Head } from "@/components/kit/tool";
import { EmptyState, LinkButton } from "@/components/ui";
import { IntrosList } from "@/components/startup/intros-list";
import { getIntrosForStartup, getStartup } from "@/server/startups";
import { startupPage } from "@/server/ownership";

export default async function StartupIntros({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await startupPage(id);
  const startup = await getStartup(id).catch(() => null);
  if (!startup) notFound();
  let intros: FounderIntro[] = [];
  let failed = false;
  try {
    intros = await getIntrosForStartup(id);
  } catch {
    failed = true;
  }

  return (
    <main>
      <Board>
        <Head
          title="People you asked to meet"
          line="Each person here saw who you are and which of their work caught your eye. Names and emails open only after they say yes."
        />
        {failed ? (
          <EmptyState title="Patron couldn't load your intros">Reload the page in a moment.</EmptyState>
        ) : intros.length ? (
          <IntrosList intros={intros} startupId={id} requirements={Object.fromEntries(startup.roles.map((r) => [r.id, r.spec.requirements.map((q) => ({ id: q.id, text: q.text }))]))} />
        ) : (
          <EmptyState title="No intros yet" action={<LinkButton href={`/startup/${id}`}>See your roles</LinkButton>}>
            When someone on a shortlist looks right, ask to meet them from their card. They see who you are and what caught your eye, then decide.
          </EmptyState>
        )}
      </Board>
    </main>
  );
}
