import type { Metadata } from "next";
import "@/components/home/home.css";
import { After, Closing } from "@/components/home/after";
import { Arrivals, Band, BarTone } from "@/components/home/bands";
import { readFilm } from "@/components/home/film-manifest";
import { HeroFilm, HeroPicture } from "@/components/home/hero-film";
import { Journey } from "@/components/home/journey";
import { Replay } from "@/components/home/replay";
import { Sides } from "@/components/home/sides";
import clips from "../../../public/film/clips.json";

export const metadata: Metadata = { title: "Patron - film hero test", robots: { index: false, follow: false } };

type Search = { grade?: string; play?: string };

/**
 * A test of the homepage with a film behind the hero and the rest of the page built to go with it. Not linked from
 * anywhere, and the real homepage is untouched: the sections are the same components, and their new look is a
 * layer in home.css that only applies inside this page's `hv2-page`.
 *
 *   /home-film          the page
 *   ?grade=0            the footage as shot, to compare with the look
 *   ?play=0             starts on the still, as if paused
 */
export default async function HomeFilm({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  return (
    <main className="hv2-page">
      <HeroFilm film={readFilm(clips)} graded={search.grade !== "0"} paused={search.play === "0"} />
      <Band>
        <HeroPicture className="pb-14 lg:hidden" />
        <Sides>
          <Journey />
        </Sides>
      </Band>
      <Band tone="night" className="hv2-band-screen">
        <Replay />
      </Band>
      <Band>
        <After />
      </Band>
      <Band tone="night">
        <Closing />
      </Band>
      <Arrivals />
      <BarTone />
    </main>
  );
}
