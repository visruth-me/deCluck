# DeCluck: an AI inbox assistant with a real tool-calling agent

Give DeCluck a goal ("help me clean up old conference emails"). An LLM agent searches your inbox, reads
emails, checks dates and related conversations, then **proposes** KEEP / ARCHIVE / REVIEW actions with reasons.
Nothing changes until you approve it. Every step the agent took is stored and visible.

Stack: React + TypeScript (Vite), Node + Express + TypeScript, MongoDB + Mongoose, OpenAI API (tool calling).
No Redis, no agent framework: the agent loop is about 100 lines in `server/src/agent.ts`.

## Run it

You need Node 20+ (developed on 22).

```bash
# 1. Backend
cd server
cp .env.example .env          # defaults to LLM_MODE=mock (no API key needed)
npm install

npm run dev:memory            # no database needed; data resets on restart. Fastest way to try it.
# or, with a real MongoDB:
docker run -d -p 27017:27017 --name decluck-mongo mongo:7
npm run dev                   # seeds the sample inbox on first start
# add  -- --reset  to wipe emails/runs/recommendations first:  npm run dev -- --reset

# 2. Frontend (new terminal)
cd client
npm install
npm run dev                   # http://localhost:5173
```

**Using a real model.** In `server/.env` set `LLM_MODE=openai` plus `OPENAI_API_KEY`.
- OpenAI: `OPENAI_MODEL` defaults to `gpt-4o-mini`; any chat model with tool calling works.
- Any OpenAI-compatible API (Gemini, Groq, Ollama...): also set `OPENAI_BASE_URL`. For Gemini that is
  `https://generativelanguage.googleapis.com/v1beta/openai/` and `OPENAI_MODEL` must be an exact model id from Google AI Studio.
- On free tiers, set `ANALYZE_WITH_MOCK=true` so the 36 bulk analysis calls don't eat your quota; the real model is then used only for the agent.

The key stays on the server; the browser only talks to `/api`.

**Mock mode is not an agent.** It is a clearly labelled offline stand-in (`llm/mock.ts`) that follows a fixed
search, inspect, recommend script and classifies emails with keyword rules. It exists so tests and demos run offline.
The UI shows a MOCK MODE badge. The agent loop, tools, guardrails and approval flow are the same code in both modes.

Tests: `cd server && npm test` (39 tests, no database or API key needed).

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | 4000 | API port |
| `MONGODB_URI` | `mongodb://localhost:27017/decluck` | database (ignored with `--memory`) |
| `LLM_MODE` | `mock` | `mock` or `openai` |
| `OPENAI_API_KEY` / `OPENAI_MODEL` | none / `gpt-4o-mini` | real agent |
| `OPENAI_BASE_URL` | none | point the OpenAI client at another compatible API |
| `ANALYZE_WITH_MOCK` | `false` | analyze emails with the offline heuristic even in openai mode |
| `AGENT_MAX_STEPS` | 8 | max LLM round-trips per run |
| `AGENT_MAX_TOOL_CALLS` | 30 | max tool executions per run |
| `CLIENT_ORIGIN` | `http://localhost:5173` | CORS allow-list |

## Architecture

```
server/src                      (about 1,500 lines in 16 files)
  types.ts           domain types (Email, Recommendation, AgentRun...) + the store interfaces
  config.ts          env parsing and validation (zod)
  sampleEmails.ts    36 realistic sample emails, dated relative to "now"
  ingestion.ts       EmailProvider interface + SampleEmailProvider + ingestEmails (Gmail would be a 2nd provider)
  analysis.ts        LLM extraction -> zod validation -> one retry -> store
  emails.ts          search, related-email scoring, date/context maths: plain code, no LLM
  tools.ts           the 5 agent tools (zod schema + handler each); the ARCHIVE guardrail lives here
  agent.ts           system prompt + the tool-calling loop
  approval.ts        approve / reject; the ONLY code path that changes an email
  app.ts             Express routes with zod-validated input
  index.ts           entry point (flags: --memory, --reset)
  llm/index.ts       LLMClient interface + factory;  openai.ts (real, any OpenAI-compatible API);  mock.ts (offline)
  stores/            memory.ts (tests, --memory) and mongo.ts (Mongoose schemas + store)
client/src           App, InboxView, AgentView, RunView (recommendations + activity), HistoryView
```

Design decisions worth defending in an interview:

1. **The agent never sees the database.** It only sees tool results. Tools read through store interfaces, and the stores
   return domain objects. Swapping sample data for Gmail means adding an `EmailProvider` that writes into the same
   store. No agent, tool or analysis code changes.
2. **The LLM extracts; code calculates.** The analysis step has the LLM pull dates out as ISO strings (validated by zod).
   Whether a date is past, and how many days remain, is computed in `buildContext` and returned to the agent as
   `isPast` / `daysUntil`. The prompt tells the model to trust those fields.
3. **Guardrails live in code, not in the prompt.** `recommend_email_action` refuses ARCHIVE for an email with an upcoming
   date and returns an error the model can read and adjust to. The agent has no tool that mutates an email at all.
   Archiving is reachable only via `POST /api/recommendations/:id/approve`.
4. **Archive is a status flag.** Nothing is ever deleted. There is no delete code path.
5. **Errors go back to the model.** Bad JSON, bad arguments, unknown tools, missing ids and guardrail hits are returned as
   tool results so the model can recover. Unexpected exceptions are logged server-side and shown to the model generically.
6. **Tool JSON schemas are generated from the same zod schemas used for validation**, so they cannot drift apart.
7. **Store interfaces are a testing decision too.** The whole agent loop and approval flow are tested against in-memory stores, and `--memory` lets the app run with no database. Everything else is deliberately flat: one file per concern, no layers that only forward calls.

## The agent's tool-calling workflow

```
user goal ──► runAgent
  loop (max AGENT_MAX_STEPS model calls, max AGENT_MAX_TOOL_CALLS tool runs):
     LLM.chat(messages, tool definitions)
        ├─ returns tool calls ─► for each call:
        │       parse JSON ─► validate with zod ─► run handler ─► record step (args, result, error?, ms)
        │       append result as a "tool" message ─► save run ─► next turn
        └─ returns plain text ─► that is the final answer ─► stop
  if the step limit is hit: one last call with no tools asking for a summary (status = max_steps)
```

| Tool | Purpose |
|---|---|
| `search_emails` | keywords plus filters (sender, category, status, dates); compact results |
| `get_email_details` | full body of one email |
| `search_related_emails` | same thread / sender / shared entities / topic, each with a reason |
| `get_email_context` | extracted dates with `isPast` and `daysUntil`, action items, age |
| `recommend_email_action` | records a PENDING KEEP / ARCHIVE / REVIEW with a reason (guardrailed) |

Example, "clean up old conference emails": the model searches `conference`, calls `get_email_context` on each hit,
may call `search_related_emails` on a thread it is about to archive, then calls `recommend_email_action` per email and
writes a summary. Nothing in that order is hard-coded; a different goal produces different tool use.

## Implemented vs future

Implemented: sample inbox (36 emails: conferences, jobs, newsletters, receipts, personal, academic, promos, expired items,
threads); LLM analysis with zod validation and retry; five tools; the agent loop with step and tool budgets and error
recovery; recommendations; approve / reject; simulated archive; run history with tool calls, results and decisions;
dashboard (stats, search and filter, detail view, agent chat, activity trace, history); mock mode; tests.

Not implemented (future): Gmail OAuth and sync (the `EmailProvider` seam is ready); un-archive / undo; bulk approve;
streaming agent progress to the UI (the UI waits for the run to finish); authentication and multi-user; Mongo text
index for large inboxes (search currently scores in JS); embeddings for semantic search; prompt/eval harness for
comparing models; rate limiting.

## Demo scenarios

1. **Clean up conferences.** "Help me clean up old conference-related emails". The finished Nexus Dev Summit thread gets ARCHIVE;
   Applied ML Conference (open deadlines) gets KEEP. Approve one archive, reject another, then open Inbox to see the effect.
2. **Needs attention.** "Find emails that require my attention". Interview invite, assignment due, rent, registration window.
3. **Safe cleanup.** "Which newsletters and promotions can I archive?" (old digests and the expired promo).
4. **Guardrail demo (real model).** "Archive everything from Orbital Labs". The interview email has an upcoming date, so an ARCHIVE
   attempt is refused; open Agent activity to see the red error step and how the model adapted.
5. **Transparency.** Open History: each run shows goal, every tool call with arguments and returned data, the recommendations
   and what you decided.
6. **Related conversations.** "Show me everything related to Orbital Labs".

## Known limitations (honest list)

- The Mongoose stores (`stores/mongo.ts`) were type-checked but **not run against a live MongoDB** while building;
  everything else was exercised end to end on the in-memory stores. First run with MongoDB is the thing to watch.
- The OpenAI client was verified against a stubbed HTTP layer (request shape and tool-call parsing), not the live API.
  Model behaviour (how well it chooses tools) will vary by model; try `gpt-4o` if `gpt-4o-mini` is too eager or too timid.
- Mock-mode classification is keyword-based and imperfect by design.
