// The "openai" npm package is just an HTTP client for the chat-completions API format.
// Many providers (Gemini, Groq, Ollama...) copy that format, so one client works for all of them:
// choose the provider with LLM_BASE_URL and LLM_MODEL.
import OpenAI from "openai";
import type { ChatMessage, ChatRequest, ChatResponse, LLMClient } from "./index";

export class LiveLLMClient implements LLMClient {
  readonly mode = "live" as const;
  private client: OpenAI;
  constructor(apiKey: string, readonly model: string, baseURL?: string) {
    this.client = new OpenAI({ apiKey, baseURL, timeout: 60_000, maxRetries: 1 });
  }

  async chat(req: ChatRequest): Promise<ChatResponse> {
    const res = await this.client.chat.completions.create({
      model: this.model,
      messages: req.messages.map(toWireMessage) as any,
      ...(req.tools?.length
        ? { tools: req.tools.map((t) => ({ type: "function" as const, function: { name: t.name, description: t.description, parameters: t.parameters } })) }
        : {}),
      ...(req.json ? { response_format: { type: "json_object" as const } } : {}),
    });
    const msg = res.choices[0]?.message;
    return {
      content: msg?.content ?? null,
      toolCalls: (msg?.tool_calls ?? [])
        .filter((c: any) => c.type === "function")
        .map((c: any) => ({ id: c.id, name: c.function.name, arguments: c.function.arguments, ...(c.extra_content ? { extra: c.extra_content } : {}) })),
    };
  }
}

function toWireMessage(m: ChatMessage) {
  if (m.role === "assistant") {
    return {
      role: "assistant",
      content: m.content,
      ...(m.toolCalls?.length
        ? { tool_calls: m.toolCalls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: c.arguments }, ...(c.extra ? { extra_content: c.extra } : {}) })) }
        : {}),
    };
  }
  if (m.role === "tool") return { role: "tool", tool_call_id: m.toolCallId, content: m.content };
  return m;
}
