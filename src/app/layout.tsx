import type { Metadata } from "next";
import { JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { PilotHeader } from "@/components/pilot-header";
import { AppHeader } from "@/components/app-header";
import { pilotSession } from "@/server/pilot-auth";

const jetbrains = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "Patron",
  description: "Patron matches Yale students with early-stage tech startups, based on the work they've already done.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await pilotSession();
  return (
    <html lang="en" className={`${jetbrains.variable} h-full`}>
      <body className="min-h-full bg-paper text-ink">
        <AppHeader pilot={<PilotHeader session={session} />} />
        {children}
      </body>
    </html>
  );
}
