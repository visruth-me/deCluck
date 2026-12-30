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
  label: string;
  date: string;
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
  model: string;
}

export interface RawEmail {
  externalId: string;
  threadId: string;
  fromName: string;
  fromAddress: string;
  subject: string;
  body: string;
  receivedAt: Date;
}

export interface Email extends RawEmail {
  id: string;
  status: EmailStatus;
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
  executed: boolean;
}

export interface AgentStep {
  index: number;
  tool: string;
  args: unknown;
  result: unknown;
  isError: boolean;
}

export type RunStatus = "running" | "completed" | "max_steps" | "failed";

export interface AgentRun {
  id: string;
  goal: string;
  mode: string;
  model: string;
  status: RunStatus;
  steps: AgentStep[];
  llmCalls: number;
  finalAnswer?: string;
  error?: string;
  startedAt: Date;
}

export interface EmailFilter {
  status?: EmailStatus;
  category?: Category;
  sender?: string;
  before?: Date;
  after?: Date;
}

export interface StatsGroup { status: EmailStatus; category: Category | "unanalyzed"; n: number }

export interface EmailStore {
  list(filter?: EmailFilter): Promise<Email[]>;
  countGroups(): Promise<StatsGroup[]>;
  get(id: string): Promise<Email | null>;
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
}

export interface RecommendationStore {
  upsertForRun(rec: Pick<Recommendation, "runId" | "emailId" | "action" | "reason">): Promise<Recommendation>;
  get(id: string): Promise<Recommendation | null>;
  list(filter?: RecommendationFilter): Promise<Recommendation[]>;
  count(filter?: RecommendationFilter): Promise<number>;
  save(rec: Recommendation): Promise<void>;
}

export interface Stores {
  emails: EmailStore;
  runs: RunStore;
  recommendations: RecommendationStore;
  reset(): Promise<void>;
}
