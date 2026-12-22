"use client";

/**
 * One role, start to finish: say what you're looking for, watch Patron find people, read the shortlist.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { IconChevronRight, IconMapPin } from "../icons";
import type { LogoRef, Requirement, Role } from "@/core/types";
import type { FounderCandidate } from "@/match/views";
import type { MatchRunView } from "@/server/startups";
import { findPeopleAction, relaxRequirementAction, setNoteOnAction, updateRoleAction } from "@/app/actions";
import type { RoleNote } from "@/learning/learned";
import type { FounderNoteView } from "@/learning/lines";
import { Button, Card, Pill, buttonClass, cx, plural, roleTypeWord, timeAgo } from "../ui";
import { ErrorNote, arrive, fade, useAct, leave } from "../ui-client";
import { Arrive, Raised, Well } from "../kit";
import { Board, Head, PanelHead } from "../kit/tool";
import { useRun } from "../use-run";
import { CandidateShortlist } from "./candidate-shortlist";
import { CloseRole } from "./close-role";
import { asideCounts, EMPTY_FUNNEL, type FunnelState, MATCH_PACE, MatchFunnel, reduceMatch, settledFunnel } from "./match-funnel";
import { type RoleDraft, RoleEditor } from "./role-editor";

const fingerprint = (reqs: Requirement[]) => reqs.map((r) => `${r.id}|${r.kind}|${r.weight}|${r.text.trim()}`).join("\n");

const PREPARING: FunnelState = { ...EMPTY_FUNNEL, phase: "preparing" };

// Closing or reopening starts a new view, even when a tab was editing or following a search.
export function RoleWorkspace(props: React.ComponentProps<typeof RoleView>) {
  return <RoleView key={props.role.status === "closed" ? "closed" : "active"} {...props} />;
}

function RoleView({
  startup,
  role,
  run,
  finished = null,
  judged,
  candidates,
  startEditing,
  notes = [],
  suggestions = [],
}: {
  startup: { id: string; name: string; verified: boolean; isSample?: boolean; logo?: LogoRef | null };
  role: Role;
  run: MatchRunView | null;
  /** The last search that finished (often `run` itself). Its results are what `candidates` holds. */
  finished?: MatchRunView | null;
  /** The requirements the shortlist on screen was read against. null for searches from before this was kept. */
  judged: Requirement[] | null;
  candidates: FounderCandidate[];
  /** Open on the requirements instead of the latest search. */
  startEditing?: boolean;
  /** Notes from this role's feedback that searches use now. */
  notes?: RoleNote[];
  /** Open suggestions from this role's feedback, for the editor. */
  suggestions?: FounderNoteView[];
}) {
  const router = useRouter();
  const [act, busy, error] = useAct();
  const closed = role.status === "closed";
  const [view, setView] = useState<"edit" | "match">(closed || (run && role.status !== "draft" && !startEditing) ? "match" : "edit");
  const [preparing, setPreparing] = useState(false);
  // The search being watched live. A search already running when the page opens is picked up too.
  const [following, setFollowing] = useState<string | null>(!closed && run?.status === "running" ? run.id : null);
  // The search that was on the page when a new one was started here. Until the page catches up, its
  // results are the old ones and must not be shown as the new search's.
  const [prior, setPrior] = useState<string | null>(null);
  // A search that didn't finish, which the founder stepped back from to look at the last one that did.
  // `backTo` is the finished search they went back to, so the note only shows above that one.
  const [stepped, setStepped] = useState<{ id: string; note: string; backTo: string | null } | null>(null);
  // What the founder wrote, kept until it is saved, so a save that fails hands it back instead of losing it.
  const [kept, setKept] = useState<RoleDraft | null>(null);
  // Results that arrived while the founder watched come in one after another; saved ones are just there.
  const fresh = !!following;
  // "How the search went" is open: the whole funnel in place of the strip.
  const [detail, setDetail] = useState(false);

  const { events } = useRun(following, {
    owner: role.id,
    pace: (e) => MATCH_PACE[e.type] ?? 200,
    onDone: () => router.refresh(),
  });
  const live = useMemo(() => (following ? reduceMatch(events) : null), [following, events]);

  // The watched search is over, and the page's latest search is a different one that isn't the one it
  // replaced: another tab started it. Watch that one if it is still going, otherwise show what the page has.
  const over = live?.phase === "done" || live?.phase === "failed";
  if (following && over && run && run.id !== following && run.id !== prior) setFollowing(run.status === "running" ? run.id : null);

  // Nothing is being watched and the page says a search is running (another tab started it): watch it.
  if (!closed && !following && !preparing && run?.status === "running" && run.id !== stepped?.id) setFollowing(run.id);

  // The live search is over and the page has that search's finished results, not an earlier one's. The
  // saved search wins over the live feed: a feed that lost its connection can end in "failed" for a
  // search that in fact finished.
  const settled = !!following && over && !!run && run.id === following && run.status === "done";
  // The search is over but the page doesn't have its results yet (a refresh can land a moment early): ask
  // again, for about a minute. After that, say so instead of waiting forever.
  const [gaveUp, setGaveUp] = useState<string | null>(null);
  const stuck = !!following && gaveUp === following && !settled;
  // A search that failed is over too: the founder gets Search again and Edit back.
  const failedLive = !!following && !settled && (live?.phase === "failed" || stuck);
  const searching = preparing || (!!following && !settled && !failedLive);

  const awaiting = !!following && live?.phase === "done" && !settled && !stuck;
  useEffect(() => {
    if (!awaiting) return;
    let asked = 0;
    const t = setInterval(() => {
      asked += 1;
      if (asked > 24) {
        clearInterval(t);
        setGaveUp(following);
      } else router.refresh();
    }, 2500);
    return () => clearInterval(t);
  }, [awaiting, following, router]);

  // The founder stepped back from a search that had gone quiet, and the server still calls it running: keep
  // checking for a few minutes, so a search that recovers and finishes shows up without a reload.
  const steppedRunning = !following && !preparing && !!stepped && run?.id === stepped.id && run.status === "running";
  useEffect(() => {
    if (!steppedRunning) return;
    let asked = 0;
    const t = setInterval(() => {
      asked += 1;
      if (asked > 72) clearInterval(t);
      else if (document.visibilityState === "visible") router.refresh();
    }, 5000);
    return () => clearInterval(t);
  }, [steppedRunning, router]);

  // While someone has been asked, keep looking for their answer so the reveal happens in front of the founder.
  const waiting = !closed && candidates.some((c) => c.intro?.status === "requested");
  useEffect(() => {
    if (!waiting || searching) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 4000);
    return () => clearInterval(t);
  }, [waiting, searching, router]);

  // Starts a search and watches it. `back` is where the founder lands if it can't start.
  const begin = (search: () => Promise<{ runId: string }>, back: "edit" | "match") => {
    setPreparing(true);
    setPrior(run?.id ?? null);
    setFollowing(null);
    setStepped(null);
    setView("match");
    act(
      async () => {
        try {
          return await search();
        } catch (e) {
          // A search that couldn't start sends the founder back to where they were, with the reason. The
          // page is fetched again too: the reason is often that something changed underneath it.
          setPreparing(false);
          setView(back);
          router.refresh();
          throw e;
        }
      },
      ({ runId }) => {
        setKept(null);
        setFollowing(runId);
        setPreparing(false);
      },
    );
  };
  const start = (draft: RoleDraft | null) => {
    if (draft) setKept(draft);
    begin(async () => {
      if (draft) await updateRoleAction(role.id, { title: draft.title, type: draft.type, location: draft.location, shortlistSize: draft.shortlistSize, spec: draft.spec });
      return findPeopleAction(role.id);
    }, "edit");
  };

  const sent = candidates.map((c) => c.alias);
  // The latest search failed and nothing is being watched: show the last search that finished, with a note.
  // A retry that fails (the model quota ran out, say) must never take a founder's shortlist away.
  // That covers a reload after a failure, and stepping back from one that failed (or stalled) in front of them.
  const older = finished && run && finished.id !== run.id ? finished : null;
  const idle = !preparing && !following;
  const fellBack = idle && !!older && (run?.status === "failed" || run?.id === stepped?.id);
  const shownRun = fellBack ? older : run;
  // What to say above the older results: the saved reason, or the one the founder was looking at when they stepped back.
  // Before the page has caught up, `run` is still the search they went back to; a newer search from another tab gets no note.
  const failureNote = fellBack ? ((run?.status === "failed" ? run.note : null) ?? stepped?.note ?? "It stopped before it was done.") : idle && stepped && run?.status === "done" && run.id === stepped.backTo ? stepped.note : null;
  // There is a finished search to go back to, other than the one being watched.
  const canStepBack = !!following && !!finished && finished.id !== following;
  const stepBack = () => {
    if (!following) return;
    setStepped({ id: following, note: live?.message ?? "It stopped before it was done.", backTo: finished?.id ?? null });
    setFollowing(null);
    router.refresh();
  };
  let funnel: FunnelState | null = null;
  if (preparing) funnel = PREPARING;
  else if (following && live) {
    if (settled) funnel = { ...live, phase: "done", message: null, sent, shortlisted: Math.max(live.shortlisted ?? 0, run?.shortlisted ?? 0, sent.length), aliases: [...live.aliases, ...sent.filter((a) => !live.aliases.includes(a))] };
    else if (stuck) funnel = { ...live, phase: "failed", message: "The search finished, but its results didn’t load. Reload the page to see them." };
    else funnel = live;
  }
  else if (shownRun && shownRun.status === "done") funnel = settledFunnel(shownRun, sent);
  else if (shownRun && shownRun.status === "failed") funnel = { ...PREPARING, phase: "failed", message: shownRun.note ?? "The last search stopped before it finished." };

  const showShortlist = !preparing && shownRun?.status === "done" && (!following || settled) && candidates.length > 0;
  const nobody = !preparing && shownRun?.status === "done" && (!following || settled) && candidates.length === 0;
  const requirements = role.spec.requirements;
  // The cards show the list each person was actually read against, even if the founder has edited it since.
  const shown = judged ?? requirements;
  const editedSince = !!judged && fingerprint(judged) !== fingerprint(requirements);
  const lost = shownRun?.status === "done" && shownRun.shortlisted > candidates.length ? shownRun.shortlisted - candidates.length : 0;
  // Nobody got as far as having their work read: a different message from "nobody cleared the bar".
  const noneOpen = nobody && !lost && (shownRun?.eligible ?? 0) === 0;
  // Why they were set aside: the student's own choice, or something else (already introduced for this role,
  // passed on before, at their limit of intros, no work switched on). The message only blames preferences for the first kind.
  const { byPreference: asideByChoice, other: asideOther } = asideCounts(shownRun?.filteredBy ?? {});
  const nonePublished = noneOpen && (shownRun?.pool ?? 0) === 0;

  // The one requirement that held the search back, when there is one.
  const shortfall = shownRun?.shortfall ?? null;
  // How many people this search was asked for, which can differ from the role's size now.
  // Searches saved before the size was recorded don't say, so the sentence leaves it out for those.
  const asked = shownRun?.shortlistSize ?? null;
  const blocker = shortfall?.blocker ?? null;
  const blockerText = blocker ? (shownRun?.requirements ?? requirements).find((r) => r.id === blocker.requirementId)?.text ?? null : null;
  // Some people did clear the bar, but Patron couldn't back up a summary of any of them, so it held them.
  const heldBack = nobody && !lost && !noneOpen && (shortfall?.cleared ?? 0) > 0;
  // One must have explains an empty search only when at least half the people read fell down on it.
  const stopped = nobody && !lost && !noneOpen && !heldBack && !!blocker && !!blockerText && blocker.missed * 2 >= blocker.of;
  // It can be relaxed in one click only if it is still on the list as a must have, and isn't the last one.
  const current = blocker ? requirements.find((r) => r.id === blocker.requirementId) : undefined;
  const canRelax = !!current && current.kind === "must" && current.text.trim() === blockerText?.trim() && requirements.filter((r) => r.kind === "must").length > 1;
  // Sends only which requirement to relax. The server changes the saved role, so nothing else in it can be overwritten from here.
  const relax = () => {
    if (!blocker || !blockerText || !canRelax) return;
    begin(() => relaxRequirementAction(role.id, blocker.requirementId, blockerText), "match");
  };
  // A note from this role that the search read for the requirement that stopped it, still saying the same thing.
  const blockerNote = blocker && blockerText ? notes.find((n) => n.requirementId === blocker.requirementId && (n.requirementText ?? "").trim() === blockerText.trim() && (shownRun?.noteIds ?? []).includes(n.id)) : undefined;
  const switchOff = () => {
    if (!blockerNote) return;
    begin(async () => {
      await setNoteOnAction(blockerNote.id, false);
      return findPeopleAction(role.id);
    }, "match");
  };
  const usedNotes = shownRun?.status === "done" ? (shownRun.noteIds?.length ?? 0) : 0;
  const notesLine = usedNotes ? (
    <p className="text-small text-ink-3">
      {usedNotes === 1 ? "This search used one note from your feedback." : `This search used ${usedNotes} notes from your feedback.`}{" "}
      <Link href={`/startup/${startup.id}/learned`} className={buttonClass("quiet", "sm")}>
        See them
      </Link>
    </p>
  ) : null;

  const failed = funnel?.phase === "failed" && !searching;
  const settledRun = !searching && !failed && shownRun?.status === "done";
  // The sentence that says why the list is shorter than what was asked for. It sits behind "How the search went".
  const shortLine =
    showShortlist && !lost && shortfall && candidates.length < (asked ?? role.shortlistSize)
      ? `${asked ? `You asked for up to ${asked === 2 ? "two" : "three"}. ` : ""}Patron read ${plural(shortfall.read, "person", "people")} closely and ${shortfall.cleared === 1 ? "one" : shortfall.cleared} cleared the bar.${
          blocker && blockerText ? ` The must have people missed most was "${blockerText}", and ${blocker.missed} of ${blocker.of} didn’t show it.` : ""
        }`
      : null;
  // A finished search is four tiles. The whole funnel, dots and reasons, is one click behind them.
  const whole = searching || failed || detail;

  return (
    <MotionConfig reducedMotion="user">
      <main>
        <Board>
          <Head
            back={{ href: `/startup/${startup.id}`, label: "All roles" }}
            title={role.title}
            aside={
              closed ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Pill>Closed</Pill>
                  {startup.isSample ? null : <CloseRole roleId={role.id} status={role.status} />}
                </div>
              ) : view === "match" && !searching ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant={failed ? "secondary" : "quiet"} onClick={() => setView("edit")}>
                    Edit what you’re looking for
                  </Button>
                  {failed ? null : (
                    <Button variant="secondary" disabled={busy || !startup.verified} onClick={() => start(null)}>
                      Search again
                    </Button>
                  )}
                  {startup.isSample ? null : <CloseRole roleId={role.id} status={role.status} />}
                </div>
              ) : !searching && !startup.isSample ? (
                <CloseRole roleId={role.id} status={role.status} />
              ) : undefined
            }
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <Pill>{roleTypeWord(role.type)}</Pill>
              {role.location ? (
                <Pill>
                  <IconMapPin className="-ml-0.5 size-3.5" />
                  {role.location}
                </Pill>
              ) : null}
              {view === "match" && !searching ? <Pill>{plural(requirements.length, "requirement")}</Pill> : null}
            </div>
          </Head>

        <AnimatePresence mode="wait" initial={false}>
          {view === "edit" ? (
            <motion.div key="edit" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4, transition: leave }} transition={arrive}>
              <>
                <RoleEditor
                  key={JSON.stringify([role.title, role.type, role.location, role.shortlistSize, role.spec])}
                  role={role}
                  restore={kept}
                  verified={startup.verified}
                  startupHref={`/startup/${startup.id}`}
                  hasShortlist={!!run}
                  suggestions={suggestions}
                  busy={busy}
                  error={error}
                  onSave={(draft) =>
                    act(
                      () => updateRoleAction(role.id, { title: draft.title, type: draft.type, location: draft.location, shortlistSize: draft.shortlistSize, spec: draft.spec }),
                      () => setKept(null),
                    )
                  }
                  onFind={(draft, changed) => start(changed ? draft : null)}
                  onCancel={
                    finished
                      ? () => {
                          setKept(null);
                          setView("match");
                          // Cancelling out of the editor after a search failed lands on the last results, not the failure.
                          if (failedLive && canStepBack) stepBack();
                        }
                      : undefined
                  }
                />
              </>
            </motion.div>
          ) : (
            <motion.div key="match" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4, transition: leave }} transition={arrive}>
              <>
                {failureNote && shownRun ? (
                  <Card className="mb-3 px-4 py-2.5 text-small text-ink-2">
                    Your latest search didn’t finish. {failureNote} Below is the last search that did{shownRun.finishedAt ? `, from ${timeAgo(shownRun.finishedAt)}` : ""}.
                  </Card>
                ) : null}
                {closed ? (
                  <Card className="mb-3 px-4 py-2.5 text-small text-ink-2">
                    {nobody ? "No one is available from the last search. " : ""}
                    Reopen this role to edit it, search for people or request an intro. Reopening won’t send any requests.
                  </Card>
                ) : editedSince && (showShortlist || nobody) ? (
                  <Card className="mb-3 px-4 py-2.5 text-small text-ink-2">You’ve changed what you’re looking for since this search, which used your earlier list. Search again to use the new one.</Card>
                ) : null}

                {/* The search. While it runs (or when it stopped) it is the whole funnel. Once it is done it is a row of four counts, and the funnel is one click away. */}
                {funnel ? (
                  <section aria-label="How the search went">
                    {searching || failed ? (
                      <div className="mb-3">
                        <PanelHead title={searching ? "Finding people" : "The search stopped"} />
                      </div>
                    ) : null}
                    {/* The switch sits above what it changes, so it stays under the pointer when the funnel opens. */}
                    {settledRun ? (
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-1">
                        <button
                          type="button"
                          aria-expanded={detail}
                          onClick={() => setDetail((v) => !v)}
                          className="group -ml-1 inline-flex items-center gap-1 rounded-sm text-small font-medium text-ink-2 transition-colors hover:text-ink"
                        >
                          <IconChevronRight className={cx("size-3.5 text-ink-3 transition-transform duration-200 ease-out-soft group-hover:text-ink motion-reduce:transition-none", detail && "rotate-90")} />
                          How the search went
                        </button>
                        {showShortlist ? notesLine : null}
                      </div>
                    ) : null}
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.div key={whole ? "whole" : "strip"} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: leave }} transition={fade}>
                        <MatchFunnel look={whole ? "card" : "strip"} id={following ?? shownRun?.id ?? "search"} state={funnel} requirements={requirements.length} held={heldBack} />
                        {settledRun && detail && shortLine ? <p className="mt-3 max-w-[90ch] px-1 text-small text-ink-2">{shortLine}</p> : null}
                      </motion.div>
                    </AnimatePresence>
                  </section>
                ) : null}

                {!searching ? <ErrorNote>{error}</ErrorNote> : null}

                {failed && !closed ? (
                  <div className="mt-5 flex flex-wrap items-center gap-2">
                    <Button variant="primary" disabled={busy || !startup.verified} onClick={() => start(null)}>
                      Try the search again
                    </Button>
                    {canStepBack ? (
                      <Button variant="quiet" onClick={stepBack}>
                        Back to your last results
                      </Button>
                    ) : null}
                  </div>
                ) : null}

                {/* The people: what the founder came for, so they start on the first screen. */}
                {showShortlist ? (
                  <section className="mt-7">
                    <PanelHead
                      wide
                      title={candidates.length === 1 ? "One person worth meeting" : `${candidates.length === 2 ? "Two" : "Three"} people worth meeting`}
                      hint={
                        <>
                          {candidates.length === 1 ? "They cleared your must haves." : "Closest match first, and everyone here cleared your must haves."}
                          {/* Once everyone here has said yes, there is no hidden name left to explain. */}
                          {candidates.every((c) => c.revealed) ? "" : candidates.length === 1 ? " Their name stays hidden until they approve your intro." : " Names stay hidden until each person approves your intro."}
                          {lost ? ` ${plural(lost, "person", "people")} from this search ${lost === 1 ? "is" : "are"} no longer available.` : ""}
                        </>
                      }
                    />
                    <div className="mt-4">
                      <CandidateShortlist candidates={candidates} requirements={shown} startupId={startup.id} fresh={fresh} roleClosed={closed} />
                    </div>
                  </section>
                ) : null}

                {/* Nobody was sent: say why, and offer the quickest way to a search that finds someone. */}
                {nobody && !closed ? (
                  <Arrive as="section" i={2} className="mt-7 max-w-[760px]">
                    <PanelHead
                      title={lost ? "Nobody from this search is available any more" : noneOpen ? (nonePublished ? "No student has published a profile yet" : asideOther ? "Nobody is available for this role right now" : "Nobody is open to a role like this right now") : heldBack ? "Nobody to send this time" : "Nobody cleared the bar this time"}
                    />
                    <p className="mt-1.5 max-w-[72ch] text-ink-2">
                      {lost
                        ? "The people Patron sent have since changed what they share or who they are open to. Search again to see who fits now."
                        : noneOpen
                          ? nonePublished
                            ? "Patron only matches students who chose to be visible, and none have published yet. Search again once they have."
                            : asideOther
                              ? `Every published student was set aside before Patron read any work. ${asideByChoice ? `${asideByChoice} asked for a different kind of role or company. ` : ""}${asideByChoice ? (asideOther === 1 ? "The other one isn’t" : `The other ${asideOther} aren’t`) : asideOther === 1 ? "The only one isn’t" : `None of the ${asideOther} are`} available for this role right now, for example because they’re already in touch with you about it or have all the intros they can take.`
                              : "Every published student was set aside before Patron read any work, because what they asked for doesn’t fit this role or a company like yours. Patron doesn’t override a student’s preferences."
                          : heldBack
                            ? `${shortfall?.cleared === 1 ? "One person" : `${shortfall?.cleared} people`} cleared the bar, but Patron couldn’t write a summary of ${shortfall?.cleared === 1 ? "them" : "any of them"} that held up against the evidence, so it sent no one. Searching again usually fixes this.`
                            : `Patron read ${plural(shownRun?.judged ?? 0, "person", "people")} closely and none showed enough of what this role needs in work it could check. So Patron didn’t send anyone, because it only sends people who clear the bar.`}
                    </p>
                    {heldBack ? (
                      <div className="mt-5 flex flex-wrap gap-2">
                        <Button variant="primary" disabled={busy || !startup.verified} onClick={() => start(null)}>
                          Search again
                        </Button>
                      </div>
                    ) : stopped && blocker && blockerText ? (
                      <BlockerPanel
                        blocker={blocker}
                        text={blockerText}
                        onRelax={canRelax && !editedSince ? relax : undefined}
                        onEdit={() => setView("edit")}
                        note={blockerNote && !editedSince ? { text: blockerNote.text, onSwitchOff: switchOff } : undefined}
                      />
                    ) : (
                      <>
                        {!lost ? (
                          <p className="mt-3 max-w-[72ch] text-ink-2">
                            {noneOpen
                              ? "This can change as more students publish. If the role could also be an internship or full-time, changing that in the title and details widens who is open to it."
                              : "Two things usually help. You can turn a must have into a nice to have, or rewrite a requirement as something a student could have done already."}
                          </p>
                        ) : null}
                        <div className="mt-5 flex gap-2">
                          <Button variant="primary" onClick={() => setView("edit")}>
                            Edit what you’re looking for
                          </Button>
                        </div>
                      </>
                    )}
                    {notesLine ? <div className="mt-4">{notesLine}</div> : null}
                  </Arrive>
                ) : null}
              </>
            </motion.div>
          )}
        </AnimatePresence>
        </Board>
      </main>
    </MotionConfig>
  );
}

/** The one must have that held a search back, with the quickest way past it. */
export function BlockerPanel({
  blocker,
  text,
  onRelax,
  onEdit,
  note,
}: {
  blocker: { missed: number; of: number };
  text: string;
  /** Present only when the requirement can be turned into a nice to have in one step. */
  onRelax?: () => void;
  onEdit: () => void;
  /** A note from the founder's feedback that this search read for the requirement. */
  note?: { text: string; onSwitchOff: () => void };
}) {
  const everyone = blocker.missed >= blocker.of;
  const most = blocker.missed * 2 > blocker.of;
  return (
    <Raised className="mt-5 p-5 md:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-small font-medium text-ink-3">{everyone ? "What stopped everyone" : most ? "What stopped most of them" : "The most common gap"}</p>
        <Pill>Must have</Pill>
      </div>
      <p className="mt-2.5 max-w-[58ch] text-heading font-semibold text-ink">{text}</p>
      <p className="mt-1.5 text-ink-2">{everyone ? `None of the ${blocker.of} people Patron read showed this in work it could check.` : `${blocker.missed} of the ${blocker.of} people Patron read didn’t show this in work it could check.`}</p>
      {note ? (
        <Well className="mt-4 px-3.5 py-3">
          <p className="text-label text-ink-3">Patron read this requirement with a note from your feedback.</p>
          <p className="mt-1 text-small text-ink">{note.text}</p>
        </Well>
      ) : null}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        {onRelax ? (
          <Button variant="primary" onClick={onRelax}>
            <span className="sm:hidden">Relax it and search again</span>
            <span className="hidden sm:inline">Make it a nice to have and search again</span>
          </Button>
        ) : null}
        {note ? (
          <Button variant={onRelax ? "secondary" : "primary"} onClick={note.onSwitchOff}>
            Switch the note off and search again
          </Button>
        ) : null}
        <Button variant={onRelax || note ? "quiet" : "primary"} onClick={onEdit}>
          Edit what you’re looking for
        </Button>
      </div>
    </Raised>
  );
}
