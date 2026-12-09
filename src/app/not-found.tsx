import { PlainPage } from "@/components/kit/plain";
import { LinkButton } from "@/components/ui";

export default function NotFound() {
  return (
    <PlainPage title="That page isn't here" lead="The link may be old, or the profile or role behind it was removed." actions={<LinkButton href="/">Back to the start</LinkButton>} />
  );
}
