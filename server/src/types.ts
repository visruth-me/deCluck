// All shared types in one place: the domain objects, then the data-access interfaces.
// The agent, tools and services only know about these, never about Mongoose or Gmail.

// ---------------------------------------------------------------- domain

export const CATEGORIES = [
  "event",
  "conference",
  "job",
  "newsletter",
  "receipt",
  "personal",
  "academic",
  "promotion",
  "notification",
  "other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export type EmailStatus = "INBOX" | "ARCHIVED";

export interface EmailDate {
  label: string; // e.g. "Early-bird registration closes"
  date: string; // ISO date, YYYY-MM-DD
  kind: "deadline" | "event" | "other";
}

export interface EmailAnalysis {
  topic: string;
  summary: string;
  category: Category;
  relevance: "low" | "medium" | "high";
  dates: EmailDate[];
  actionItems: string[];
  entities: string[];
  analyzedAt: string;
  model: string;
}

/** What a mail source (sample data now, Gmail later) hands to ingestion. */
export interface RawEmail {
  externalId: string;
  threadId: string;
  fromName: string;
  fromAddress: string;
  subject: string;
  body: string;
  receivedAt: Date;
  labels: string[];
}

export interface Email extends RawEmail {
  id: string;
  status: EmailStatus;
  archivedAt?: Date;
  analysis?: EmailAnalysis;
}

export type RecommendedAction = "KEEP" | "ARCHIVE" | "REVIEW";
export type RecommendationStatus = "PENDING" | "APPROVED" | "REJECTED";

export interface Recommendation {
  id: string;
  runId: string;
  emailId: string;
  action: RecommendedAction;
  reason: string;
  status: RecommendationStatus;
  createdAt: Date;
  decidedAt?: Date;
  executed: boolean; // true once an approved ARCHIVE has actually been applied
}

export interface AgentStep {
  index: number;
  thought?: string; // any text the model wrote alongside its tool call
  tool: string;
  args: unknown;
  result: unknown;
  isError: boolean;
  durationMs: number;
}

export type RunStatus = "running" | "completed" | "max_steps" | "failed";

export interface AgentRun {
  id: string;
  goal: string;
  mode: string; // "openai" | "mock"
  model: string;
  status: RunStatus;
  steps: AgentStep[];
  llmCalls: number;
  finalAnswer?: string;
  error?: string;
  startedAt: Date;
  finishedAt?: Date;
}

// ----------------------------------------------------- data-access interfaces
// Mongoose implements them for the real app; an in-memory version is used by tests.

export interface EmailFilter {
  status?: EmailStatus;
  category?: Category;
  sender?: string; // substring match on name or address
  before?: Date;
  after?: Date;
}

export interface EmailStore {
  list(filter?: EmailFilter): Promise<Email[]>;
  get(id: string): Promise<Email | null>;
  /** Insert emails that are not stored yet (matched by externalId). Returns how many were new. */
  insertNew(emails: RawEmail[]): Promise<number>;
  setAnalysis(id: string, analysis: EmailAnalysis): Promise<void>;
  setStatus(id: string, status: EmailStatus): Promise<void>;
}

export interface RunStore {
  create(run: Omit<AgentRun, "id">): Promise<AgentRun>;
  save(run: AgentRun): Promise<void>;
  get(id: string): Promise<AgentRun | null>;
  list(limit?: number): Promise<AgentRun[]>;
}

export interface RecommendationFilter {
  status?: Recommendation["status"];
  runId?: string;
  emailId?: string;
}

export interface RecommendationStore {
  /** One recommendation per (run, email): a later call for the same pair replaces a PENDING one. */
  upsertForRun(rec: Pick<Recommendation, "runId" | "emailId" | "action" | "reason">): Promise<Recommendation>;
  get(id: string): Promise<Recommendation | null>;
  list(filter?: RecommendationFilter): Promise<Recommendation[]>;
  save(rec: Recommendation): Promise<void>;
}

export interface Stores {
  emails: EmailStore;
  runs: RunStore;
  recommendations: RecommendationStore;
  /** Dev reset: wipe everything. Used by `--reset`. */
  reset(): Promise<void>;
}
