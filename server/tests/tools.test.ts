import { describe, expect, it } from "vitest";
import { ALL_TOOLS, ToolError, toolSpecs } from "../src/tools";
import { findBySubject, now, seededStores } from "./helpers";

const tool = (name: string) => ALL_TOOLS.find((t) => t.name === name)!;
async function ctx() { return { stores: await seededStores(), runId: "run-1", now }; }

describe("tool definitions", () => {
  it("exposes the five required tools with JSON schemas generated from zod", () => {
    const specs = toolSpecs();
    expect(specs.map((s) => s.name)).toEqual(["search_emails", "get_email_details", "search_related_emails", "get_email_context", "recommend_email_action"]);
    for (const s of specs) {
      expect((s.parameters as any).type).toBe("object");
      expect(s.parameters).not.toHaveProperty("$schema");
      expect(s.description.length).toBeGreaterThan(20);
    }
  });

  it("validates arguments", () => {
    expect(tool("search_emails").schema.safeParse({ limit: 500 }).success).toBe(false);
    expect(tool("search_emails").schema.safeParse({ category: "nope" }).success).toBe(false);
    expect(tool("search_related_emails").schema.safeParse({}).success).toBe(false);
    expect(tool("recommend_email_action").schema.safeParse({ emailId: "x", action: "DELETE", reason: "because" }).success).toBe(false);
  });
});

describe("tool handlers", () => {
  it("search_emails returns compact summaries without bodies", async () => {
    const c = await ctx();
    const r: any = await tool("search_emails").handler({ query: "conference", limit: 3 }, c);
    expect(r.count).toBe(3);
    expect(r.emails[0]).not.toHaveProperty("body");
  });

  it("get_email_details returns the full body; unknown ids give a recoverable ToolError", async () => {
    const c = await ctx();
    const e = await findBySubject(c.stores, "Interview invitation");
    expect(((await tool("get_email_details").handler({ emailId: e.id }, c)) as any).body).toContain("technical interview");
    await expect(tool("get_email_details").handler({ emailId: "nope" }, c)).rejects.toBeInstanceOf(ToolError);
  });

  it("recommend_email_action creates a PENDING recommendation and changes nothing else", async () => {
    const c = await ctx();
    const e = await findBySubject(c.stores, "CloudScale Conf 2025");
    const r: any = await tool("recommend_email_action").handler({ emailId: e.id, action: "ARCHIVE", reason: "Old recap from last year" }, c);
    expect(r.status).toBe("PENDING");
    expect((await c.stores.emails.get(e.id))!.status).toBe("INBOX");
    expect(await c.stores.recommendations.list({ status: "PENDING" })).toHaveLength(1);
  });

  it("GUARDRAIL: refuses to recommend ARCHIVE for an email with an upcoming date", async () => {
    const c = await ctx();
    const e = await findBySubject(c.stores, "Interview invitation");
    await expect(tool("recommend_email_action").handler({ emailId: e.id, action: "ARCHIVE", reason: "looks old to me" }, c)).rejects.toThrow(/GUARDRAIL/);
    expect(await c.stores.recommendations.list()).toHaveLength(0);
    // KEEP is still allowed for the same email
    await expect(tool("recommend_email_action").handler({ emailId: e.id, action: "KEEP", reason: "Interview coming up soon" }, c)).resolves.toBeTruthy();
  });

  it("recommending the same email twice in one run replaces the pending recommendation", async () => {
    const c = await ctx();
    const e = await findBySubject(c.stores, "Webinar tomorrow");
    await tool("recommend_email_action").handler({ emailId: e.id, action: "REVIEW", reason: "not sure about this" }, c);
    await tool("recommend_email_action").handler({ emailId: e.id, action: "ARCHIVE", reason: "webinar already happened" }, c);
    const recs = await c.stores.recommendations.list();
    expect(recs).toHaveLength(1);
    expect(recs[0]!.action).toBe("ARCHIVE");
  });
});
