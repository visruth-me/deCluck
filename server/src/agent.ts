import type { ChatMessage, LLMClient, ToolCall } from "./llm";
import { ALL_TOOLS, ToolError, toolSpecs, type Tool, type ToolContext } from "./tools";
import type { AgentRun, AgentStep, Stores } from "./types";

export function systemPrompt(now: Date): string {
  return `You are DeCluck, an assistant that helps a user organise their email inbox.
Today's date is ${now.toISOString().slice(0, 10)}.

You work by investigating with tools, then recommending. You cannot read the inbox directly; use the tools.

Tools:
- search_emails: find emails by keywords/filters
- get_email_details: read one full email
- search_related_emails: find related emails (same thread, sender, people/events, topic)
- get_email_context: extracted dates (with isPast/daysUntil computed for you), action items, age
- recommend_email_action: propose KEEP, ARCHIVE or REVIEW for one email

How to work:
1. Decide what the user's goal needs, then search. Try different queries or filters if results look incomplete.
2. Check get_email_context before judging whether something is still relevant. Never compute dates yourself; trust isPast and daysUntil.
3. Look at related emails when one email's relevance depends on others (e.g. a reminder in a thread you are about to archive).
4. Call recommend_email_action once for each email you have actually investigated and have a view on. Base the reason on evidence from the tools.
5. Recommendations are only proposals. You cannot archive or delete anything; the user approves or rejects each one. If a tool returns an error, read it and adjust.
6. If the goal is only a question (e.g. "what deadlines are coming up?"), answer it from tool results; recommending is optional.
7. When done, reply with a short summary for the user: what you found, grouped by KEEP / ARCHIVE / REVIEW, and anything needing attention first. Do not invent emails or facts that tools did not return.`;
}

export interface AgentDeps {
  stores: Stores;
  llm: LLMClient;
  now?: () => Date;
  maxSteps?: number; // max LLM round-trips
  maxToolCalls?: number; // max tool executions in total
  tools?: Tool[];
}

const MAX_RESULT_CHARS = 12_000; // what we feed back to the model; the full result is still stored

/**
 * The agent loop. Each turn:
 *   1. send the conversation + tool definitions to the LLM
 *   2. if it asks for tools: validate args, run them, append results, go to 1
 *   3. if it answers in plain text: that is the final answer, stop
 * Limits: maxSteps LLM calls and maxToolCalls tool executions. Every step is persisted.
 */
export async function runAgent(goal: string, deps: AgentDeps): Promise<AgentRun> {
  const { stores, llm } = deps;
  const now = deps.now ?? (() => new Date());
  const maxSteps = deps.maxSteps ?? 8;
  const maxToolCalls = deps.maxToolCalls ?? 30;
  const tools = deps.tools ?? ALL_TOOLS;
  const specs = toolSpecs(tools);

  const run = await stores.runs.create({
    goal, mode: llm.mode, model: llm.model, status: "running", steps: [], llmCalls: 0, startedAt: now(),
  });
  const messages: ChatMessage[] = [{ role: "system", content: systemPrompt(now()) }, { role: "user", content: goal }];
  let toolCalls = 0;

  try {
    let finished = false;
    for (let turn = 0; turn < maxSteps && !finished; turn++) {
      const res = await llm.chat({ messages, tools: specs });
      run.llmCalls++;

      if (res.toolCalls.length === 0) {
        run.finalAnswer = res.content ?? "(The model returned no answer.)";
        run.status = "completed";
        finished = true;
        break;
      }

      messages.push({ role: "assistant", content: res.content, toolCalls: res.toolCalls });
      for (const call of res.toolCalls) {
        const step: AgentStep = { index: run.steps.length + 1, thought: res.content ?? undefined, tool: call.name, args: null, result: null, isError: false, durationMs: 0 };
        const started = Date.now();
        if (toolCalls >= maxToolCalls) {
          step.isError = true;
          step.result = { error: `Tool call budget (${maxToolCalls}) exhausted. Stop calling tools and write your final answer.` };
        } else {
          toolCalls++;
          await executeTool(call, tools, { stores, runId: run.id, now }, step);
        }
        step.durationMs = Date.now() - started;
        run.steps.push(step);
        messages.push({ role: "tool", toolCallId: call.id, name: call.name, content: clip(JSON.stringify(step.result)) });
      }
      await stores.runs.save(run); // persist progress after every turn
    }

    if (!finished) {
      // Step limit reached: ask for a wrap-up with no tools so the user still gets an answer.
      messages.push({ role: "user", content: "You have reached the step limit. Without calling any tools, summarise what you found and recommended so far." });
      const res = await llm.chat({ messages });
      run.llmCalls++;
      run.finalAnswer = res.content ?? "Step limit reached.";
      run.status = "max_steps";
    }
  } catch (err) {
    run.status = "failed";
    run.error = err instanceof Error ? err.message : String(err);
  }

  run.finishedAt = now();
  await stores.runs.save(run);
  return run;
}

async function executeTool(call: ToolCall, tools: Tool[], ctx: ToolContext, step: AgentStep) {
  const tool = tools.find((t) => t.name === call.name);
  if (!tool) {
    step.isError = true;
    step.result = { error: `Unknown tool "${call.name}". Available: ${tools.map((t) => t.name).join(", ")}.` };
    return;
  }
  let raw: unknown;
  try {
    raw = call.arguments ? JSON.parse(call.arguments) : {};
  } catch {
    step.args = call.arguments;
    step.isError = true;
    step.result = { error: "Arguments were not valid JSON." };
    return;
  }
  step.args = raw;
  const parsed = tool.schema.safeParse(raw);
  if (!parsed.success) {
    step.isError = true;
    step.result = { error: "Invalid arguments: " + parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ") };
    return;
  }
  try {
    step.result = await tool.handler(parsed.data, ctx);
  } catch (err) {
    step.isError = true;
    // Expected problems (ToolError) are shown as-is; surprises get a generic message so internals don't leak to the model.
    step.result = { error: err instanceof ToolError ? err.message : "The tool failed unexpectedly." };
    if (!(err instanceof ToolError)) console.error(`[agent] tool ${call.name} crashed:`, err);
  }
}

function clip(s: string) {
  return s.length > MAX_RESULT_CHARS ? s.slice(0, MAX_RESULT_CHARS) + '..."(truncated)"' : s;
}
