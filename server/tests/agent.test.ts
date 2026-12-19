import { describe, expect, it } from "vitest";
import { runAgent } from "../src/agent";
import { MockLLMClient } from "../src/llm/mock";
import { calls, findBySubject, now, say, ScriptedLLM, seededStores, toolCall } from "./helpers";

describe("agent loop", () => {
  it("loops: tool call -> observe -> final answer, recording every step", async () => {
    const stores = await seededStores();
    const e = await findBySubject(stores, "CloudScale Conf 2025");
    const llm = new ScriptedLLM([
      calls(toolCall("get_email_context", { emailId: e.id })),
      calls(toolCall("recommend_email_action", { emailId: e.id, action: "ARCHIVE", reason: "400 days old recap, no dates" })),
      say("Archive the 2025 recap."),
    ]);
    const run = await runAgent("tidy up", { stores, llm, now });
    expect(run.status).toBe("completed");
    expect(run.finalAnswer).toBe("Archive the 2025 recap.");
    expect(run.steps.map((s) => s.tool)).toEqual(["get_email_context", "recommend_email_action"]);
    expect(run.llmCalls).toBe(3);
    // the model saw the tool result on its next turn
    const lastReq = llm.requests[2]!;
    expect(lastReq.messages.filter((m) => m.role === "tool")).toHaveLength(2);
    // persisted
    expect((await stores.runs.get(run.id))!.steps).toHaveLength(2);
  });

  it("returns invalid tool arguments to the model as an error and lets it recover", async () => {
    const stores = await seededStores();
    const llm = new ScriptedLLM([
      calls(toolCall("search_emails", { limit: 9999 })),
      calls(toolCall("search_emails", "{not json")),
      calls(toolCall("search_emails", { query: "conference", limit: 2 })),
      say("done"),
    ]);
    const run = await runAgent("find conferences", { stores, llm, now });
    expect(run.steps.map((s) => s.isError)).toEqual([true, true, false]);
    expect(JSON.stringify(run.steps[0]!.result)).toContain("Invalid arguments");
    expect(JSON.stringify(run.steps[1]!.result)).toContain("not valid JSON");
    expect(run.status).toBe("completed");
  });

  it("handles unknown tools and tool-level errors without crashing", async () => {
    const stores = await seededStores();
    const llm = new ScriptedLLM([
      calls(toolCall("delete_everything", {}), toolCall("get_email_details", { emailId: "missing" })),
      say("ok"),
    ]);
    const run = await runAgent("x goal", { stores, llm, now });
    expect(run.steps).toHaveLength(2);
    expect(run.steps.every((s) => s.isError)).toBe(true);
    expect(JSON.stringify(run.steps[0]!.result)).toContain("Unknown tool");
    expect(run.status).toBe("completed");
  });

  it("stops at the step limit and still produces a final answer (no tools offered)", async () => {
    const stores = await seededStores();
    const loop = () => calls(toolCall("search_emails", { query: "a-b-c" }));
    const llm = new ScriptedLLM([loop(), loop(), loop(), say("Here is what I found so far.")]);
    const run = await runAgent("never ending", { stores, llm, now, maxSteps: 3 });
    expect(run.status).toBe("max_steps");
    expect(run.steps).toHaveLength(3);
    expect(run.finalAnswer).toBe("Here is what I found so far.");
    expect(llm.requests.at(-1)!.tools).toBeUndefined();
  });

  it("enforces the total tool-call budget", async () => {
    const stores = await seededStores();
    const many = calls(...Array.from({ length: 5 }, () => toolCall("search_emails", { query: "conference" })));
    const llm = new ScriptedLLM([many, say("stopped")]);
    const run = await runAgent("budget", { stores, llm, now, maxToolCalls: 2 });
    expect(run.steps.filter((s) => !s.isError)).toHaveLength(2);
    expect(JSON.stringify(run.steps[4]!.result)).toContain("budget");
  });

  it("marks the run failed (and persists the error) when the LLM call throws", async () => {
    const stores = await seededStores();
    const llm = new ScriptedLLM([]); // throws on first call
    const run = await runAgent("will fail", { stores, llm, now });
    expect(run.status).toBe("failed");
    expect((await stores.runs.get(run.id))!.error).toMatch(/ran out/);
  });

  it("cannot change any email: recommending ARCHIVE leaves the email in the INBOX", async () => {
    const stores = await seededStores();
    const e = await findBySubject(stores, "CloudScale Conf 2025");
    const llm = new ScriptedLLM([calls(toolCall("recommend_email_action", { emailId: e.id, action: "ARCHIVE", reason: "stale recap" })), say("done")]);
    await runAgent("archive it", { stores, llm, now });
    expect((await stores.emails.get(e.id))!.status).toBe("INBOX");
    expect((await stores.recommendations.list())[0]!.status).toBe("PENDING");
  });

  it("works end to end with the offline mock (search -> context -> recommend -> summary)", async () => {
    const stores = await seededStores();
    const run = await runAgent("Help me clean up old conference-related emails", { stores, llm: new MockLLMClient(), now });
    expect(run.status).toBe("completed");
    const tools = new Set(run.steps.map((s) => s.tool));
    expect(tools).toEqual(new Set(["search_emails", "get_email_context", "recommend_email_action"]));
    const recs = await stores.recommendations.list({ runId: run.id });
    expect(recs.length).toBeGreaterThanOrEqual(5);
    expect(recs.some((r) => r.action === "ARCHIVE")).toBe(true);
    expect(recs.some((r) => r.action === "KEEP")).toBe(true);
    // nothing with an upcoming date was proposed for archiving
    for (const r of recs.filter((x) => x.action === "ARCHIVE")) {
      const ctx: any = (await import("../src/emails")).buildContext((await stores.emails.get(r.emailId))!, now());
      expect(ctx.hasUpcomingDate).toBe(false);
    }
  });
});
