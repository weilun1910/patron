"use client";

/**
 * Startups that asked to meet the student. Each request shows the role and the student's own work
 * the founder picked out. Approving is the only thing that releases the student's name.
 */
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { IconArrowUpRight, IconCheck, IconClose, IconMapPin } from "../icons";
import type { StudentIntro } from "@/match/views";
import { studentEndingLine } from "@/intros/lines";
import { respondToIntroAction, submitCheckInAction } from "@/app/actions";
import { Button, Card, EmptyState, Eyebrow, LinkButton, Pill, SampleTag, TextArea, Title, cx, plural, roleTypeWord, stageWord, timeAgo } from "../ui";
import { ErrorNote, arrive, fade, useAct } from "../ui-client";
import { StartupLogo } from "../faces";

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
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="max-w-[640px]">
          <Title>Startups that want to meet you</Title>
          <p className="mt-1.5 text-ink-2">A founder only sees your name if you approve. Until then they know you as an anonymous candidate.</p>
        </div>
        <Meter active={active} cap={cap} />
      </div>

      {intros.length === 0 ? (
        <EmptyState
          className="mt-9"
          title="No intros yet"
          action={published ? null : <LinkButton href={`/student/${studentId}`}>Go to Your work</LinkButton>}
        >
          <p>Startups ask for an intro after reading an anonymized shortlist for one of their roles. Nothing arrives until your profile is published.</p>
          <p className="mt-2 text-small text-ink-3">
            {published ? "You're published, so a request will show up here as soon as a founder asks." : "You haven't published yet. Do it from Your work when you're happy with what Patron found."}
          </p>
        </EmptyState>
      ) : (
        <div className="mt-9 flex flex-col gap-10">
          <AnimatePresence initial={false}>
            {waiting.length ? (
              <motion.section key="waiting" className="overflow-hidden" exit={fold(40)}>
                <GroupLabel count={waiting.length}>Waiting for your answer</GroupLabel>
                <div className="flex flex-col gap-4">
                  <AnimatePresence initial={false}>
                    {waiting.map((i) => (
                      <motion.div key={i.id} className="overflow-hidden" exit={fold(16)}>
                        <fieldset disabled={readOnly(i)} className="min-w-0">
                          <WaitingCard intro={i} />
                        </fieldset>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              </motion.section>
            ) : null}

            {introduced.length ? (
              <motion.section key="introduced" className="overflow-hidden" initial={closed} animate={open} exit={fold(40)}>
                <GroupLabel count={introduced.length}>Introduced</GroupLabel>
                <div className="grid gap-4 lg:grid-cols-2">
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
              </motion.section>
            ) : null}

            {earlier.length ? (
              <motion.section key="earlier" className="overflow-hidden" initial={closed} animate={open} exit={fold(40)}>
                <GroupLabel count={earlier.length}>Earlier</GroupLabel>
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

function Meter({ active, cap }: { active: number; cap: number }) {
  return (
    <div className="flex items-center gap-2.5" title={`You can have up to ${cap} intros going at once`}>
      <span className="flex items-center gap-1" aria-hidden>
        {Array.from({ length: cap }, (_, i) => (
          <span key={i} className={cx("size-2 rounded-full transition-colors duration-300", i < active ? "bg-ink" : "bg-hairline")} />
        ))}
      </span>
      <span className="text-small tabular-nums text-ink-2">
        {active} of {cap} active intros
      </span>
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
    <Card as="article" className="p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <StartupLogo name={startup.name} logo={startup.logo} size={40} />
          <h3 className="pt-1.5 text-heading font-semibold text-ink">{intro.message}</h3>
        </div>
        <span className="mt-1 flex shrink-0 items-center gap-2">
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

      <div className="mt-6 grid gap-8 md:grid-cols-2">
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
              <p className="mt-4 text-label font-medium text-ink-3">What you&apos;d do in the first months</p>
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
            <figure className="mt-5 border-l-2 border-line pl-3.5">
              <blockquote className="text-small leading-relaxed text-ink">{intro.founderNote}</blockquote>
              <figcaption className="mt-1 text-label text-ink-3">From the founder</figcaption>
            </figure>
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
                        <li key={e.evidenceId} className="rounded-control bg-sunken/70 px-3 py-2">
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
                        </li>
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

      <div className="mt-6 border-t border-hairline pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="approve" disabled={pending || !intro.canApprove} onClick={() => respond(true)}>
            <IconCheck className="size-3.5" strokeWidth={2} />
            {pending && choice === "approve" ? "Approving" : "Approve intro"}
          </Button>
          <Button variant="quiet" disabled={pending} onClick={() => respond(false)}>
            {pending && choice === "decline" ? "Declining" : "Decline"}
          </Button>
        </div>
        {!intro.canApprove ? (
          <p className="mt-2.5 text-small text-ink-2">You already have {intro.cap} active intros, which is the most you can have at once. When one of them ends you can approve this one.</p>
        ) : null}
        <p className="mt-2 text-label text-ink-3">
          Approving shares your name, Yale email and full profile with {startup.name}. Declining shares nothing, and they aren&apos;t told why.
        </p>
        <ErrorNote>{error}</ErrorNote>
      </div>
    </Card>
  );
}

/* ---------- introduced ---------- */

function IntroducedCard({ intro }: { intro: StudentIntro }) {
  const { startup, role } = intro;
  const site = siteLink(startup.website);
  const stage = STAGE_DONE[intro.stage];
  return (
    <Card as="article" className="flex h-full flex-col p-6">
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

      <p className="mt-4 flex items-start gap-2 rounded-control bg-moss-soft px-3 py-2 text-small font-medium text-moss-ink">
        <IconCheck className="mt-0.5 size-3.5 shrink-0" strokeWidth={2} />
        You&apos;re introduced. {startup.name} now has your name and Yale email.
      </p>
      <div className="mt-2 flex items-center gap-3 text-label text-ink-3">
        {intro.respondedAt ? <span>Approved {timeAgo(intro.respondedAt)}</span> : null}
        {site ? (
          <a href={site.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-medium text-ink-2 underline decoration-line underline-offset-2 hover:text-ink">
            {site.host}
            <IconArrowUpRight className="size-3" />
          </a>
        ) : null}
      </div>

      <div className="mt-auto pt-5">
        <div className="border-t border-hairline pt-4">
          <CheckIn intro={intro} />
        </div>
      </div>
    </Card>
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
        <span className={cx("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full", mine.worthContinuing ? "bg-moss text-white" : "bg-sunken text-ink-3")}>
          {mine.worthContinuing ? <IconCheck className="size-3" strokeWidth={2.6} /> : <IconClose className="size-3" strokeWidth={2} />}
        </span>
        <div className="min-w-0">
          <p className="text-small text-ink">You said it {mine.worthContinuing ? "was" : "wasn't"} worth continuing.</p>
          {mine.note ? <p className="mt-1.5 border-l-2 border-line pl-3 text-small text-ink-2">{mine.note}</p> : null}
          <p className="mt-1.5 text-small text-ink-3">
            {theirs ? `${name} said it ${theirs.worthContinuing ? "was" : "wasn't"} worth continuing.` : `${name} hasn't answered yet.`}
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
  if (i.checkIn.mine && !i.checkIn.mine.worthContinuing) return "You said it wasn't worth continuing";
  if (i.checkIn.theirs && !i.checkIn.theirs.worthContinuing) return `${i.startup.name} said it wasn't worth continuing`;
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
