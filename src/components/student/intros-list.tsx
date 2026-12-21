"use client";

/**
 * Startups that asked to meet the student. Each request shows the role and the student's own work
 * the founder picked out. Approving is the only thing that releases the student's name.
 */
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { IconArrowUpRight, IconBothSides, IconCheck, IconClose, IconMapPin } from "../icons";
import type { StudentIntro } from "@/match/views";
import { studentEndingLine } from "@/intros/lines";
import { respondToIntroAction, submitCheckInAction } from "@/app/actions";
import { Button, Card, EmptyState, Eyebrow, LinkButton, Pill, SampleTag, TextArea, Title, cx, plural, roleTypeWord, stageWord, timeAgo } from "../ui";
import { ErrorNote, arrive, fade, useAct } from "../ui-client";
import { StartupLogo } from "../faces";
import { CardFoot, Raised, Well } from "../kit";
import { Tile } from "../kit/tool";
import { StatusLine } from "../kit/student";
import { PracticeList } from "../practice-list";

const STAGE_DONE: Record<string, string> = { conversation: "Talked", interviewed: "Interviewed", offer: "Offer", hired: "Hired" };

function siteLink(raw: string | null): { href: string; host: string } | null {
  if (!raw) return null;
  const href = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    return { href, host: new URL(href).host.replace(/^www\./, "") };
  } catch {
    return null;
  }
}

/*
 * When a request is answered, its card folds shut and the card it becomes opens in the list below, so
 * the page closes up in one movement. (Fading the card first and then sliding everything up left
 * a blank screen for a moment: the request card is taller than the window.)
 * `gap` is the space the list keeps between items (a flex gap), which has to close with the item.
 */
const EASE = [0.32, 0.72, 0, 1] as const;
const fold = (gap: number) => ({ opacity: 0, height: 0, marginBottom: -gap, transition: { duration: 0.42, ease: EASE, opacity: { duration: 0.2 } } });
/*
 * Something that folds has to clip what is inside it, and that would cut a raised card's shadow off at its edges.
 * So the part that folds is a little larger than what it holds (CLIP), and the room goes back inside it (ROOM).
 * CLIP starts 1px above its place, so its fold closes 1px less than the list's gap. It clips without becoming a
 * scroller (`overflow-clip`), so a request's foot can still stick to the bottom of the window.
 */
const CLIP = "-mx-3 -mb-3 -mt-px overflow-clip";
const ROOM = "px-3 pb-3 pt-px";
const closed = { opacity: 0, height: 0 };
const open = { opacity: 1, height: "auto", transition: { duration: 0.42, ease: EASE, opacity: { duration: 0.3, delay: 0.14 } } };

/**
 * `sample`: a sample profile someone else is looking at. Only the requests sent from their own copies of sample
 * startups (`fromCopy`) can be answered; every other button is switched off.
 */
export function IntrosView({ studentId, published, intros, sample = false }: { studentId: string; published: boolean; intros: StudentIntro[]; sample?: boolean }) {
  const readOnly = (i: StudentIntro) => sample && !i.fromCopy;
  const active = intros[0]?.activeIntros ?? 0;
  const cap = intros[0]?.cap ?? 5;
  const waiting = intros.filter((i) => i.status === "requested");
  const introduced = intros.filter((i) => i.status === "approved");
  const earlier = intros.filter((i) => i.status === "declined" || i.status === "withdrawn" || i.status === "closed");

  return (
    <div>
      {/* The page's head: its title and one line, with the counts in a tile beside them once there is an intro to count. */}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-10 gap-y-5 md:grid-cols-[minmax(0,1fr)_auto]">
        <div>
          <Title>Startups that want to meet you</Title>
          <p className="mt-1.5 max-w-[600px] text-ink-2">A founder only sees your name if you approve. Until then they know you as an anonymous candidate.</p>
        </div>
        {intros.length ? (
          <div className="md:mt-1 md:w-[392px]" title={`You can have up to ${cap} intros going at once`}>
            <Tile
              className="w-full"
              title="Your intros"
              icon={<IconBothSides className="size-4" />}
              stats={[
                { value: waiting.length, label: "waiting for you" },
                { value: active, label: `of ${cap} active` },
                { value: earlier.length, label: "earlier" },
              ]}
            />
          </div>
        ) : null}
      </div>

      {intros.length === 0 ? (
        <EmptyState
          className="mt-7"
          title="No intros yet"
          action={published ? null : <LinkButton href={`/student/${studentId}`}>Go to Your work</LinkButton>}
        >
          <p>Startups ask for an intro after reading an anonymized shortlist for one of their roles. Nothing arrives until your profile is published.</p>
          <p className="mt-2 text-small text-ink-3">
            {published ? "You’re published, so a request will show up here as soon as a founder asks." : "You haven’t published yet. Do it from Your work when you’re happy with what Patron found."}
          </p>
        </EmptyState>
      ) : (
        <div className="mt-7 flex flex-col gap-9">
          <AnimatePresence initial={false}>
            {waiting.length ? (
              <motion.section key="waiting" className={CLIP} exit={fold(35)}>
                <div className={ROOM}>
                  <GroupLabel count={waiting.length}>Waiting for your answer</GroupLabel>
                  <div className="flex flex-col gap-4">
                    <AnimatePresence initial={false}>
                      {waiting.map((i) => (
                        <motion.div key={i.id} className={CLIP} exit={fold(15)}>
                          <fieldset disabled={readOnly(i)} className={cx("min-w-0", ROOM)}>
                            <WaitingCard intro={i} />
                          </fieldset>
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>
                </div>
              </motion.section>
            ) : null}

            {introduced.length ? (
              <motion.section key="introduced" className={CLIP} initial={closed} animate={open} exit={fold(35)}>
                <div className={ROOM}>
                  <GroupLabel count={introduced.length}>Introduced</GroupLabel>
                  <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
                    <AnimatePresence initial={false}>
                      {introduced.map((i) => (
                        <motion.div key={i.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: fade }} transition={{ ...arrive, delay: 0.14 }}>
                          <fieldset disabled={readOnly(i)} className="h-full min-w-0">
                            <IntroducedCard intro={i} />
                          </fieldset>
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>
                </div>
              </motion.section>
            ) : null}

            {earlier.length ? (
              <motion.section key="earlier" className="overflow-hidden" initial={closed} animate={open} exit={fold(36)}>
                <GroupLabel count={earlier.length}>Earlier</GroupLabel>
                {/* A record someone only reads, so it lies flat on the paper. */}
                <Card>
                  <ul className="divide-y divide-hairline">
                    {earlier.map((i) => (
                      <EarlierRow key={i.id} intro={i} />
                    ))}
                  </ul>
                </Card>
              </motion.section>
            ) : null}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}

function GroupLabel({ children, count }: { children: React.ReactNode; count: number }) {
  return (
    <p className="mb-3 flex items-baseline gap-2 text-small font-semibold text-ink">
      {children}
      <span className="font-normal tabular-nums text-ink-3">{count}</span>
    </p>
  );
}

/* ---------- waiting ---------- */

function WaitingCard({ intro }: { intro: StudentIntro }) {
  const [act, pending, error] = useAct();
  const [choice, setChoice] = useState<"approve" | "decline" | null>(null);
  const { startup, role } = intro;
  const site = siteLink(startup.website);

  const respond = (approve: boolean) => {
    setChoice(approve ? "approve" : "decline");
    act(() => respondToIntroAction(intro.id, approve));
  };

  return (
    <Raised as="article">
      <div className="px-5 pb-6 pt-5 sm:px-6 sm:pt-6">
        {/* On a phone the tag and the time go above the sentence, so the sentence keeps the card's width. */}
        <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <StartupLogo name={startup.name} logo={startup.logo} size={40} />
            <h3 className="min-w-0 pt-1.5 text-heading font-semibold text-ink">{intro.message}</h3>
          </div>
          <span className="flex shrink-0 items-center gap-2 sm:mt-1">
            {startup.isSample ? <SampleTag /> : null}
            <span className="text-label text-ink-4">{timeAgo(intro.requestedAt)}</span>
          </span>
        </div>
        {startup.oneLiner ? <p className="mt-1 text-small text-ink-2">{startup.oneLiner}</p> : null}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <Pill>{stageWord(startup.stage)}</Pill>
          {startup.headcount ? <Pill>{plural(startup.headcount, "person", "people")}</Pill> : null}
          {startup.industry ? <Pill>{startup.industry}</Pill> : null}
          {site ? (
            <a href={site.href} target="_blank" rel="noreferrer" className="ml-1 inline-flex items-center gap-0.5 text-small font-medium text-ink-2 underline decoration-line underline-offset-2 hover:text-ink hover:decoration-ink">
              {site.host}
              <IconArrowUpRight className="size-3" />
            </a>
          ) : null}
        </div>

        <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-7 md:grid-cols-2">
          <div className="min-w-0">
            <Eyebrow>The role</Eyebrow>
            <p className="mt-1 font-semibold text-ink">{role.title}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-small text-ink-3">
              {roleTypeWord(role.type)}
              {role.location ? (
                <>
                  <IconMapPin className="ml-1 size-3" />
                  {role.location}
                </>
              ) : null}
            </p>
            {role.summary ? <p className="mt-2.5 text-small leading-relaxed text-ink-2">{role.summary}</p> : null}
            {role.outcomes.length ? (
              <>
                <p className="mt-4 text-label font-medium text-ink-3">What you’d do in the first months</p>
                <ul className="mt-1.5 space-y-1.5">
                  {role.outcomes.slice(0, 5).map((o, k) => (
                    <li key={k} className="flex gap-2.5 text-small text-ink-2">
                      <span className="mt-[8px] size-1 shrink-0 rounded-full bg-ink-4" />
                      <span className="min-w-0">{o}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            {intro.founderNote ? (
              <Well as="figure" className="mt-5 px-3.5 py-3">
                <blockquote className="text-small leading-relaxed text-ink">{intro.founderNote}</blockquote>
                <figcaption className="mt-1.5 text-label text-ink-3">From the founder</figcaption>
              </Well>
            ) : null}
          </div>

          <div className="min-w-0">
            <Eyebrow>Why Patron matched you</Eyebrow>
            {intro.caughtEye.length ? (
              <ul className="mt-2 space-y-4">
                {intro.caughtEye.map((c, k) => (
                  <li key={k}>
                    <p className="text-small font-medium leading-snug text-ink">{c.line}</p>
                    {c.evidence.length ? (
                      <ul className="mt-2 space-y-1.5">
                        {c.evidence.map((e) => (
                          <Well as="li" key={e.evidenceId} className="px-3 py-2">
                            <p className="text-small text-ink-2">{e.claim}</p>
                            <div className="mt-0.5 flex items-center gap-3 text-label text-ink-3">
                              <span className="min-w-0 truncate">{e.workLabel || e.artifactTitle || e.sourceLabel || "Your work"}</span>
                              {e.url ? (
                                <a href={e.url} target="_blank" rel="noreferrer" className="ml-auto inline-flex shrink-0 items-center gap-0.5 font-medium text-ink-2 underline decoration-line underline-offset-2 hover:text-ink">
                                  Open
                                  <IconArrowUpRight className="size-3" />
                                </a>
                              ) : null}
                            </div>
                          </Well>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-small text-ink-3">No specific lines came with this request.</p>
            )}
          </div>
        </div>
        <CompanyPart company={intro.company} name={startup.name} />
      </div>

      {/*
        The card ends on its one question: say yes or no, with what each answer shares beside the buttons. From a
        tablet up the foot stays at the bottom of the window while the request is being read, so the answer is always
        in reach.
      */}
      <CardFoot className="px-5 py-4 sm:px-6 md:sticky md:bottom-0">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <div className="flex shrink-0 items-center gap-2">
            <Button variant="approve" disabled={pending || !intro.canApprove} onClick={() => respond(true)}>
              <IconCheck className="size-3.5" strokeWidth={2} />
              {pending && choice === "approve" ? "Approving" : "Approve intro"}
            </Button>
            <Button variant="quiet" disabled={pending} onClick={() => respond(false)}>
              {pending && choice === "decline" ? "Declining" : "Decline"}
            </Button>
          </div>
          <p className="min-w-0 flex-1 basis-[300px] text-label text-ink-3">
            Approving shares your name, Yale email and full profile with {startup.name}. Declining shares nothing, and they aren’t told why.
          </p>
        </div>
        {!intro.canApprove ? (
          <p className="mt-3 text-small text-ink-2">You already have {intro.cap} active intros, which is the most you can have at once. When one of them ends you can approve this one.</p>
        ) : null}
        <ErrorNote>{error}</ErrorNote>
      </CardFoot>
    </Raised>
  );
}

/** What the company says about working there, set beside what the student picked. Only the student sees the right side. */
function CompanyPart({ company, name }: { company: StudentIntro["company"]; name: string }) {
  const { practices, notFor, interest, mismatches, unknown } = company;
  return (
    <div className="mt-7 grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-7 border-t border-hairline pt-6 md:grid-cols-2">
      <div className="min-w-0">
        <Eyebrow>What it’s like there</Eyebrow>
        {practices.length ? (
          <div className="mt-2">
            <PracticeList practices={practices} />
          </div>
        ) : (
          <p className="mt-2 text-small text-ink-3">{name} hasn’t said yet.</p>
        )}
        {notFor ? (
          <Well as="figure" className="mt-4 px-3.5 py-3">
            <figcaption className="text-label text-ink-3">What isn’t for everyone</figcaption>
            <blockquote className="mt-1 text-small leading-relaxed text-ink">{notFor}</blockquote>
          </Well>
        ) : null}
        {practices.length || notFor ? <p className="mt-3 text-label text-ink-3">This is from the founder. Patron hasn’t checked it.</p> : null}
      </div>
      <div className="min-w-0 space-y-5">
        <CompanyLines title="Why you might be interested" lines={interest} />
        <CompanyLines title="What might not suit you" lines={mismatches} />
        {unknown.length ? (
          <div>
            <Eyebrow>Still unknown</Eyebrow>
            <p className="mt-2 text-small text-ink-2">Ask about {unknown.length > 1 ? `${unknown.slice(0, -1).join(", ")} or ${unknown[unknown.length - 1]}` : unknown[0]}.</p>
          </div>
        ) : null}
        <p className="text-label text-ink-3">Only you can see this comparison.</p>
      </div>
    </div>
  );
}

function CompanyLines({ title, lines }: { title: string; lines: string[] }) {
  if (!lines.length) return null;
  return (
    <div>
      <Eyebrow>{title}</Eyebrow>
      <ul className="mt-2 space-y-1.5">
        {lines.map((l) => (
          <li key={l} className="flex gap-2.5 text-small text-ink-2">
            <span className="mt-[8px] size-1 shrink-0 rounded-full bg-ink-4" />
            <span className="min-w-0">{l}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------- introduced ---------- */

function IntroducedCard({ intro }: { intro: StudentIntro }) {
  const { startup, role } = intro;
  const site = siteLink(startup.website);
  const stage = STAGE_DONE[intro.stage];
  return (
    <Raised as="article" className="flex h-full flex-col">
      <div className="px-5 pb-5 pt-5 sm:px-6 sm:pt-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <StartupLogo name={startup.name} logo={startup.logo} size={40} />
            <div className="min-w-0">
              <h3 className="truncate text-heading font-semibold text-ink">{startup.name}</h3>
              <p className="mt-0.5 text-small text-ink-3">
                {role.title}, {roleTypeWord(role.type).toLowerCase()}
                {role.location ? `, ${role.location}` : ""}
              </p>
            </div>
          </div>
          <span className="mt-1 flex shrink-0 items-center gap-2">
            {stage ? <Pill>{stage}</Pill> : null}
            {startup.isSample ? <SampleTag /> : null}
          </span>
        </div>

        <StatusLine as="p" tone="moss" className="mt-4 flex items-start gap-2 px-3 py-2 text-small font-medium">
          <IconCheck className="mt-0.5 size-3.5 shrink-0" strokeWidth={2} />
          <span className="min-w-0">
            You’re introduced. {startup.name} now has your name and Yale email.
          </span>
        </StatusLine>
        <p className="mt-3 text-small text-ink-2">The startup can email you to arrange a conversation. Reply with a different time if needed.</p>
        <div className="mt-2 flex items-center gap-3 text-label text-ink-3">
          {intro.respondedAt ? <span>Approved {timeAgo(intro.respondedAt)}</span> : null}
          {site ? (
            <a href={site.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-medium text-ink-2 underline decoration-line underline-offset-2 hover:text-ink">
              {site.host}
              <IconArrowUpRight className="size-3" />
            </a>
          ) : null}
        </div>
      </div>

      {/* The card ends on its one question: was the first conversation worth continuing? */}
      <CardFoot className="mt-auto px-5 py-4 sm:px-6">
        <CheckIn intro={intro} />
      </CardFoot>
    </Raised>
  );
}

function CheckIn({ intro }: { intro: StudentIntro }) {
  const [act, pending, error] = useAct();
  const [worth, setWorth] = useState<boolean | null>(null);
  const [note, setNote] = useState("");
  const name = intro.startup.name;
  const mine = intro.checkIn.mine;
  const theirs = intro.checkIn.theirs;

  if (mine) {
    return (
      <div className="flex items-start gap-2.5">
        <span className={cx("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full", mine.worthContinuing ? "bg-moss text-on-moss" : "border border-line bg-raised text-ink-3")}>
          {mine.worthContinuing ? <IconCheck className="size-3" strokeWidth={2.6} /> : <IconClose className="size-3" strokeWidth={2} />}
        </span>
        <div className="min-w-0">
          <p className="text-small text-ink">You said it {mine.worthContinuing ? "was" : "wasn’t"} worth continuing.</p>
          {mine.note ? <p className="mt-1.5 border-l-2 border-line pl-3 text-small text-ink-2">{mine.note}</p> : null}
          <p className="mt-1.5 text-small text-ink-3">
            {theirs ? `${name} said it ${theirs.worthContinuing ? "was" : "wasn’t"} worth continuing.` : `${name} hasn’t answered yet.`}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <p className="text-small font-medium text-ink">Had a first conversation? Was it worth continuing?</p>
      <div className="mt-2.5 flex gap-1.5" role="radiogroup" aria-label="Was it worth continuing?">
        <Choice active={worth === true} onClick={() => setWorth(true)}>
          Yes
        </Choice>
        <Choice active={worth === false} onClick={() => setWorth(false)}>
          No
        </Choice>
      </div>
      <AnimatePresence initial={false}>
        {worth !== null ? (
          <motion.div key="more" className="overflow-hidden" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0, transition: fade }} transition={arrive}>
            <div className="pt-3">
              <TextArea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Anything to add? Optional." className="min-h-20 text-small" />
              <p className="mt-1.5 text-label text-ink-3">
                {name} sees your yes or no, but this note stays private.{worth === false ? " Answering no ends this intro and frees up a spot." : ""}
              </p>
              <div className="mt-3">
                <Button variant="secondary" size="sm" disabled={pending} onClick={() => act(() => submitCheckInAction(intro.id, "student", worth, note.trim()))}>
                  {pending ? "Sending" : "Send answer"}
                </Button>
              </div>
              <ErrorNote>{error}</ErrorNote>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function Choice({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cx(
        "inline-flex h-8 min-w-14 items-center justify-center gap-1 rounded-full border px-3.5 text-small font-medium transition-colors duration-150",
        active ? "border-ink bg-raised text-ink" : "border-line bg-raised text-ink-2 hover:border-ink-3 hover:text-ink",
      )}
    >
      {active ? <IconCheck className="size-3.5" strokeWidth={2} /> : null}
      {children}
    </button>
  );
}

/* ---------- earlier ---------- */

function whatHappened(i: StudentIntro): string {
  if (i.status === "declined") return "You declined";
  if (i.status === "withdrawn") return "You withdrew before answering";
  if (i.checkIn.mine && !i.checkIn.mine.worthContinuing) return "You said it wasn’t worth continuing";
  if (i.checkIn.theirs && !i.checkIn.theirs.worthContinuing) return `${i.startup.name} said it wasn’t worth continuing`;
  if (i.ending) return studentEndingLine(i.startup.name, i.ending);
  if (i.stage === "hired") return "You were hired";
  return "The intro ended";
}

function EarlierRow({ intro }: { intro: StudentIntro }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3">
      <span className="flex items-center gap-2.5">
        <StartupLogo name={intro.startup.name} logo={intro.startup.logo} size={20} />
        <span className="font-medium text-ink">{intro.startup.name}</span>
      </span>
      <span className="min-w-0 truncate text-small text-ink-3">{intro.role.title}</span>
      {intro.startup.isSample ? <SampleTag /> : null}
      <span className="ml-auto text-small text-ink-2">{whatHappened(intro)}</span>
      <span className="text-label tabular-nums text-ink-4">{timeAgo(intro.respondedAt ?? intro.requestedAt)}</span>
    </li>
  );
}
