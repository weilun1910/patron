import type { Metadata } from "next";
import { HomePage } from "@/components/home/home-page";

export const metadata: Metadata = { title: "Patron - film hero test", robots: { index: false, follow: false } };

type Search = { grade?: string; play?: string };

/**
 * The homepage with the film hero, at its own address until it replaces `/`. Not linked from anywhere. To make it
 * the homepage, render <HomePage /> from src/app/page.tsx and delete this folder.
 *
 *   /home-film          the page
 *   ?grade=0            the footage as shot, to compare with the look
 *   ?play=0             starts on the still, as if paused
 */
export default async function HomeFilm({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  return <HomePage graded={search.grade !== "0"} paused={search.play === "0"} />;
}
