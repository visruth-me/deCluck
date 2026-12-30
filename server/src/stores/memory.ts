import { randomUUID } from "node:crypto";
import type {
  AgentRun, Email, EmailFilter, EmailStore, RawEmail, Recommendation, RecommendationFilter, RecommendationStore, RunStore, StatsGroup, Stores,
} from "../types";

function matchesEmailFilter(e: Email, f: EmailFilter = {}): boolean {
  if (f.status && e.status !== f.status) return false;
  if (f.category && e.analysis?.category !== f.category) return false;
  if (f.sender) {
    const s = f.sender.toLowerCase();
    if (!e.fromName.toLowerCase().includes(s) && !e.fromAddress.toLowerCase().includes(s)) return false;
  }
  if (f.before && e.receivedAt >= f.before) return false;
  if (f.after && e.receivedAt <= f.after) return false;
  return true;
}

class MemoryEmailStore implements EmailStore {
  private items = new Map<string, Email>();
  async list(filter?: EmailFilter) {
    return [...this.items.values()]
      .filter((e) => matchesEmailFilter(e, filter))
      .sort((a, b) => b.receivedAt.getTime() - a.receivedAt.getTime());
  }
  async countGroups() {
    const groups = new Map<string, StatsGroup>();
    for (const e of this.items.values()) {
      const category = e.analysis?.category ?? "unanalyzed";
      const key = `${e.status}|${category}`;
      const g = groups.get(key) ?? { status: e.status, category, n: 0 };
      g.n++;
      groups.set(key, g);
    }
    return [...groups.values()];
  }

  async get(id: string) {
    return this.items.get(id) ?? null;
  }
  async insertNew(emails: RawEmail[]) {
    const known = new Set([...this.items.values()].map((e) => e.externalId));
    let added = 0;
    for (const raw of emails) {
      if (known.has(raw.externalId)) continue;
      const id = randomUUID();
      this.items.set(id, { ...raw, id, status: "INBOX" });
      added++;
    }
    return added;
  }
  async setAnalysis(id: string, analysis: NonNullable<Email["analysis"]>) {
    const e = this.items.get(id); if (e) e.analysis = analysis;
  }
  async setStatus(id: string, status: Email["status"]) {
    const e = this.items.get(id);
    if (!e) return;
    e.status = status;
  }
  clear() { this.items.clear(); }
}

class MemoryRunStore implements RunStore {
  private items = new Map<string, AgentRun>();
  async create(run: Omit<AgentRun, "id">) {
    const created = { ...run, id: randomUUID() };
    this.items.set(created.id, created);
    return created;
  }
  async save(run: AgentRun) { this.items.set(run.id, structuredClone(run)); }
  async get(id: string) { const r = this.items.get(id); return r ? structuredClone(r) : null; }
  clear() { this.items.clear(); }
  async list(limit = 50) {
    return [...this.items.values()].sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime()).slice(0, limit);
  }
}

class MemoryRecommendationStore implements RecommendationStore {
  private items = new Map<string, Recommendation>();
  async upsertForRun(input: Pick<Recommendation, "runId" | "emailId" | "action" | "reason">) {
    const existing = [...this.items.values()].find(
      (r) => r.runId === input.runId && r.emailId === input.emailId && r.status === "PENDING",
    );
    if (existing) {
      existing.action = input.action;
      existing.reason = input.reason;
      return { ...existing };
    }
    const rec: Recommendation = { ...input, id: randomUUID(), status: "PENDING", createdAt: new Date(), executed: false };
    this.items.set(rec.id, rec);
    return { ...rec };
  }
  async get(id: string) { const r = this.items.get(id); return r ? { ...r } : null; }
  async list(f: RecommendationFilter = {}) {
    return [...this.items.values()]
      .filter((r) => (!f.status || r.status === f.status) && (!f.runId || r.runId === f.runId))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((r) => ({ ...r }));
  }
  async count(f: RecommendationFilter = {}) {
    return [...this.items.values()].filter((r) => (!f.status || r.status === f.status) && (!f.runId || r.runId === f.runId)).length;
  }
  async save(rec: Recommendation) { this.items.set(rec.id, { ...rec }); }
  clear() { this.items.clear(); }
}

export function createMemoryStores(): Stores {
  const emails = new MemoryEmailStore(), runs = new MemoryRunStore(), recommendations = new MemoryRecommendationStore();
  return { emails, runs, recommendations, reset: async () => { emails.clear(); runs.clear(); recommendations.clear(); } };
}
