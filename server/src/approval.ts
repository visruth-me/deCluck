import type { Recommendation, Stores } from "./types";

export class ApprovalError extends Error {
  constructor(message: string, readonly httpStatus: 404 | 409) { super(message); }
}

/**
 * The ONLY place an email's state changes as a result of the agent's work, and it can only
 * be reached through an explicit user approval. "Archive" is a status flag: nothing is deleted.
 */
export async function decideRecommendation(stores: Stores, id: string, decision: "APPROVED" | "REJECTED", now = new Date()): Promise<Recommendation> {
  const rec = await stores.recommendations.get(id);
  if (!rec) throw new ApprovalError("Recommendation not found", 404);
  if (rec.status !== "PENDING") throw new ApprovalError(`Recommendation was already ${rec.status.toLowerCase()}`, 409);

  if (decision === "APPROVED" && rec.action === "ARCHIVE") {
    const email = await stores.emails.get(rec.emailId);
    if (!email) throw new ApprovalError("The email no longer exists", 404);
    await stores.emails.setStatus(email.id, "ARCHIVED");
    rec.executed = true;
  }
  rec.status = decision;
  rec.decidedAt = now;
  await stores.recommendations.save(rec);
  return rec;
}
