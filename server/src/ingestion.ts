import type { EmailStore, RawEmail } from "./types";
import { buildSampleEmails } from "./sampleEmails";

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

export async function ingestEmails(provider: EmailProvider, store: EmailStore): Promise<number> {
  return store.insertNew(await provider.fetchEmails());
}
