import type { Metadata } from "next";
import { JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { PilotHeader } from "@/components/pilot-header";
import { AppHeader } from "@/components/app-header";
import { appOrigin } from "@/core/pilot-auth";
import { pilotSession } from "@/server/pilot-auth";

const jetbrains = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(appOrigin() ?? `http://localhost:${Number(process.env.PORT) || 3000}`),
  title: "Patron",
  description: "Yale students matched with early-stage tech startups; founders see your work with permission.",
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
