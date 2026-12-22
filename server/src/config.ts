import "dotenv/config";
import { z } from "zod";

// An empty "KEY=" line in .env arrives as "". Treat that as unset.
const optionalText = z.string().optional().transform((v) => v || undefined);

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  CLIENT_ORIGIN: z.string().default("http://localhost:5173"),
  MONGODB_URI: z.string().default("mongodb://localhost:27017/decluck"),
  LLM_MODE: z.enum(["live", "mock"]).default("mock"), // live = a real model over the network
  LLM_API_KEY: optionalText,
  LLM_MODEL: optionalText, // exact model id from your provider
  LLM_BASE_URL: optionalText, // chat-completions endpoint; unset = OpenAI. Gemini, Groq, Ollama etc. all work.
  ANALYZE_WITH_MOCK: z.enum(["true", "false"]).default("false"), // spend the LLM quota on the agent, not on bulk analysis
  AGENT_MAX_STEPS: z.coerce.number().int().min(1).max(20).default(8),
  AGENT_MAX_TOOL_CALLS: z.coerce.number().int().min(1).max(100).default(30),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const cfg = schema.parse(env);
  if (cfg.LLM_MODE === "live" && (!cfg.LLM_API_KEY || !cfg.LLM_MODEL)) {
    throw new Error("LLM_MODE=live requires LLM_API_KEY and LLM_MODEL. Set them in server/.env, or use LLM_MODE=mock.");
  }
  return cfg;
}
