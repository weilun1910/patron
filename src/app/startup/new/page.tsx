import { Page, Title } from "@/components/ui";
import { AddStartupForm } from "@/components/startup/picker-add-startup";

export default function NewStartup() {
  return (
    <Page narrow>
      <Title>Tell students who you are</Title>
      <p className="mt-1.5 text-ink-2">Students see this when you ask to meet them, before they decide whether to say yes.</p>
      <AddStartupForm />
    </Page>
  );
}
