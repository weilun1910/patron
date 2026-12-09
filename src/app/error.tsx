"use client";

import { useEffect } from "react";
import { PlainPage } from "@/components/kit/plain";
import { Button, LinkButton } from "@/components/ui";

/**
 * Shown when a page throws while rendering. The details go to the console, never to the screen.
 * `retry` fetches the page again (plain `reset` would only replay the failed response).
 */
export default function PageError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <PlainPage
      title="Something went wrong on this page"
      lead="Try the page again. If it keeps happening, the app's database may not be running."
      actions={
        <>
          <Button variant="primary" onClick={() => retry()}>
            Try again
          </Button>
          <LinkButton href="/">Back to the start</LinkButton>
        </>
      }
    />
  );
}
