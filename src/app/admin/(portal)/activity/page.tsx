import { EmptyState, LinkButton, Title } from "@/components/ui";
import { IconArrowRight } from "@/components/icons";
import { FeedFilters } from "@/components/admin/feed-filters";
import { FeedList } from "@/components/admin/feed-list";
import { FEED_KINDS, type FeedKind, type FeedPage, activityFeed, feedSubjects } from "@/server/admin-feed";
import { adminPage } from "@/server/admin-access";

export const dynamic = "force-dynamic";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function AdminActivity({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await adminPage();
  const q = await searchParams;
  const kind = (FEED_KINDS as readonly string[]).includes(one(q.kind)) ? (one(q.kind) as FeedKind) : null;
  const who = /^[a-zA-Z0-9_-]{1,80}$/.test(one(q.who)) ? one(q.who) : "";
  const before = one(q.before) || null;

  let page: FeedPage | null = null;
  let people: Awaited<ReturnType<typeof feedSubjects>> = [];
  try {
    [page, people] = await Promise.all([activityFeed({ kind, who: who || null, before }), feedSubjects()]);
  } catch (e) {
    console.error("[admin] activity", e);
  }
  const link = (extra: Record<string, string>) => {
    const p = new URLSearchParams();
    if (kind) p.set("kind", kind);
    if (who) p.set("who", who);
    for (const [k, v] of Object.entries(extra)) p.set(k, v);
    return `/admin/activity${p.size ? `?${p}` : ""}`;
  };

  return (
    <>
      <Title>Recent activity</Title>
      <p className="mt-1.5 max-w-[680px] text-ink-2">Everything that happened on Patron, newest first. It&apos;s built from what Patron already keeps, so it goes back to the start. It never shows what students wrote or uploaded.</p>
      <div className="mb-3 mt-6">
        <FeedFilters kind={kind ?? ""} who={who} people={people} />
      </div>
      {page ? (
        page.items.length ? (
          <>
            <FeedList items={page.items} />
            <div className="mt-4 flex items-center justify-between gap-3">
              {before ? (
                <LinkButton href={link({})} variant="quiet" size="sm">
                  Back to the newest
                </LinkButton>
              ) : (
                <span />
              )}
              {page.next ? (
                <LinkButton href={link({ before: page.next })} variant="secondary" size="sm">
                  Older
                  <IconArrowRight className="size-3.5" />
                </LinkButton>
              ) : null}
            </div>
          </>
        ) : (
          <EmptyState className="mt-2" title={before ? "Nothing older" : "Nothing here yet"}>
            {kind || who ? "Nothing matches these filters. Try everything, or everyone." : "Profiles, searches and intros show up here as they happen."}
          </EmptyState>
        )
      ) : (
        <EmptyState className="mt-2" title="Patron couldn't load the activity">
          Reload the page in a moment.
        </EmptyState>
      )}
    </>
  );
}
