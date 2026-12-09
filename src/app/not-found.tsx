import { EmptyState, LinkButton, Page } from "@/components/ui";

export default function NotFound() {
  return (
    <Page narrow>
      <div className="pt-16">
        <EmptyState title="That page isn't here" action={<LinkButton href="/">Back to the start</LinkButton>}>
          The link may be old, or the profile or role behind it was removed.
        </EmptyState>
      </div>
    </Page>
  );
}
