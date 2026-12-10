import { Arrive, BackLink } from "@/components/kit";
import { Board, Strip } from "@/components/kit/tool";
import { AddStartupForm } from "@/components/startup/picker-add-startup";

export default function NewStartup() {
  return (
    <main>
      <Strip
        eyebrow={<BackLink href="/startup">All startups</BackLink>}
        title="Tell students who you are"
        line="Students see this when you ask to meet them, before they decide whether to say yes."
      />
      <Board>
        <Arrive i={2} className="max-w-[760px]">
          <AddStartupForm />
        </Arrive>
      </Board>
    </main>
  );
}
