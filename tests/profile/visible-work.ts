import type { db } from "../../src/db/client";
import { artifacts, evidence, graphNodes, sources } from "../../src/db/schema";

/** A publishable work with its own source and approved evidence. */
export async function addVisibleWork(writer: typeof db, studentId: string) {
  const id = studentId + "_work";
  const text = "I built the booking calendar.";
  await writer.insert(sources).values({ id, studentId, kind: "text", label: "Calendar", locator: text, status: "read" });
  await writer.insert(artifacts).values({ id, studentId, sourceId: id, kind: "note", title: "Calendar", text, trust: "self_reported", contentHash: "h" });
  await writer.insert(graphNodes).values({ id, studentId, type: "project", key: id, label: "Calendar" });
  await writer.insert(evidence).values({ id, studentId, artifactId: id, workNodeId: id, quote: text, claim: text, locator: "", kind: "built", trust: "self_reported" });
}
