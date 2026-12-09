import type { Metadata } from "next";
import "@/components/home-v2/home-v2.css";
import { After, Closing } from "@/components/home-v2/after";
import { Hero } from "@/components/home-v2/hero";
import { Journey } from "@/components/home-v2/journey";

export const metadata: Metadata = {
  title: "How Patron works",
  description: "From a student's repo to an intro a founder asked for, step by step, with sample data.",
};

/** A longer homepage, kept apart from the current one at `/` so the two can be compared. Everything on it is sample content. */
export default function HomeV2() {
  return (
    <main className="mx-auto w-full max-w-[1200px] px-6 pb-24">
      <Hero />
      <Journey />
      <After />
      <Closing />
    </main>
  );
}
