"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { claimOwnershipAction } from "@/app/actions";
import { EmptyState, LinkButton, Title } from "@/components/ui";

export function ClaimKey({ subjectId }: { subjectId: string }) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const key = window.location.hash.replace(/^#/, "");
    // Take the key out of the address bar and history straight away.
    window.history.replaceState(null, "", window.location.pathname);
    let stop = false;
    const go = async () => {
      if (!key) return setProblem("This link is missing its key. Copy the whole edit link, including the part after the # sign, and open it again.");
      try {
        const { href } = await claimOwnershipAction(subjectId, key);
        if (!stop) router.replace(href);
      } catch (e) {
        if (!stop) setProblem(e instanceof Error ? e.message : "This edit link doesn't work.");
      }
    };
    void go();
    return () => {
      stop = true;
    };
  }, [subjectId, router]);

  if (!problem) {
    return (
      <div>
        <Title>Opening it for you</Title>
        <p className="mt-1.5 text-ink-2">Patron is checking your edit link. This takes a second.</p>
      </div>
    );
  }
  return (
    <EmptyState title="This edit link doesn't work" action={<LinkButton href="/">Go to the home page</LinkButton>}>
      {problem}
    </EmptyState>
  );
}
