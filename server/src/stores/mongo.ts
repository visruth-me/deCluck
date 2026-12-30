import mongoose, { Schema, isValidObjectId, model } from "mongoose";
import {
  CATEGORIES, type AgentRun, type Email, type EmailFilter, type EmailStore, type RawEmail, type Recommendation, type RecommendationFilter,
  type RecommendationStore, type RunStore, type StatsGroup, type Stores,
} from "../types";

// ---------------------------------------------------------------- schemas 
const analysisSchema = new Schema(
  {
    topic: String,
    summary: String,
    category: { type: String, enum: CATEGORIES },
    relevance: { type: String, enum: ["low", "medium", "high"] },
    dates: [{ label: String, date: String, kind: String, _id: false }],
    actionItems: [String],
    entities: [String],
    model: String,
  },
  { _id: false },
);

const emailSchema = new Schema({
  externalId: { type: String, required: true, unique: true },
  threadId: { type: String, index: true },
  fromName: String,
  fromAddress: { type: String, index: true },
  subject: String,
  body: String,
  receivedAt: { type: Date, index: true },
  status: { type: String, enum: ["INBOX", "ARCHIVED"], default: "INBOX", index: true },
  analysis: analysisSchema,
});

const stepSchema = new Schema(
  { index: Number, tool: String, args: Schema.Types.Mixed, result: Schema.Types.Mixed, isError: Boolean },
  { _id: false },
);

const runSchema = new Schema({
  goal: String,
  mode: String,
  model: String,
  status: { type: String, enum: ["running", "completed", "max_steps", "failed"] },
  steps: [stepSchema],
  llmCalls: Number,
  finalAnswer: String,
  error: String,
  startedAt: Date,
});

const recommendationSchema = new Schema({
  runId: { type: String, index: true },
  emailId: { type: String, index: true },
  action: { type: String, enum: ["KEEP", "ARCHIVE", "REVIEW"] },
  reason: String,
  status: { type: String, enum: ["PENDING", "APPROVED", "REJECTED"], default: "PENDING", index: true },
  createdAt: { type: Date, default: Date.now },
  decidedAt: Date,
  executed: { type: Boolean, default: false },
});

const EmailModel = model("Email", emailSchema);
const RunModel = model("AgentRun", runSchema);
const RecommendationModel = model("Recommendation", recommendationSchema);

// ---------------------------------------------------------------- stores

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Mongoose documents -> plain domain objects. Everything outside this file sees only these.
function toEmail(d: any): Email {
  const o = d.toObject ? d.toObject() : d;
  return {
    id: String(o._id), externalId: o.externalId, threadId: o.threadId, fromName: o.fromName,
    fromAddress: o.fromAddress, subject: o.subject, body: o.body, receivedAt: o.receivedAt,
    status: o.status,
    analysis: o.analysis?.topic ? { ...o.analysis, dates: o.analysis.dates ?? [] } : undefined,
  };
}
function toRun(d: any): AgentRun {
  const o = d.toObject ? d.toObject() : d;
  return {
    id: String(o._id), goal: o.goal, mode: o.mode, model: o.model, status: o.status,
    steps: o.steps ?? [], llmCalls: o.llmCalls ?? 0, finalAnswer: o.finalAnswer ?? undefined,
    error: o.error ?? undefined, startedAt: o.startedAt,
  };
}
function toRec(d: any): Recommendation {
  const o = d.toObject ? d.toObject() : d;
  return {
    id: String(o._id), runId: o.runId, emailId: o.emailId, action: o.action, reason: o.reason,
    status: o.status, createdAt: o.createdAt, decidedAt: o.decidedAt ?? undefined, executed: !!o.executed,
  };
}

class MongoEmailStore implements EmailStore {
  async list(f: EmailFilter = {}) {
    const q: Record<string, any> = {};
    if (f.status) q.status = f.status;
    if (f.category) q["analysis.category"] = f.category;
    if (f.sender) {
      const rx = new RegExp(escapeRegex(f.sender), "i");
      q.$or = [{ fromName: rx }, { fromAddress: rx }];
    }
    if (f.before || f.after) {
      q.receivedAt = {};
      if (f.before) q.receivedAt.$lt = f.before;
      if (f.after) q.receivedAt.$gt = f.after;
    }
    return (await EmailModel.find(q).sort({ receivedAt: -1 })).map(toEmail);
  }
  async countGroups() {
    const rows = await EmailModel.aggregate<{ _id: { status: StatsGroup["status"]; category: StatsGroup["category"] }; n: number }>([
      { $group: { _id: { status: "$status", category: { $ifNull: ["$analysis.category", "unanalyzed"] } }, n: { $sum: 1 } } },
    ]);
    return rows.map((r) => ({ status: r._id.status, category: r._id.category, n: r.n }));
  }
  async get(id: string) {
    if (!isValidObjectId(id)) return null;
    const d = await EmailModel.findById(id);
    return d ? toEmail(d) : null;
  }
  async insertNew(emails: RawEmail[]) {
    if (emails.length === 0) return 0;
    const existing = new Set(
      (await EmailModel.find({ externalId: { $in: emails.map((e) => e.externalId) } }, { externalId: 1 })).map((d) => d.externalId),
    );
    const fresh = emails.filter((e) => !existing.has(e.externalId));
    if (fresh.length) await EmailModel.insertMany(fresh.map((e) => ({ ...e, status: "INBOX" })));
    return fresh.length;
  }
  async setAnalysis(id: string, analysis: NonNullable<Email["analysis"]>) {
    await EmailModel.updateOne({ _id: id }, { $set: { analysis } });
  }
  async setStatus(id: string, status: Email["status"]) {
    await EmailModel.updateOne({ _id: id }, { $set: { status } });
  }
}

class MongoRunStore implements RunStore {
  async create(run: Omit<AgentRun, "id">) { return toRun(await RunModel.create(run)); }
  async save(run: AgentRun) {
    const { id, ...rest } = run;
    await RunModel.updateOne({ _id: id }, { $set: rest });
  }
  async get(id: string) {
    if (!isValidObjectId(id)) return null;
    const d = await RunModel.findById(id);
    return d ? toRun(d) : null;
  }
  async list(limit = 50) { return (await RunModel.find().sort({ startedAt: -1 }).limit(limit)).map(toRun); }
}

class MongoRecommendationStore implements RecommendationStore {
  async upsertForRun(input: Pick<Recommendation, "runId" | "emailId" | "action" | "reason">) {
    const existing = await RecommendationModel.findOne({ runId: input.runId, emailId: input.emailId, status: "PENDING" });
    if (existing) {
      existing.action = input.action;
      existing.reason = input.reason;
      await existing.save();
      return toRec(existing);
    }
    return toRec(await RecommendationModel.create({ ...input, status: "PENDING", executed: false }));
  }
  async get(id: string) {
    if (!isValidObjectId(id)) return null;
    const d = await RecommendationModel.findById(id);
    return d ? toRec(d) : null;
  }
  async list(f: RecommendationFilter = {}) {
    return (await RecommendationModel.find(f).sort({ createdAt: -1 })).map(toRec);
  }
  async count(f: RecommendationFilter = {}) { return RecommendationModel.countDocuments(f); }
  async save(rec: Recommendation) {
    const { id, ...rest } = rec;
    await RecommendationModel.updateOne({ _id: id }, { $set: rest });
  }
}

export async function connectMongo(uri: string) {
  mongoose.set("strictQuery", true);
  await mongoose.connect(uri);
}
export function createMongoStores(): Stores {
  return {
    emails: new MongoEmailStore(), runs: new MongoRunStore(), recommendations: new MongoRecommendationStore(),
    reset: async () => { await Promise.all([EmailModel.deleteMany({}), RunModel.deleteMany({}), RecommendationModel.deleteMany({})]); },
  };
}
