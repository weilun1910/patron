import { Page } from "@/components/ui";
import { ClaimKey } from "./claim-key";

/**
 * Where an edit link lands: /claim/<id>#<key>. The key is in the part after "#", which the browser never sends to the
 * server, so it stays out of request logs. The page reads it in the browser and hands it to a server action, which
 * checks it and puts it in this browser's cookie (src/server/ownership.ts).
 */
export default async function ClaimPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Page narrow>
      <ClaimKey subjectId={id} />
    </Page>
  );
}
