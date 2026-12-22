import type { Category } from "../types";
import type { ChatMessage, ChatRequest, ChatResponse, LLMClient, ToolCall } from "./index";

/**
 * OFFLINE STAND-IN, NOT AN AGENT.
 * It exists so tests and demos run without an API key. It follows a fixed
 * search -> inspect -> recommend -> summarise script and uses keyword rules for analysis.
 * The real reasoning lives in LiveLLMClient; the loop, tools and guardrails around this
 * class are the same code in both modes.
 */
export class MockLLMClient implements LLMClient {
  readonly mode = "mock" as const;
  readonly model = "mock-heuristic-v1";

  async chat(req: ChatRequest): Promise<ChatResponse> {
    if (req.json) return { content: JSON.stringify(mockAnalyze(req.messages)), toolCalls: [] };
    if (req.tools?.length) return mockAgentStep(req.messages);
    return { content: "Mock mode: no further summary available.", toolCalls: [] };
  }
}

// ---------------------------------------------------------------- analysis

const MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December";
const DATE_RX = new RegExp(`(${MONTHS})\\s+(\\d{1,2}),\\s+(\\d{4})`, "g");
const monthIndex = (m: string) => ["January","February","March","April","May","June","July","August","September","October","November","December"].indexOf(m) + 1;

function categorize(text: string, address: string): Category {
  const t = text.toLowerCase();
  if (/verification code|was delivered|password reset/.test(t)) return "notification";
  if (/receipt|invoice|order #|order total|booking confirmed|renews|renew automatically|has been paid/.test(t)) return "receipt";
  if (/flash sale|use code|promo code/.test(t)) return "promotion";
  if (address.endsWith("@mail.example")) return "personal";
  if (/assignment|registrar|scholarship|registration window/.test(t)) return "academic";
  if (/career fair|webinar|hackathon/.test(t)) return "event";
  if (/conference|summit|workshop|\bconf\b/.test(t)) return "conference";
  if (/interview|internship|your application|new roles|opportunity at|application to/.test(t)) return "job";
  if (/newsletter|digest|issue #|what's new|stories|articles/.test(t)) return "newsletter";
  return "other";
}

function mockAnalyze(messages: ChatMessage[]) {
  const user = messages.find((m) => m.role === "user");
  const email = JSON.parse(user && "content" in user ? (user.content as string) : "{}") as {
    from: string; subject: string; body: string;
  };
  const addr = /<(.+)>/.exec(email.from)?.[1] ?? email.from;
  const category = categorize(`${email.subject}\n${email.body}`, addr);

  const dates: { label: string; date: string; kind: "deadline" | "event" | "other" }[] = [];
  for (const m of email.body.matchAll(DATE_RX)) {
    const iso = `${m[3]}-${String(monthIndex(m[1]!)).padStart(2, "0")}-${String(m[2]).padStart(2, "0")}`;
    const before = email.body.slice(Math.max(0, (m.index ?? 0) - 70), m.index ?? 0).replace(/\s+/g, " ").trim();
    const kind = /(by|before|closes?|due|deadline|ends?|until|renews?|expires?)\s*(on|at)?\s*$/i.test(before) || /(closes|due|deadline|ends|renew)/i.test(before) ? "deadline"
      : /(on|from|takes place|see you)\s*$/i.test(before) ? "event" : "other";
    const label = before.split(" ").slice(-6).join(" ").replace(/\s+(on|by|before|until|at|from|in)$/i, "");
    dates.push({ label: label || "Date mentioned", date: iso, kind });
  }

  const sentences = email.body.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  const passive = ["newsletter", "promotion", "notification", "receipt"].includes(category);
  const actionItems = passive ? [] : sentences.filter((s) => /\b(please|confirm|submit|reply|let me know|send it|sign up|register|can you)\b/i.test(s)).slice(0, 2);

  const NOT_ENTITY = new Set(["The", "Thanks", "Thank", "Hi", "Your", "Please", "Dear", "Best", "Our", "New", "Use", "See", "We", "Register", "Join", "Order", "Booking"]);
  const entities = new Set<string>();
  const fromName = email.from.replace(/\s*<.*>/, "").trim();
  if (fromName) entities.add(fromName);
  for (const m of `${email.subject}\n${email.body}`.matchAll(/\b([A-Z][A-Za-z]+(?: +(?:[A-Z][A-Za-z]+|ML|AI|CS\d+))+)\b/g)) {
    const words = m[1]!.split(/\s+/);
    while (words.length && NOT_ENTITY.has(words[0]!)) words.shift();
    if (words.length >= 2 && words.length <= 4) entities.add(words.join(" "));
  }

  return {
    topic: email.subject.replace(/^(re|fwd?):\s*/i, "").slice(0, 120),
    summary: sentences.slice(0, 2).join(" ").slice(0, 260) || email.subject,
    category,
    relevance: passive ? "low" : actionItems.length || dates.some((d) => d.kind === "deadline") ? "high" : "medium",
    dates,
    actionItems,
    entities: [...entities].slice(0, 6),
  };
}

// ------------------------------------------------------------ agent script

const STOP = new Set(["help","please","find","show","clean","cleanup","emails","email","mail","related","about","that","this","with","from","which","what","have","should","need","needs","into","identify","recommend","keep","archive","review","messages","inbox","those","there","their","them","more","longer","relevant","old","older","upcoming","important","attention","require","requires","topic","conversations","conversation","deadlines","deadline","events","event","anything","everything","tell","give","list","check","look","going","been","will","would","could","some","just","please"]);

function parse(content: string): any { try { return JSON.parse(content); } catch { return null; } }

function mockAgentStep(messages: ChatMessage[]): ChatResponse {
  const goal = (messages.find((m) => m.role === "user") as { content: string } | undefined)?.content ?? "";
  const calls = messages.flatMap((m) => (m.role === "assistant" ? m.toolCalls ?? [] : []));
  const results = messages.filter((m): m is Extract<ChatMessage, { role: "tool" }> => m.role === "tool");
  let id = 0;
  const call = (name: string, args: unknown): ToolCall => ({ id: `mock_${messages.length}_${id++}`, name, arguments: JSON.stringify(args) });

  const search = results.find((r) => r.name === "search_emails");
  if (!search) {
    const terms = [...new Set(goal.toLowerCase().match(/[a-z]{4,}/g) ?? [])].filter((w) => !STOP.has(w));
    return { content: null, toolCalls: [call("search_emails", { ...(terms.length ? { query: terms.join(" ") } : {}), status: "INBOX", limit: 12 })] };
  }
  const found: { id: string }[] = parse(search.content)?.emails ?? [];
  const targets = found.slice(0, 10).map((e) => e.id);

  const contexts = new Map<string, any>();
  for (const r of results) if (r.name === "get_email_context") { const c = parse(r.content); if (c?.emailId) contexts.set(c.emailId, c); }
  const needContext = targets.filter((tid) => !calls.some((c) => c.name === "get_email_context" && parse(c.arguments)?.emailId === tid));
  if (needContext.length) return { content: null, toolCalls: needContext.map((tid) => call("get_email_context", { emailId: tid })) };

  const recommended = new Map<string, number>();
  for (const c of calls) if (c.name === "recommend_email_action") { const a = parse(c.arguments); if (a?.emailId) recommended.set(a.emailId, (recommended.get(a.emailId) ?? 0) + 1); }
  // Recover from guardrail rejections: re-recommend REVIEW once.
  const toRetry = results.filter((r) => r.name === "recommend_email_action" && parse(r.content)?.error)
    .map((r) => calls.find((c) => c.id === r.toolCallId)).filter(Boolean)
    .map((c) => parse(c!.arguments)?.emailId as string).filter((eid) => (recommended.get(eid) ?? 0) < 2);
  const todo = [...targets.filter((tid) => !recommended.has(tid) && contexts.has(tid)).map((tid) => ({ tid, retry: false })), ...toRetry.map((tid) => ({ tid, retry: true }))];
  if (todo.length) {
    return { content: null, toolCalls: todo.map(({ tid, retry }) => call("recommend_email_action", { emailId: tid, ...decide(contexts.get(tid), retry) })) };
  }

  const n = recommended.size;
  return { content: `Mock mode summary: I examined ${found.length} email(s) and made recommendations for ${n}. Review each one below and approve or reject it. (This text comes from the offline mock, not a language model.)`, toolCalls: [] };
}

function decide(ctx: any, retry: boolean): { action: "KEEP" | "ARCHIVE" | "REVIEW"; reason: string } {
  if (retry) return { action: "REVIEW", reason: "An archive recommendation was blocked by a safety check, so this needs your judgement." };
  const upcoming = (ctx.dates ?? []).filter((d: any) => !d.isPast);
  const past = (ctx.dates ?? []).filter((d: any) => d.isPast);
  if (upcoming.length) return { action: "KEEP", reason: `Has an upcoming date: ${upcoming[0].label} on ${upcoming[0].date} (in ${upcoming[0].daysUntil} days).` };
  if (past.length) return { action: "ARCHIVE", reason: `All dates in this email have passed (latest: ${past[past.length - 1].date}), and nothing else needs action.` };
  if (["newsletter", "promotion", "notification"].includes(ctx.category) && ctx.ageInDays > 30)
    return { action: "ARCHIVE", reason: `${ctx.category} from ${ctx.ageInDays} days ago with no dates or actions.` };
  if (ctx.ageInDays > 180) return { action: "ARCHIVE", reason: `Very old (${ctx.ageInDays} days) with no dates or actions.` };
  return { action: "REVIEW", reason: "No clear dates; not obviously stale, so it needs a human look." };
}
