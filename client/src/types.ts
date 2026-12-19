// Mirrors the JSON the API returns (dates arrive as ISO strings).
export type Category = "event" | "conference" | "job" | "newsletter" | "receipt" | "personal" | "academic" | "promotion" | "notification" | "other";
export const CATEGORIES: Category[] = ["event", "conference", "job", "newsletter", "receipt", "personal", "academic", "promotion", "notification", "other"];

export interface EmailSummary {
  id: string; subject: string; from: string; receivedAt: string;
  status: "INBOX" | "ARCHIVED"; category: Category | null; topic: string | null; summary: string | null;
}
export interface EmailAnalysis {
  topic: string; summary: string; category: Category; relevance: "low" | "medium" | "high";
  dates: { label: string; date: string; kind: string }[]; actionItems: string[]; entities: string[]; model: string;
}
export interface EmailDetail extends EmailSummary { body: string; labels: string[]; threadId: string; archivedAt: string | null; analysis: EmailAnalysis | null }

export interface Stats { total: number; inbox: number; archived: number; unanalyzed: number; pendingRecommendations: number; byCategory: Record<string, number> }

export type Action = "KEEP" | "ARCHIVE" | "REVIEW";
export interface Recommendation {
  id: string; runId: string; emailId: string; action: Action; reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED"; executed: boolean; createdAt: string; decidedAt?: string; email: EmailSummary | null;
}
export interface AgentStep { index: number; thought?: string; tool: string; args: unknown; result: unknown; isError: boolean; durationMs: number }
export interface AgentRun {
  id: string; goal: string; mode: string; model: string; status: "running" | "completed" | "max_steps" | "failed";
  steps: AgentStep[]; llmCalls: number; finalAnswer?: string; error?: string; startedAt: string; finishedAt?: string;
}
export interface RunDetail { run: AgentRun; recommendations: Recommendation[] }
export interface RunListItem { id: string; goal: string; status: AgentRun["status"]; mode: string; startedAt: string; steps: number; recommendations: number; approved: number; rejected: number; pending: number }
export interface Health { ok: boolean; llmMode: "openai" | "mock"; model: string }
