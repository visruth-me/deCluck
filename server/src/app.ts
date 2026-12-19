import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import { z } from "zod";
import { runAgent } from "./agent";
import { analyzeEmail, analyzePending } from "./analysis";
import { ApprovalError, decideRecommendation } from "./approval";
import { searchEmails, toSummary } from "./emails";
import type { LLMClient } from "./llm";
import { CATEGORIES, type Stores } from "./types";

export interface AppDeps {
  stores: Stores;
  llm: LLMClient;
  clientOrigin: string;
  agentLimits: { maxSteps: number; maxToolCalls: number };
  now?: () => Date;
}

const asyncRoute = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };

export function createApp(deps: AppDeps) {
  const { stores, llm } = deps;
  const now = deps.now ?? (() => new Date());
  const app = express();
  app.use(helmet());
  app.use(cors({ origin: deps.clientOrigin }));
  app.use(express.json({ limit: "100kb" }));

  app.get("/api/health", (_req, res) => { res.json({ ok: true, llmMode: llm.mode, model: llm.model }); });

  // ------------------------------------------------------------- emails
  const listQuery = z.object({
    q: z.string().max(200).optional(),
    category: z.enum(CATEGORIES).optional(),
    status: z.enum(["INBOX", "ARCHIVED"]).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(100),
  });
  app.get("/api/emails", asyncRoute(async (req, res) => {
    const q = listQuery.parse(req.query);
    const emails = await searchEmails(stores.emails, { query: q.q, category: q.category, status: q.status, limit: q.limit });
    res.json({ emails: emails.map(toSummary) });
  }));

  app.get("/api/emails/stats", asyncRoute(async (_req, res) => {
    const all = await stores.emails.list();
    const byCategory: Record<string, number> = {};
    for (const e of all) { const c = e.analysis?.category ?? "unanalyzed"; byCategory[c] = (byCategory[c] ?? 0) + 1; }
    const pending = await stores.recommendations.list({ status: "PENDING" });
    res.json({
      total: all.length,
      inbox: all.filter((e) => e.status === "INBOX").length,
      archived: all.filter((e) => e.status === "ARCHIVED").length,
      unanalyzed: all.filter((e) => !e.analysis).length,
      pendingRecommendations: pending.length,
      byCategory,
    });
  }));

  app.post("/api/emails/analyze", asyncRoute(async (_req, res) => {
    res.json(await analyzePending(stores.emails, llm, { now: now() }));
  }));

  app.get("/api/emails/:id", asyncRoute(async (req, res) => {
    const email = await stores.emails.get(String(req.params.id));
    if (!email) return res.status(404).json({ error: "Email not found" });
    res.json({ email: { ...toSummary(email), body: email.body, labels: email.labels, threadId: email.threadId, archivedAt: email.archivedAt ?? null, analysis: email.analysis ?? null } });
  }));

  app.post("/api/emails/:id/analyze", asyncRoute(async (req, res) => {
    const email = await stores.emails.get(String(req.params.id));
    if (!email) return res.status(404).json({ error: "Email not found" });
    const analysis = await analyzeEmail(email, llm, now());
    await stores.emails.setAnalysis(email.id, analysis);
    res.json({ analysis });
  }));

  // -------------------------------------------------------------- agent
  const runBody = z.object({ goal: z.string().trim().min(3, "Tell the agent what you want").max(500) });
  app.post("/api/agent/run", asyncRoute(async (req, res) => {
    const { goal } = runBody.parse(req.body);
    const run = await runAgent(goal, { stores, llm, now, ...deps.agentLimits });
    res.status(run.status === "failed" ? 502 : 200).json(await runDetail(run.id));
  }));

  async function runDetail(id: string) {
    const run = await stores.runs.get(id);
    if (!run) return null;
    const recs = await stores.recommendations.list({ runId: id });
    const recommendations = await Promise.all(recs.map(async (r) => {
      const e = await stores.emails.get(r.emailId);
      return { ...r, email: e ? toSummary(e) : null };
    }));
    return { run, recommendations: recommendations.reverse() };
  }

  app.get("/api/runs", asyncRoute(async (_req, res) => {
    const runs = await stores.runs.list(50);
    const items = await Promise.all(runs.map(async (r) => {
      const recs = await stores.recommendations.list({ runId: r.id });
      const count = (s: string) => recs.filter((x) => x.status === s).length;
      return { id: r.id, goal: r.goal, status: r.status, mode: r.mode, startedAt: r.startedAt, steps: r.steps.length, recommendations: recs.length, approved: count("APPROVED"), rejected: count("REJECTED"), pending: count("PENDING") };
    }));
    res.json({ runs: items });
  }));
  app.get("/api/runs/:id", asyncRoute(async (req, res) => {
    const detail = await runDetail(String(req.params.id));
    if (!detail) return res.status(404).json({ error: "Run not found" });
    res.json(detail);
  }));

  // ---------------------------------------------------- recommendations
  app.get("/api/recommendations", asyncRoute(async (req, res) => {
    const q = z.object({ status: z.enum(["PENDING", "APPROVED", "REJECTED"]).optional(), runId: z.string().optional() }).parse(req.query);
    res.json({ recommendations: await stores.recommendations.list(q) });
  }));
  for (const [path, decision] of [["approve", "APPROVED"], ["reject", "REJECTED"]] as const) {
    app.post(`/api/recommendations/:id/${path}`, asyncRoute(async (req, res) => {
      const rec = await decideRecommendation(stores, String(req.params.id), decision, now());
      res.json({ recommendation: rec });
    }));
  }

  // ------------------------------------------------------------- errors
  app.use("/api", (_req, res) => { res.status(404).json({ error: "Not found" }); });
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof z.ZodError) return res.status(400).json({ error: "Invalid request", details: err.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`) });
    if (err instanceof ApprovalError) return res.status(err.httpStatus).json({ error: err.message });
    console.error("[api] unexpected error:", err);
    res.status(500).json({ error: "Internal server error" });
  });
  return app;
}
