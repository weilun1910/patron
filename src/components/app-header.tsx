"use client";

import { Suspense } from "react";
import { usePathname } from "next/navigation";
import { DemoHeader } from "./demo-header";

export function AppHeader({ pilot }: { pilot: React.ReactNode }) {
  const path = usePathname();
  return path === "/demo" || path.startsWith("/demo/") ? <Suspense fallback={null}><DemoHeader /></Suspense> : pilot;
}
