import { Page, Title } from "@/components/ui";
import { ownerCheckOn } from "@/core/owner-keys";
import { OnboardingForm } from "@/components/student/onboarding-form";

const STEPS = [
  { title: "Link your work", body: "Add repos, a portfolio, papers or a few lines about work you can't link, and choose what Patron may read." },
  { title: "Watch Patron read it", body: "It pulls out what you did and quotes the exact line behind each claim. Check the result and hide anything you'd rather not show." },
  { title: "Publish when you're happy", body: "Then startups with a role that fits your work can find you." },
];

export default function NewStudent() {
  return (
    <Page narrow>
      <Title>Start with who you are</Title>
      <p className="mt-1.5 text-ink-2">Fill in four things, then link your work. It takes a few minutes.</p>

      <div className="mt-9 grid grid-cols-[minmax(0,1fr)] gap-10 md:grid-cols-[minmax(0,1fr)_224px]">
        <OnboardingForm />

        <aside className="md:pt-1">
          <p className="text-small font-semibold text-ink">What happens next</p>
          <ol className="mt-3 space-y-4">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex gap-3">
                <span className="grid size-5 shrink-0 place-items-center rounded-full border border-line text-[11px] font-semibold tabular-nums text-ink-2">{i + 1}</span>
                <div className="min-w-0">
                  <p className="text-small font-medium text-ink">{s.title}</p>
                  <p className="mt-0.5 text-small text-ink-3">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-6 border-t border-hairline pt-4 text-small text-ink-3">
            Nothing is visible to any startup until you publish. Even then, a startup never sees your name until you approve an intro.
            {ownerCheckOn() ? " Anyone with the team passcode can look at your profile in the list of students." : ""}
          </p>
        </aside>
      </div>
    </Page>
  );
}
