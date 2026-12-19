// The only thing the agent and analyzer know about "the model".
// OpenAIClient talks to a real API; MockLLMClient lets tests and demos run offline.

import type { Config } from "../config";
import { MockLLMClient } from "./mock";
import { OpenAIClient } from "./openai";

export interface ToolCall {
  id: string;
  name: string;
  arguments: string; // raw JSON string exactly as the model produced it (validated by our code)
}

export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; toolCalls?: ToolCall[] }
  | { role: "tool"; toolCallId: string; name: string; content: string };

export interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>; // JSON Schema
}

export interface ChatRequest {
  messages: ChatMessage[];
  tools?: ToolSpec[];
  json?: boolean; // ask for a JSON object response (used for email analysis)
}

export interface ChatResponse {
  content: string | null;
  toolCalls: ToolCall[];
}

export interface LLMClient {
  readonly mode: "openai" | "mock";
  readonly model: string;
  chat(req: ChatRequest): Promise<ChatResponse>;
}

export function createLLM(cfg: Config): LLMClient {
  return cfg.LLM_MODE === "openai" ? new OpenAIClient(cfg.OPENAI_API_KEY!, cfg.OPENAI_MODEL, cfg.OPENAI_BASE_URL) : new MockLLMClient();
}
