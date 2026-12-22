import "./home.css";
import clips from "../../../public/film/clips.json";
import { After, Closing } from "./after";
import { Arrivals, Band, BarTone } from "./bands";
import { readFilm } from "./film-manifest";
import { HeroFilm, HeroPicture } from "./hero-film";
import { Journey } from "./journey";
import { Replay } from "./replay";
import { Sides } from "./sides";
import { SectionSnap } from "./snap";

/**
 * The homepage with the film hero: what Patron is, over a film, then each step of it played out with sample
 * content. Every section sits in its own band, paper or night (see bands.tsx), and the scroll settles on the bands
 * and the steps (see snap.tsx; ?snap=0 turns that off).
 *
 * The sections are the same components the first homepage used. Their look here is a layer in home.css that only
 * applies inside `hv2-page`, so a page that renders them without it is unchanged.
 */
export function HomePage({
  graded = true,
  paused = false,
}: {
  /** Off shows the footage as it was shot, to compare with the look. */
  graded?: boolean;
  /** Starts the film on its still, as if the visitor had pressed pause. */
  paused?: boolean;
}) {
  // The hero holds on the opening take through its natural end. Keep the full edit in the manifest.
  const film = readFilm(clips);
  const campus = { ...film, shots: film.shots.slice(0, 1).map((shot) => ({ ...shot, length: 3600 })) };
  return (
    <main className="hv2-page">
      <HeroFilm film={campus} graded={graded} paused={paused} />
      <Band>
        <HeroPicture />
        <Sides>
          <Journey />
        </Sides>
      </Band>
      <Band id="runs" tone="night" className="hv2-band-screen">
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
      <SectionSnap />
    </main>
  );
}
