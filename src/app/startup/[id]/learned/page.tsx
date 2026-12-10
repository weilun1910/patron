import { notFound } from "next/navigation";
import { Board, Head } from "@/components/kit/tool";
import { EmptyState } from "@/components/ui";
import { LearnedList } from "@/components/startup/learned-list";
import type { Learned } from "@/learning/learned";
import { getLearned, getStartup } from "@/server/startups";
import { startupPage } from "@/server/ownership";

export default async function StartupLearned({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await startupPage(id);
  const startup = await getStartup(id).catch(() => null);
  if (!startup) notFound();
  let learned: Learned | null = null;
  try {
    learned = await getLearned(id);
  } catch {}
  const empty = learned && !learned.on.length && !learned.off.length && !learned.suggestions.length && !learned.unread.length;

  return (
    <main>
      <Board>
        <Head
          title="What Patron learned from you"
          line="Each note came from a reason you gave about someone's work. Patron uses them in every search for your roles. Edit one if it's not quite right, or switch it off and your next search won't use it."
        />
        {!learned ? (
          <EmptyState title="Patron couldn't load what it learned">Reload the page in a moment.</EmptyState>
        ) : empty ? (
          <EmptyState title="Nothing yet">When you tell Patron why someone wasn&apos;t a fit, or what made someone stand out, it writes a note here.</EmptyState>
        ) : (
          <LearnedList learned={learned} startupId={id} />
        )}
      </Board>
    </main>
  );
}
