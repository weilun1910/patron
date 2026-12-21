export type InterviewProposal = { startsAt: string; timeZone: string; status: "proposed" | "accepted" };

export function makeProposal(localTime: string, now = Date.now(), timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone): InterviewProposal | null {
  const date = new Date(localTime);
  if (!localTime || !Number.isFinite(date.getTime()) || date.getTime() <= now) return null;
  return { startsAt: date.toISOString(), timeZone, status: "proposed" };
}

export function proposalLabel(proposal: InterviewProposal): string {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "full", timeStyle: "short", timeZone: proposal.timeZone,
  }).format(new Date(proposal.startsAt)) + ` (${proposal.timeZone})`;
}

export function schedulingEmail(email: string, role: string, proposal: InterviewProposal): string {
  const subject = `Interview for ${role.replace(/[\r\n]/g, " ")}`;
  const body = `Hi,\n\nWe’d like to schedule a 30-minute conversation about the ${role.replace(/[\r\n]/g, " ")} role. Would ${proposalLabel(proposal)} work for you?\n\nPlease reply with your availability if another time works better.\n\nThank you!`;
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
