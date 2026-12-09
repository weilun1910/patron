import type { Metadata } from "next";
import { Hanken_Grotesk, JetBrains_Mono, Newsreader } from "next/font/google";
import "./globals.css";
import { EntryNotice } from "@/components/entry-notice";
import { TopBar } from "@/components/top-bar";
import { loadDirectory } from "@/lib/directory";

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
        {directory.error ? (
          <div className="mx-auto mt-10 max-w-[720px] rounded-card border border-hairline bg-surface p-6">
            <p className="text-heading font-medium">Patron can&apos;t reach its database.</p>
            <p className="mt-1 text-ink-2">
              Start it with <code className="rounded bg-sunken px-1.5 py-0.5 font-mono text-label">npm run db</code> in another terminal, then reload this page.
            </p>
            <p className="mt-3 font-mono text-label text-ink-3">{directory.error}</p>
          </div>
        ) : (
          children
        )}
      </body>
    </html>
  );
}
