"use client";

import { useEffect } from "react";
import { Button, EmptyState, LinkButton, Page } from "@/components/ui";

/**
 * Shown when a page throws while rendering. The details go to the console, never to the screen.
 * `retry` fetches the page again (plain `reset` would only replay the failed response).
 */
export default function PageError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <Page narrow>
      <div className="pt-16">
        <EmptyState
          title="Something went wrong on this page"
          action={
            <div className="flex items-center gap-2">
              <Button variant="primary" onClick={() => retry()}>
                Try again
              </Button>
              <LinkButton href="/">Back to the start</LinkButton>
            </div>
          }
        >
          Try the page again. If it keeps happening, the app&apos;s database may not be running.
        </EmptyState>
      </div>
    </Page>
  );
}
