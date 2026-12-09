import "@/components/home/home.css";
import { After, Closing } from "@/components/home/after";
import { Hero } from "@/components/home/hero";
import { Journey } from "@/components/home/journey";
import { Replay } from "@/components/home/replay";

/** The homepage: what Patron is, then each step of it played out with sample content. */
export default function Home() {
  return (
    <main className="mx-auto w-full max-w-[1200px] px-6 pb-24">
      <Hero />
      <Journey />
      <Replay />
      <After />
      <Closing />
    </main>
  );
}
