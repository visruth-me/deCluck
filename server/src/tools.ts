import { z, type ZodType } from "zod";
import { buildContext, findRelated, searchEmails, toSummary } from "./emails";
import type { ToolSpec } from "./llm";
import { CATEGORIES, type Stores } from "./types";

export interface ToolContext {
  stores: Stores;
  runId: string;
  now: () => Date;
}

/** An expected, recoverable problem (bad id, guardrail hit). Its message goes back to the model so it can adjust. */
export class ToolError extends Error {}

export interface Tool<A = any> {
  name: string;
  description: string;
  schema: ZodType<A>; // validates the model's arguments; also becomes the JSON schema the model sees
  handler(args: A, ctx: ToolContext): Promise<unknown>;
}

const emailId = z.string().min(1).describe("The email's id, as returned by search_emails");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD");

async function requireEmail(ctx: ToolContext, id: string) {
  const email = await ctx.stores.emails.get(id);
  if (!email) throw new ToolError(`No email with id "${id}". Use ids returned by search_emails.`);
  return email;
}

// 1. search_emails ---------------------------------------------------------
const searchArgs = z.object({
  query: z.string().max(200).optional().describe("Keywords, e.g. 'conference registration'"),
  sender: z.string().max(100).optional().describe("Part of the sender's name or address"),
  category: z.enum(CATEGORIES).optional(),
  status: z.enum(["INBOX", "ARCHIVED"]).optional().describe("Defaults to all; use INBOX to ignore archived mail"),
  before: isoDate.optional().describe("Only emails received before this date"),
  after: isoDate.optional().describe("Only emails received after this date"),
  limit: z.number().int().min(1).max(25).optional().describe("Default 10"),
});
const searchEmailsTool: Tool<z.infer<typeof searchArgs>> = {
  name: "search_emails",
  description: "Search the user's emails by free-text keywords (matched against subject, topic, category, entities, sender and body) and/or structured filters. Returns compact summaries, best match first. Omit 'query' to list emails by filters only.",
  schema: searchArgs,
  async handler(args, ctx) {
    const emails = await searchEmails(ctx.stores.emails, {
      ...args,
      before: args.before ? new Date(args.before + "T00:00:00Z") : undefined,
      after: args.after ? new Date(args.after + "T00:00:00Z") : undefined,
    });
    return { count: emails.length, emails: emails.map(toSummary) };
  },
};

// 2. get_email_details -----------------------------------------------------
const detailsArgs = z.object({ emailId });
const getEmailDetails: Tool<z.infer<typeof detailsArgs>> = {
  name: "get_email_details",
  description: "Get the full contents of one email (complete body and metadata).",
  schema: detailsArgs,
  async handler({ emailId }, ctx) {
    const e = await requireEmail(ctx, emailId);
    return { ...toSummary(e), labels: e.labels, threadId: e.threadId, body: e.body };
  },
};

// 3. search_related_emails -------------------------------------------------
const relatedArgs = z.object({
  emailId: emailId.optional().describe("Find emails related to this one (same thread, sender, shared entities or topic)"),
  topic: z.string().max(200).optional().describe("Or find emails about this topic"),
  limit: z.number().int().min(1).max(15).optional(),
}).refine((a) => a.emailId || a.topic, { message: "Provide emailId or topic" });
const searchRelated: Tool<z.infer<typeof relatedArgs>> = {
  name: "search_related_emails",
  description: "Find emails related to a given email (same thread, same sender, shared people/events, similar topic) or to a topic. Each result says why it is related.",
  schema: relatedArgs,
  async handler({ emailId, topic, limit }, ctx) {
    if (emailId) {
      const related = await findRelated(ctx.stores.emails, await requireEmail(ctx, emailId), limit);
      return { count: related.length, related: related.map((r) => ({ ...toSummary(r.email), whyRelated: r.reasons })) };
    }
    const emails = await searchEmails(ctx.stores.emails, { query: topic, limit });
    return { count: emails.length, related: emails.map((e) => ({ ...toSummary(e), whyRelated: ["matches topic"] })) };
  },
};

// 4. get_email_context -----------------------------------------------------
const contextArgs = z.object({ emailId });
const getEmailContext: Tool<z.infer<typeof contextArgs>> = {
  name: "get_email_context",
  description: "Get the analysed context of one email: category, summary, relevance, extracted dates (each with isPast and daysUntil already computed by the backend), action items, entities and age in days. Use this, not your own arithmetic, to judge whether dates have passed.",
  schema: contextArgs,
  async handler({ emailId }, ctx) {
    return buildContext(await requireEmail(ctx, emailId), ctx.now());
  },
};

// 5. recommend_email_action ------------------------------------------------
const recommendArgs = z.object({
  emailId,
  action: z.enum(["KEEP", "ARCHIVE", "REVIEW"]).describe("KEEP: still useful. ARCHIVE: no longer relevant. REVIEW: unclear, the user should decide."),
  reason: z.string().min(5).max(400).describe("Concrete reason, citing the evidence you found"),
});
const recommendAction: Tool<z.infer<typeof recommendArgs>> = {
  name: "recommend_email_action",
  description: "Record a recommendation for one email. This only PROPOSES an action for the user to approve or reject; it never changes the email. Call once per email you have investigated.",
  schema: recommendArgs,
  async handler({ emailId, action, reason }, ctx) {
    const email = await requireEmail(ctx, emailId);
    // Guardrails live in code, not in the prompt:
    if (email.status === "ARCHIVED") throw new ToolError(`Email "${email.subject}" is already archived; no recommendation needed.`);
    if (action === "ARCHIVE") {
      const c = buildContext(email, ctx.now());
      if ("nextUpcomingDate" in c && c.nextUpcomingDate) {
        const d = c.nextUpcomingDate;
        throw new ToolError(`GUARDRAIL: cannot recommend ARCHIVE because this email has an upcoming date (${d.label} on ${d.date}, in ${d.daysUntil} days). Recommend KEEP, or REVIEW if the user should decide.`);
      }
    }
    const rec = await ctx.stores.recommendations.upsertForRun({ runId: ctx.runId, emailId, action, reason });
    return { recommendationId: rec.id, status: rec.status, note: "Saved as PENDING. Nothing has been changed; the user must approve it." };
  },
};

export const ALL_TOOLS: Tool[] = [searchEmailsTool, getEmailDetails, searchRelated, getEmailContext, recommendAction];

/** The JSON schemas the LLM sees are generated from the same zod schemas we validate with. */
export function toolSpecs(tools: Tool[] = ALL_TOOLS): ToolSpec[] {
  return tools.map((t) => {
    const { $schema, ...parameters } = z.toJSONSchema(t.schema) as Record<string, unknown>;
    return { name: t.name, description: t.description, parameters };
  });
}
