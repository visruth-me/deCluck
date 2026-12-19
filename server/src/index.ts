// The one entry point.
//   npm run dev                MongoDB (see MONGODB_URI)
//   npm run dev:memory         no database; data resets on restart
//   add --reset                wipe emails, runs and recommendations first
import { analyzePending } from "./analysis";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { SampleEmailProvider, ingestEmails } from "./ingestion";
import { createLLM } from "./llm";
import { MockLLMClient } from "./llm/mock";
import { createMemoryStores } from "./stores/memory";
import { connectMongo, createMongoStores } from "./stores/mongo";

async function main() {
  const cfg = loadConfig();
  const useMemory = process.argv.includes("--memory");

  let stores;
  if (useMemory) {
    stores = createMemoryStores();
  } else {
    await connectMongo(cfg.MONGODB_URI);
    stores = createMongoStores();
  }
  if (process.argv.includes("--reset")) await stores.reset();

  const llm = createLLM(cfg);
  console.log(`Ingested ${await ingestEmails(new SampleEmailProvider(), stores.emails)} new sample emails.`);

  // Analyze in the background so the server starts at once. ANALYZE_WITH_MOCK=true keeps
  // bulk analysis on the free offline heuristic and saves the real model's quota for the agent.
  analyzePending(stores.emails, cfg.ANALYZE_WITH_MOCK === "true" ? new MockLLMClient() : llm)
    .then((r) => { if (r.analyzed || r.failed.length) console.log(`Analysis: ${r.analyzed} done, ${r.failed.length} failed`, r.failed.slice(0, 3)); })
    .catch((e) => console.error("Background analysis crashed:", e));

  const app = createApp({ stores, llm, clientOrigin: cfg.CLIENT_ORIGIN, agentLimits: { maxSteps: cfg.AGENT_MAX_STEPS, maxToolCalls: cfg.AGENT_MAX_TOOL_CALLS } });
  app.listen(cfg.PORT, () => console.log(`DeCluck API on http://localhost:${cfg.PORT} (storage: ${useMemory ? "memory" : "mongo"}, LLM: ${llm.mode}/${llm.model})`));
}
main().catch((e) => { console.error(e); process.exit(1); });
