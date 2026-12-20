"use client";

/**
 * Three questions for the first conversation, written on request from the reasons the founder already sees. Nothing
 * is written until the founder asks, so an intro nobody prepares for costs no model call.
 */
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { conversationGuideAction } from "@/app/actions";
import { GUIDE_LABEL, type GuideQuestion } from "@/intros/guide-lines";
import { Button } from "../ui";
import { ErrorNote, arrive, useAct } from "../ui-client";
import { Panel } from "../kit/tool";

export function ConversationGuide({ introId }: { introId: string }) {
  const [act, pending, error] = useAct();
  const [questions, setQuestions] = useState<GuideQuestion[] | null>(null);
  return (
    <Panel className="mt-4" title="Before you talk" hint="Three questions about their work: whether it was theirs, how they decide, and whether it would carry over to this role.">
      <AnimatePresence initial={false} mode="wait">
        {questions === null ? (
          <motion.div key="ask" exit={{ opacity: 0 }} transition={arrive}>
            <Button variant="secondary" disabled={pending} onClick={() => act(() => conversationGuideAction(introId), (q) => setQuestions(q))}>
              {pending ? "Writing questions" : "Suggest three questions"}
            </Button>
            <ErrorNote>{error}</ErrorNote>
          </motion.div>
        ) : questions.length ? (
          <motion.ol key="list" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={arrive} className="space-y-5">
            {questions.map((q) => (
              <li key={q.kind} className="max-w-[66ch]">
                <p className="text-label font-medium text-ink-3">{GUIDE_LABEL[q.kind]}</p>
                <p className="mt-1 font-medium leading-snug text-ink">{q.question}</p>
                <p className="mt-1 text-small text-ink-2">Listen for: {q.listenFor.charAt(0).toLowerCase() + q.listenFor.slice(1)}</p>
              </li>
            ))}
          </motion.ol>
        ) : (
          <motion.p key="none" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-small text-ink-2">
            Patron couldn&apos;t write questions it was sure about this time. The reasons above are still a good place to start.
          </motion.p>
        )}
      </AnimatePresence>
    </Panel>
  );
}
