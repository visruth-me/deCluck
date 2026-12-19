import type { EmailDetail, EmailSummary, Health, RunDetail, RunListItem, Stats, Recommendation } from "./types";

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const details = Array.isArray(data.details) ? ` (${data.details.join("; ")})` : "";
    throw new Error((data.error ?? `Request failed (${res.status})`) + details);
  }
  return data as T;
}

export const api = {
  health: () => call<Health>("/health"),
  stats: () => call<Stats>("/emails/stats"),
  emails: (p: { q?: string; category?: string; status?: string }) => {
    const qs = new URLSearchParams(Object.entries(p).filter(([, v]) => v) as [string, string][]).toString();
    return call<{ emails: EmailSummary[] }>(`/emails${qs ? `?${qs}` : ""}`).then((r) => r.emails);
  },
  email: (id: string) => call<{ email: EmailDetail }>(`/emails/${id}`).then((r) => r.email),
  runAgent: (goal: string) => call<RunDetail>("/agent/run", { method: "POST", body: JSON.stringify({ goal }) }),
  runs: () => call<{ runs: RunListItem[] }>("/runs").then((r) => r.runs),
  run: (id: string) => call<RunDetail>(`/runs/${id}`),
  decide: (id: string, decision: "approve" | "reject") =>
    call<{ recommendation: Recommendation }>(`/recommendations/${id}/${decision}`, { method: "POST" }).then((r) => r.recommendation),
};
