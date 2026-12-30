import type { Category, Email, EmailStatus, EmailStore, StatsGroup } from "./types";

const DAY = 86_400_000;

// ---------------------------------------------------------------- stats

/** Folds the store's grouped counts into the numbers the stats endpoint returns. */
export function foldStats(groups: StatsGroup[]) {
  const stats = { total: 0, inbox: 0, archived: 0, unanalyzed: 0, byCategory: {} as Record<string, number> };
  for (const g of groups) {
    stats.total += g.n;
    if (g.status === "INBOX") stats.inbox += g.n;
    else stats.archived += g.n;
    if (g.category === "unanalyzed") stats.unanalyzed += g.n;
    stats.byCategory[g.category] = (stats.byCategory[g.category] ?? 0) + g.n;
  }
  return stats;
}

// ---------------------------------------------------------------- shaping

/** Compact form used in lists and tool results (no full body, keeps LLM context small). */
export function toSummary(e: Email) {
  return {
    id: e.id,
    subject: e.subject,
    from: `${e.fromName} <${e.fromAddress}>`,
    receivedAt: e.receivedAt.toISOString(),
    status: e.status,
    category: e.analysis?.category ?? null,
    topic: e.analysis?.topic ?? null,
    summary: e.analysis?.summary ?? null,
  };
}

// ----------------------------------------------------------------- search

const tokenize = (s: string) =>
  [...new Set((s.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).map((w) => (w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w)))];

export interface SearchParams {
  query?: string;
  sender?: string;
  category?: Category;
  status?: EmailStatus;
  before?: Date;
  after?: Date;
  limit?: number;
}

/**
 * Structured filters go to the store; free-text matching is scored here.
 * Fine for an MVP inbox. At Gmail scale you would push this into a text index.
 */
export async function searchEmails(store: EmailStore, p: SearchParams): Promise<Email[]> {
  const candidates = await store.list({ status: p.status, category: p.category, sender: p.sender, before: p.before, after: p.after });
  const limit = p.limit ?? 10; // callers cap this: the tool schema allows <=25, the REST route <=100
  const terms = tokenize(p.query ?? "");
  if (terms.length === 0) return candidates.slice(0, limit);

  const scored = candidates.map((e) => {
    const parts: [string, number][] = [
      [e.subject, 3],
      [e.analysis?.topic ?? "", 3],
      [e.analysis?.category ?? "", 2],
      [(e.analysis?.entities ?? []).join(" "), 2],
      [e.fromName, 1],
      [e.analysis?.summary ?? "", 1],
      [e.body, 1],
    ];
    let score = 0;
    for (const t of terms) for (const [text, w] of parts) if (text.toLowerCase().includes(t)) score += w;
    return { e, score };
  });
  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || b.e.receivedAt.getTime() - a.e.receivedAt.getTime())
    .slice(0, limit)
    .map((s) => s.e);
}

// ---------------------------------------------------------------- related

export async function findRelated(store: EmailStore, source: Email, limit = 8) {
  const mine = new Set((source.analysis?.entities ?? []).map((x) => x.toLowerCase()));
  const myWords = new Set(tokenize(source.analysis?.topic ?? source.subject).filter((w) => w.length >= 5));
  const out: { email: Email; score: number; reasons: string[] }[] = [];

  for (const e of await store.list()) {
    if (e.id === source.id) continue;
    let score = 0;
    const reasons: string[] = [];
    if (e.threadId === source.threadId) { score += 5; reasons.push("same thread"); }
    if (e.fromAddress === source.fromAddress) { score += 3; reasons.push("same sender"); }
    const shared = (e.analysis?.entities ?? []).filter((x) => mine.has(x.toLowerCase()) && x.toLowerCase() !== source.fromName.toLowerCase());
    if (shared.length) { score += 2 * shared.length; reasons.push(`shared entities: ${shared.join(", ")}`); }
    const words = tokenize(e.analysis?.topic ?? e.subject).filter((w) => myWords.has(w));
    if (words.length) { score += words.length; reasons.push(`shared topic words: ${words.join(", ")}`); }
    if (score >= 2) out.push({ email: e, score, reasons });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

// ---------------------------------------------------------------- context

/**
 * Deterministic date maths lives HERE, in plain code. The LLM extracts dates;
 * it never decides whether one has passed.
 */
export function buildContext(e: Email, now: Date) {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const base = { emailId: e.id, subject: e.subject, from: `${e.fromName} <${e.fromAddress}>`, status: e.status, receivedAt: e.receivedAt.toISOString(), ageInDays: Math.floor((now.getTime() - e.receivedAt.getTime()) / DAY) };
  if (!e.analysis) return { ...base, analyzed: false, note: "This email has not been analyzed yet; use get_email_details to read it." };

  const dates = e.analysis.dates
    .map((d) => {
      const daysUntil = Math.round((Date.parse(d.date + "T00:00:00Z") - today) / DAY);
      return { label: d.label, date: d.date, kind: d.kind, daysUntil, isPast: daysUntil < 0 };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
  const upcoming = dates.filter((d) => !d.isPast);
  return {
    ...base,
    analyzed: true,
    category: e.analysis.category,
    topic: e.analysis.topic,
    summary: e.analysis.summary,
    relevance: e.analysis.relevance,
    dates,
    hasUpcomingDate: upcoming.length > 0,
    nextUpcomingDate: upcoming[0] ?? null,
    allDatesPast: dates.length > 0 && upcoming.length === 0,
    actionItems: e.analysis.actionItems,
    entities: e.analysis.entities,
  };
}
