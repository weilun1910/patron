"use client";

/** What happens after an intro: the career office sees how matches turn out, in counts. Then who pays, and the ways in. */
import { useRef } from "react";
import { IconBuilding, IconCoin, IconLandmark, IconPerson } from "../icons";
import { FunnelBars, SplitBar } from "../ocs/bars";
import { useCalm, useReplay, useSeen, useSettled } from "./motion";
import { Door, Panel } from "./parts";
import { OUTCOMES } from "./sample";

/** How long the bars take to grow once the panel is seen. */
const GROWN = 1200;

export function After() {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useSeen(ref);
  const calm = useCalm();
  const replay = useReplay();
  const grown = useSettled(seen, GROWN, calm, replay.run);
  return (
    <section className="mt-24 border-t border-hairline pt-14 md:mt-28">
      <span className="inline-flex items-center gap-1.5 text-small font-medium text-ink-3">
        <IconLandmark className="size-4 shrink-0" />
        Career office
      </span>
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-x-16 gap-y-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <h2 className="max-w-[24ch] text-balance text-[1.625rem] font-semibold leading-[2rem] tracking-[-0.012em] text-ink sm:text-title">Yale&apos;s career office sees how it turns out.</h2>
        <p className="max-w-[54ch] text-body text-ink-2 lg:pt-1.5">Its dashboard counts every step from shortlist to hire and names the startups involved. A student never appears on it by name.</p>
      </div>
      <div ref={ref} className="mt-8">
        <Panel caption="The career office dashboard" replay={{ ...replay, done: grown }}>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
            <div>
              <p className="text-small font-semibold text-ink">From shortlist to hire</p>
              <p className="text-label text-ink-3">A founder can ask for an intro. Every step after that needs the student&apos;s yes.</p>
              <div className="mt-4 min-h-[383px] sm:min-h-[238px]">{seen ? <FunnelBars rows={OUTCOMES} /> : null}</div>
            </div>
            <div>
              <p className="text-small font-semibold text-ink">Worth continuing</p>
              <p className="text-label text-ink-3">After a first conversation, the student and the startup each say whether it was worth continuing.</p>
              <div className="mt-4 min-h-[110px] space-y-4">
                {seen ? (
                  <>
                    <Split label="Students" yes={5} no={1} />
                    <Split label="Startups" yes={4} no={2} />
                  </>
                ) : null}
              </div>
              <p className="mt-4 text-label text-ink-3">Each side answers on its own. These answers are how Patron checks that its matches work for both sides.</p>
            </div>
          </div>
        </Panel>
      </div>

      <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-x-16 gap-y-6 sm:grid-cols-2">
        <Point icon={<IconPerson className="size-4" />} title="Free for students">
          There&apos;s nothing to pay and nothing to apply to. You link your work and answer the intros you get.
        </Point>
        <Point icon={<IconCoin className="size-4" />} title="Startups pay when they hire">
          Posting and intros are free. Patron charges $1,000 only when someone a startup met through it joins.
        </Point>
      </div>
    </section>
  );
}

function Split({ label, yes, no }: { label: string; yes: number; no: number }) {
  return (
    <div>
      <p className="mb-1.5 flex items-baseline justify-between gap-3 text-small text-ink-2">
        <span>{label}</span>
        <span className="text-label text-ink-3">
          {yes} of {yes + no} said yes
        </span>
      </p>
      <SplitBar yes={yes} no={no} />
    </div>
  );
}

function Point({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3.5">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sunken text-ink-2">{icon}</span>
      <div>
        <p className="font-medium text-ink">{title}</p>
        <p className="mt-0.5 max-w-[48ch] text-small text-ink-2">{children}</p>
      </div>
    </div>
  );
}

export function Closing() {
  return (
    <section className="mt-20 border-t border-hairline pt-12 md:mt-24">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-16 gap-y-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div>
          <h2 className="text-[1.625rem] font-semibold leading-[2rem] tracking-[-0.012em] text-ink sm:text-title">Start from your side.</h2>
          <p className="mt-2 max-w-[40ch] text-ink-2">Each step above is a screen in the app. Open the side you&apos;d use.</p>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2">
          <Door href="/student" title="I'm a student" icon={IconPerson} line="Link your work once. Decide who gets to meet you." />
          <Door href="/startup" title="I'm hiring" icon={IconBuilding} line="Paste a job post. See up to three students whose work fits the role." />
          <Door href="/ocs" title="I'm at the career office" icon={IconLandmark} line="See startups, roles and intros in counts, with no student named." className="sm:col-span-2" />
        </div>
      </div>
      <p className="mt-14 border-t border-hairline pt-5 text-label text-ink-3">Patron is a proof of concept. Maya, Fernway, the job post and the career office&apos;s numbers are made up to show how it works. The two recordings are real runs of Patron, on made-up students and a made-up startup.</p>
    </section>
  );
}
