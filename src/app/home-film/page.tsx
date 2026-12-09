import type { Metadata } from "next";
import "@/components/home/home.css";
import { After, Closing } from "@/components/home/after";
import { BarTone } from "@/components/home/bands";
import { readFilm } from "@/components/home/film-manifest";
import { HeroFilm, HeroPicture } from "@/components/home/hero-film";
import { Journey } from "@/components/home/journey";
import { Replay } from "@/components/home/replay";
import { Sides } from "@/components/home/sides";
import clips from "../../../public/film/clips.json";

export const metadata: Metadata = { title: "Patron - film hero test", robots: { index: false, follow: false } };

type Search = { grade?: string; play?: string };

/**
 * A test of the homepage with a film behind the hero. Not linked from anywhere, and the real homepage is untouched.
 *
 *   /home-film          the page
 *   ?grade=0            the footage as shot, to compare with the look
 *   ?play=0             starts on the still, as if paused
 */
export default async function HomeFilm({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  return (
    <main className="hv2-page pb-24">
      <HeroFilm film={readFilm(clips)} graded={search.grade !== "0"} paused={search.play === "0"} />
      <div className="mx-auto w-full max-w-[1200px] px-6">
        <HeroPicture className="pt-10 lg:hidden" />
        <Sides>
          <Journey />
        </Sides>
        <Replay />
        <After />
        <Closing />
      </div>
      <BarTone />
    </main>
  );
}
