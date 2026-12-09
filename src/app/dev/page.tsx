import { notFound } from "next/navigation";
import { Playground } from "@/components/dev/playground";

/**
 * A place to work on the search animation and the shortlist without spending a model call.
 * Everything here is made up and nothing is saved. Not linked from the app, and off in production.
 */
export default async function DevPage({ searchParams }: { searchParams: Promise<{ play?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  // /dev?play=three (or nobody, failed) starts that replay as the page opens. Used for screenshots.
  const { play } = await searchParams;
  return <Playground play={play === "three" || play === "nobody" || play === "failed" ? play : undefined} />;
}
