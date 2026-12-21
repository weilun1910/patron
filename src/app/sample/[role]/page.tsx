import { notFound } from "next/navigation";
import { pilotRole } from "@/core/pilot-auth";
import { SAMPLE_TABS } from "@/core/patron-sample";
import { SampleDashboard } from "@/components/sample-dashboard";

export default async function SamplePage({ params, searchParams }: {
  params: Promise<{ role: string }>;
  searchParams: Promise<{ tab?: string; candidate?: string }>;
}) {
  const role = pilotRole((await params).role);
  if (!role) notFound();
  const { tab: requested, candidate } = await searchParams;
  const tab = requested && SAMPLE_TABS[role].includes(requested) ? requested : SAMPLE_TABS[role][0];
  return <SampleDashboard role={role} tab={tab} candidateId={candidate} />;
}
