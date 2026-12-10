/** The activity feed's rows. Server-safe. */
import Link from "next/link";
import {
  type IconComponent,
  IconArrowLeft,
  IconArrowUpRight,
  IconBuilding,
  IconChecklist,
  IconLayers,
  IconLink,
  IconLock,
  IconMail,
  IconMinus,
  IconPerson,
  IconQuote,
  IconTrash,
} from "@/components/icons";
import { Arrive, Raised } from "@/components/kit";
import { SampleTag, cx } from "@/components/ui";
import type { FeedItem, FeedSubject } from "@/server/admin-feed";
import { nameLink, when } from "./rows";

const KIND_ICON: Record<FeedItem["kind"], IconComponent> = {
  profiles: IconPerson,
  sources: IconLink,
  builds: IconLayers,
  startups: IconBuilding,
  searches: IconChecklist,
  intros: IconMail,
  feedback: IconQuote,
  keys: IconLock,
  admin: IconMinus,
};

function iconFor(item: FeedItem): IconComponent {
  if (item.kind !== "admin") return KIND_ICON[item.kind];
  if (item.text.startsWith("You put back")) return IconArrowLeft;
  if (item.text.includes("for good")) return IconTrash;
  if (item.text.startsWith("You opened")) return IconArrowUpRight;
  return IconMinus;
}

function Name({ s, mark, atStart }: { s: FeedSubject; mark: boolean; atStart: boolean }) {
  const name = s.exists ? (
    <Link href={`/admin/${s.kind === "student" ? "students" : "startups"}/${s.id}`} className={nameLink}>
      {s.name}
    </Link>
  ) : (
    <span className="font-medium text-ink">{s.name}</span>
  );
  return (
    <>
      {s.copy ? `${atStart ? "A" : "a"} visitor's copy of ` : null}
      {name}
      {mark && s.removed ? <span className="ml-1 text-label text-rust">(removed)</span> : null}
    </>
  );
}

/** Puts the names where the sentence has {0} and {1}. */
function Sentence({ item }: { item: FeedItem }) {
  const parts = item.text.split(/(\{\d\})/);
  return (
    <>
      {parts.map((p, i) => {
        const m = p.match(/^\{(\d)\}$/);
        const s = m ? item.subjects[Number(m[1])] : null;
        // Your own lines already say what you did, so they skip the removed mark.
        return s ? <Name key={i} s={s} mark={item.kind !== "admin"} atStart={parts.slice(0, i).every((x) => !x)} /> : <span key={i}>{p}</span>;
      })}
    </>
  );
}

export function FeedList({ items }: { items: FeedItem[] }) {
  return (
    <Arrive i={1}>
      <Raised as="section" className="overflow-hidden">
        <ul className="divide-y divide-hairline">
          {items.map((item) => {
            const Icon = iconFor(item);
            return (
              <li key={item.key} className="flex items-start gap-3 px-4 py-2.5 transition-colors duration-150 hover:bg-sunken/40 sm:px-6">
                <span
                  className={cx(
                    "mt-px grid size-6 shrink-0 place-items-center rounded-full",
                    item.tone === "good" ? "bg-moss-soft text-moss-ink" : item.tone === "bad" ? "bg-rust-soft text-rust" : "bg-sunken text-ink-3",
                  )}
                >
                  <Icon className="size-3" />
                </span>
                <div className="min-w-0 flex-1 pt-0.5">
                  <p className="text-small text-ink-2">
                    <Sentence item={item} />
                    {item.subjects.some((s) => s.isSample || s.copy) ? <SampleTag className="ml-1.5 align-[1px]" /> : null}
                  </p>
                  {item.detail ? <p className="mt-0.5 text-label text-ink-3">{item.detail}</p> : null}
                  {/* On a phone the time sits under the line, so the sentence keeps the width. */}
                  <p className="mt-0.5 text-label tabular-nums text-ink-4 sm:hidden">{when(item.at)}</p>
                </div>
                <span className="hidden shrink-0 pt-[3px] text-label tabular-nums text-ink-3 sm:block">{when(item.at)}</span>
              </li>
            );
          })}
        </ul>
      </Raised>
    </Arrive>
  );
}
