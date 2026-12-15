import type { Metadata } from "next";
import { Hanken_Grotesk, JetBrains_Mono, Newsreader } from "next/font/google";
import "./globals.css";
import { PilotHeader } from "@/components/pilot-header";
import { pilotSession } from "@/server/pilot-auth";

const hanken = Hanken_Grotesk({ variable: "--font-hanken", subsets: ["latin"], display: "swap" });
const newsreader = Newsreader({ variable: "--font-newsreader", subsets: ["latin"], display: "swap", style: ["normal", "italic"] });
const jetbrains = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "Patron",
  description: "Patron matches Yale students with small startups based on the work they've already done.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await pilotSession();
  return (
    <html lang="en" className={`${hanken.variable} ${newsreader.variable} ${jetbrains.variable} h-full`}>
      <body className="min-h-full bg-paper text-ink">
        <PilotHeader session={session} />
        {children}
      </body>
    </html>
  );
}
