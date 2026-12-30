// The only thing the agent and analyzer know about "the model".
// LiveLLMClient talks to a real model over the network; MockLLMClient lets tests and demos run offline.

import type { Config } from "../config";
import { MockLLMClient } from "./mock";
import { LiveLLMClient } from "./live";

export interface ToolCall {
  id: string;
  name: string;
  arguments: string; // raw JSON string exactly as the model produced it (validated by our code)
  extra?: unknown; // provider data that must be echoed back unchanged (Gemini 3 "thought signatures")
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
  readonly mode: "live" | "mock";
  readonly model: string;
  chat(req: ChatRequest): Promise<ChatResponse>;
}

export function createLLM(cfg: Config): LLMClient {
  return cfg.LLM_MODE === "live" ? new LiveLLMClient(cfg.LLM_API_KEY!, cfg.LLM_MODEL!, cfg.LLM_BASE_URL) : new MockLLMClient();
}
