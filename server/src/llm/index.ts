import type { Config } from "../config";
import { MockLLMClient } from "./mock";
import { LiveLLMClient } from "./live";

export interface ToolCall {
  id: string;
  name: string;
  arguments: string;
  extra?: unknown;
}

export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; toolCalls?: ToolCall[] }
  | { role: "tool"; toolCallId: string; name: string; content: string };

export interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ChatRequest {
  messages: ChatMessage[];
  tools?: ToolSpec[];
  json?: boolean;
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
