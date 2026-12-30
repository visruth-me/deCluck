import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { MockLLMClient } from "../src/llm/mock";
import { now, seededStores } from "./helpers";

let stores: Awaited<ReturnType<typeof seededStores>>;
let app: ReturnType<typeof createApp>;
beforeEach(async () => {
  stores = await seededStores();
  app = createApp({ stores, llm: new MockLLMClient(), clientOrigin: "http://localhost:5173", agentLimits: { maxSteps: 8, maxToolCalls: 30 }, now });
});

const run = (goal = "Help me clean up old conference-related emails") => request(app).post("/api/agent/run").send({ goal });

describe("email API", () => {
  it("lists, searches, filters and shows details", async () => {
    const all = await request(app).get("/api/emails");
    expect(all.body.emails.length).toBeGreaterThanOrEqual(30);
    expect((await request(app).get("/api/emails?q=interview")).body.emails[0].subject).toMatch(/Interview/);
    expect((await request(app).get("/api/emails?category=newsletter")).body.emails.every((e: any) => e.category === "newsletter")).toBe(true);
    const id = all.body.emails[0].id;
    const detail = await request(app).get(`/api/emails/${id}`);
    expect(detail.body.email.body.length).toBeGreaterThan(10);
    expect(detail.body.email.analysis.topic).toBeTruthy();
    expect((await request(app).get("/api/emails/does-not-exist")).status).toBe(404);
  });

  it("validates query parameters and returns stats", async () => {
    expect((await request(app).get("/api/emails?category=bogus")).status).toBe(400);
    const stats = (await request(app).get("/api/emails/stats")).body;
    expect(stats.total).toBe(stats.inbox + stats.archived);
    expect(stats.unanalyzed).toBe(0);
    expect(Object.values(stats.byCategory as Record<string, number>).reduce((a, b) => a + b, 0)).toBe(stats.total);
    expect(stats.pendingRecommendations).toBe(0);
  });
});

describe("agent run + approval flow", () => {
  it("rejects empty or too-short goals", async () => {
    expect((await request(app).post("/api/agent/run").send({})).status).toBe(400);
    expect((await run("  ")).status).toBe(400);
  });

  it("runs the agent and returns steps plus pending recommendations", async () => {
    const res = await run();
    expect(res.status).toBe(200);
    expect(res.body.run.steps.length).toBeGreaterThan(3);
    expect(res.body.recommendations.length).toBeGreaterThan(0);
    expect(res.body.recommendations.every((r: any) => r.status === "PENDING" && r.email?.subject)).toBe(true);
    // agent alone never archives anything
    expect((await request(app).get("/api/emails/stats")).body.archived).toBe(0);
  });

  it("approving an ARCHIVE recommendation archives the email (status flag, not deletion)", async () => {
    const { recommendations } = (await run()).body;
    const rec = recommendations.find((r: any) => r.action === "ARCHIVE");
    const res = await request(app).post(`/api/recommendations/${rec.id}/approve`);
    expect(res.status).toBe(200);
    expect(res.body.recommendation).toMatchObject({ status: "APPROVED", executed: true });
    const email = (await request(app).get(`/api/emails/${rec.emailId}`)).body.email;
    expect(email.status).toBe("ARCHIVED");
    expect(email.body.length).toBeGreaterThan(0); // still there
    expect(await stores.emails.list()).toHaveLength((await request(app).get("/api/emails")).body.emails.length);
  });

  it("rejecting leaves the email untouched; decisions cannot be repeated", async () => {
    const { recommendations } = (await run()).body;
    const rec = recommendations.find((r: any) => r.action === "ARCHIVE");
    expect((await request(app).post(`/api/recommendations/${rec.id}/reject`)).body.recommendation.status).toBe("REJECTED");
    expect((await request(app).get(`/api/emails/${rec.emailId}`)).body.email.status).toBe("INBOX");
    expect((await request(app).post(`/api/recommendations/${rec.id}/approve`)).status).toBe(409);
    expect((await request(app).post(`/api/recommendations/nope/approve`)).status).toBe(404);
  });

  it("approving KEEP does not archive anything", async () => {
    const { recommendations } = (await run()).body;
    const keep = recommendations.find((r: any) => r.action === "KEEP");
    const res = await request(app).post(`/api/recommendations/${keep.id}/approve`);
    expect(res.body.recommendation).toMatchObject({ status: "APPROVED", executed: false });
    expect((await request(app).get(`/api/emails/${keep.emailId}`)).body.email.status).toBe("INBOX");
  });

  it("keeps run history including the user's decisions", async () => {
    const first = (await run()).body;
    const rec = first.recommendations.find((r: any) => r.action === "ARCHIVE");
    await request(app).post(`/api/recommendations/${rec.id}/approve`);
    const list = (await request(app).get("/api/runs")).body.runs;
    expect(list[0]).toMatchObject({ id: first.run.id, approved: 1 });
    const detail = (await request(app).get(`/api/runs/${first.run.id}`)).body;
    expect(detail.recommendations.find((r: any) => r.id === rec.id).status).toBe("APPROVED");
    expect((await request(app).get("/api/runs/nope")).status).toBe(404);
  });
});
