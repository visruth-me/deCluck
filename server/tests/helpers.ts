import { analyzePending } from "../src/analysis";
import { SampleEmailProvider, ingestEmails } from "../src/ingestion";
import { MockLLMClient } from "../src/llm/mock";
import type { ChatRequest, ChatResponse, LLMClient } from "../src/llm";
import { createMemoryStores } from "../src/stores/memory";

export const NOW = new Date("2026-12-18T12:00:00Z");
export const now = () => NOW;

/** Memory stores + the sample inbox, analyzed by the mock LLM, with a fixed clock. */
export async function seededStores() {
  const stores = createMemoryStores();
  await ingestEmails(new SampleEmailProvider(now), stores.emails);
  await analyzePending(stores.emails, new MockLLMClient(), { now: NOW });
  return stores;
}

/** An LLM that replays scripted responses and records every request it receives. */
export class ScriptedLLM implements LLMClient {
  readonly mode = "mock" as const;
  readonly model = "scripted";
  requests: ChatRequest[] = [];
  constructor(private script: (ChatResponse | ((req: ChatRequest) => ChatResponse))[]) {}
  async chat(req: ChatRequest): Promise<ChatResponse> {
    this.requests.push(structuredClone(req));
    const next = this.script.shift();
    if (!next) throw new Error("ScriptedLLM ran out of responses");
    return typeof next === "function" ? next(req) : next;
  }
}

export const toolCall = (name: string, args: unknown, id = Math.random().toString(36).slice(2)) => ({
  id, name, arguments: typeof args === "string" ? args : JSON.stringify(args),
});
export const calls = (...c: ReturnType<typeof toolCall>[]): ChatResponse => ({ content: null, toolCalls: c });
export const say = (content: string): ChatResponse => ({ content, toolCalls: [] });

export async function findBySubject(stores: Awaited<ReturnType<typeof seededStores>>, fragment: string) {
  const e = (await stores.emails.list()).find((x) => x.subject.includes(fragment));
  if (!e) throw new Error(`No sample email with subject containing "${fragment}"`);
  return e;
}
