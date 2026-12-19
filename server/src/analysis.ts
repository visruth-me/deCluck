import { z } from "zod";
import { CATEGORIES, type Email, type EmailAnalysis, type EmailStore } from "./types";
import type { ChatMessage, LLMClient } from "./llm";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD").refine((s) => !Number.isNaN(Date.parse(s + "T00:00:00Z")), "not a real date");

/** What we require from the LLM. Anything else is rejected, never stored. */
const AnalysisOutputSchema = z.object({
  topic: z.string().min(1).max(160),
  summary: z.string().min(1).max(600),
  category: z.enum(CATEGORIES),
  relevance: z.enum(["low", "medium", "high"]),
  dates: z.array(z.object({ label: z.string().min(1).max(160), date: isoDate, kind: z.enum(["deadline", "event", "other"]) })).max(10),
  actionItems: z.array(z.string().min(1).max(300)).max(8),
  entities: z.array(z.string().min(1).max(80)).max(10),
});

const SYSTEM_PROMPT = `You analyze one email and reply with a single JSON object, nothing else.
Fields:
- topic: short phrase for the main subject
- summary: 1-2 sentences
- category: one of ${CATEGORIES.join(", ")}
- relevance: "high" if it likely needs the user's attention, "medium" if it may be useful, "low" if it is informational or probably disposable
- dates: every explicit date or deadline in the email as {label, date (YYYY-MM-DD), kind ("deadline" | "event" | "other")}. Resolve relative dates using the email's receivedAt. Do not invent dates. Use [] if none.
- actionItems: things the recipient is asked to do. [] if none.
- entities: organisations, events, people or projects mentioned (max 10), useful for finding related emails.
Do NOT decide whether a date is in the past or future; that is computed elsewhere.`;

export class AnalysisError extends Error {}

export async function analyzeEmail(email: Email, llm: LLMClient, now = new Date()): Promise<EmailAnalysis> {
  const messages: ChatMessage[] = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: JSON.stringify({ receivedAt: email.receivedAt.toISOString().slice(0, 10), from: `${email.fromName} <${email.fromAddress}>`, subject: email.subject, body: email.body }) },
  ];

  let lastError = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await llm.chat({ messages, json: true });
    try {
      const parsed = AnalysisOutputSchema.parse(JSON.parse(res.content ?? ""));
      return { ...parsed, analyzedAt: now.toISOString(), model: llm.model };
    } catch (err) {
      lastError = err instanceof z.ZodError ? err.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") : String(err);
      // Retry once, telling the model exactly what was wrong.
      messages.push({ role: "assistant", content: res.content ?? "" });
      messages.push({ role: "user", content: `That JSON was invalid: ${lastError}. Reply again with only the corrected JSON object.` });
    }
  }
  throw new AnalysisError(`Analysis failed validation for email ${email.id}: ${lastError}`);
}

/** Analyze every email that has no analysis yet. One failure never blocks the rest. */
export async function analyzePending(store: EmailStore, llm: LLMClient, opts: { concurrency?: number; now?: Date } = {}) {
  const pending = (await store.list()).filter((e) => !e.analysis);
  const result = { analyzed: 0, failed: [] as { emailId: string; error: string }[] };
  const queue = [...pending];
  const worker = async () => {
    for (let e = queue.shift(); e; e = queue.shift()) {
      try {
        await store.setAnalysis(e.id, await analyzeEmail(e, llm, opts.now));
        result.analyzed++;
      } catch (err) {
        result.failed.push({ emailId: e.id, error: err instanceof Error ? err.message : String(err) });
      }
    }
  };
  await Promise.all(Array.from({ length: opts.concurrency ?? 4 }, worker));
  return result;
}
