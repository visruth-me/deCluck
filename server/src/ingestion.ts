import type { EmailStore, RawEmail } from "./types";
import { buildSampleEmails } from "./sampleEmails";

/**
 * Anything that can supply emails. Sample data implements this today.
 * A GmailProvider (OAuth + users.messages.list/get -> RawEmail) would implement the same
 * interface later; nothing in analysis, tools or the agent would need to change.
 */
export interface EmailProvider {
  readonly name: string;
  fetchEmails(): Promise<RawEmail[]>;
}

export class SampleEmailProvider implements EmailProvider {
  readonly name = "sample";
  constructor(private readonly now: () => Date = () => new Date()) {}
  async fetchEmails(): Promise<RawEmail[]> {
    return buildSampleEmails(this.now());
  }
}

/** Pull from a provider and store anything new. Safe to run repeatedly (dedupes by externalId). */
export async function ingestEmails(provider: EmailProvider, store: EmailStore): Promise<number> {
  return store.insertNew(await provider.fetchEmails());
}
