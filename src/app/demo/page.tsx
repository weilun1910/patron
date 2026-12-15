import Image from "next/image";
import Link from "next/link";
import { HomePage } from "@/components/home/home-page";
import { DemoStudentProfile } from "@/components/home/sample-profile-explorer";

const previews = [
  ["student-work", "Student work and evidence"],
  ["student-preview", "Student privacy preview"],
  ["shortlist", "Startup shortlist"],
  ["learned", "Startup feedback and notes"],
  ["ocs", "Yale OCS dashboard"],
] as const;

export default function DemoPage() {
  return (
    <>
      <DemoStudentProfile />
      <HomePage />
      <section className="mx-auto max-w-[1200px] px-6 py-16" aria-labelledby="previews">
        <h2 id="previews" className="font-serif text-chapter text-ink">Explore the dashboards</h2>
        <p className="mt-2 text-body text-ink-2">View sample screens from each part of Patron. Sign in to use a dashboard.</p>
        <div className="mt-6 grid gap-5 md:grid-cols-2">
          {previews.map(([file, label]) => <figure key={file} className="overflow-hidden rounded-card border border-hairline bg-raised">
            <Image src={`/demo-previews/${file}.png`} alt={label} width={1440} height={1100} className="h-auto w-full" />
            <figcaption className="px-5 py-3 text-heading font-medium text-ink">{label}</figcaption>
          </figure>)}
        </div>
        <div className="mt-8 flex flex-wrap gap-4 text-small font-medium text-ink">
          <Link href="/login/students">Student sign-in</Link><Link href="/login/startups">Startup sign-in</Link><Link href="/login/ocs">OCS sign-in</Link>
        </div>
      </section>
    </>
  );
}
