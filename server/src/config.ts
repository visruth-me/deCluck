import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  CLIENT_ORIGIN: z.string().default("http://localhost:5173"),
  MONGODB_URI: z.string().default("mongodb://localhost:27017/decluck"),
  LLM_MODE: z.enum(["openai", "mock"]).default("mock"),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_MODEL: z.string().default("gpt-4o-mini"),
  OPENAI_BASE_URL: z.string().optional(), // set to use any OpenAI-compatible API (Gemini, Groq, Ollama...)
  ANALYZE_WITH_MOCK: z.enum(["true", "false"]).default("false"), // spend the LLM quota on the agent, not on bulk analysis
  AGENT_MAX_STEPS: z.coerce.number().int().min(1).max(20).default(8),
  AGENT_MAX_TOOL_CALLS: z.coerce.number().int().min(1).max(100).default(30),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const cfg = schema.parse(env);
  if (cfg.LLM_MODE === "openai" && !cfg.OPENAI_API_KEY) {
    throw new Error("LLM_MODE=openai requires OPENAI_API_KEY. Set it in server/.env, or use LLM_MODE=mock.");
  }
  return cfg;
}
