import type { Metadata } from "next";
import Link from "next/link";
import "@/components/home/home.css";
import { After, Closing } from "@/components/home/after";
import { readFilm } from "@/components/home/film-manifest";
import { HeroFilm, type FilmLayout } from "@/components/home/hero-film";
import { Journey } from "@/components/home/journey";
import { Sides } from "@/components/home/sides";
import clips from "../../../public/film/clips.json";

export const metadata: Metadata = { title: "Patron - film hero test", robots: { index: false, follow: false } };

const LAYOUTS: ReadonlyArray<{ n: string; layout: FilmLayout; name: string }> = [
  { n: "1", layout: "beside", name: "Film beside the words" },
  { n: "2", layout: "wide", name: "Wide film under the headline" },
  { n: "3", layout: "full", name: "Words in white on a full-width film" },
  { n: "4", layout: "card", name: "Headline in white inside a film card" },
  { n: "5", layout: "melt", name: "Film fading into the page" },
];

type Search = { v?: string; grade?: string; play?: string; sides?: string };

/**
 * A test of the homepage with a film in the hero. Not linked from anywhere, and the real homepage is untouched.
 * Below the hero it is the same page. The numbers in the corner switch between the five layouts.
 *
 *   /home-film?v=1    the film beside the words (the same as no v)
 *   /home-film?v=2    a wide film under the headline
 *   /home-film?v=3    the words in white on a full-width film
 *   /home-film?v=4    the headline in white inside a film card
 *   /home-film?v=5    the film fading into the page
 *   &grade=0          the footage as shot, to compare with the look
 *   &play=0           starts on the still, as if paused
 *   &sides=1          bands behind the steps and, on very wide screens, their material in the margins
 */
export default async function HomeFilm({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const shown = LAYOUTS.find((layout) => layout.n === search.v) ?? LAYOUTS[0];
  // On the real homepage this is the one change: <Journey /> becomes <Sides><Journey /></Sides>.
  const steps = search.sides === "1" ? (
    <Sides>
      <Journey />
    </Sides>
  ) : (
    <Journey />
  );
  return (
    <main className="pb-24">
      <HeroFilm film={readFilm(clips)} graded={search.grade !== "0"} paused={search.play === "0"} layout={shown.layout} />
      <div className="mx-auto w-full max-w-[1200px] px-6">
        {steps}
        <After />
        <Closing />
      </div>
      <Switcher search={search} shown={shown.n} />
    </main>
  );
}

/** The row of numbers that flips between layouts. It is part of the test page only. */
function Switcher({ search, shown }: { search: Search; shown: string }) {
  const kept = Object.entries({ grade: search.grade, play: search.play, sides: search.sides }).filter((pair): pair is [string, string] => typeof pair[1] === "string");
  return (
    <nav aria-label="Hero layouts" className="hv2-switch">
      {LAYOUTS.map((layout) => (
        <Link key={layout.n} href={`/home-film?${new URLSearchParams([["v", layout.n], ...kept])}`} scroll={false} title={layout.name} aria-label={`Layout ${layout.n}: ${layout.name}`} aria-current={layout.n === shown ? "page" : undefined}>
          {layout.n}
        </Link>
      ))}
    </nav>
  );
}
