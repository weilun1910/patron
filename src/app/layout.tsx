import type { Metadata } from "next";
import { Hanken_Grotesk, JetBrains_Mono, Newsreader } from "next/font/google";
import "./globals.css";
import { DbGate } from "@/components/db-gate";
import { EntryNotice } from "@/components/entry-notice";
import { TopBar } from "@/components/top-bar";
import { loadDirectory } from "@/lib/directory";
import Link from "next/link";
import { privateReposState } from "@/ingest/github-app";

const hanken = Hanken_Grotesk({ variable: "--font-hanken", subsets: ["latin"], display: "swap" });
const newsreader = Newsreader({ variable: "--font-newsreader", subsets: ["latin"], display: "swap", style: ["normal", "italic"] });
const jetbrains = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "Patron",
  description: "Patron matches Yale students with small startups based on the work they've already done.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const directory = await loadDirectory();
  return (
    <html lang="en" className={`${hanken.variable} ${newsreader.variable} ${jetbrains.variable} h-full`}>
      <body className="min-h-full bg-paper text-ink">
        <TopBar startups={directory.startups} />
        <EntryNotice />
        {/* With the database down the home page still renders, and its error text stays on the laptop. */}
        {directory.error ? (
          <DbGate error={process.env.VERCEL ? "" : directory.error} local={!process.env.VERCEL}>
            {children}
          </DbGate>
        ) : (
          children
        )}
        {/* Only with private repos on, so a copy without the GitHub App looks as it did before them. */}
        {privateReposState().on ? (
          <footer className="mx-auto w-full max-w-[1200px] px-6 pb-10 text-label text-ink-3">
            <Link href="/privacy" className="hover:text-ink">
              How Patron handles your data
            </Link>
          </footer>
        ) : null}
      </body>
    </html>
  );
}
