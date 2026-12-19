import { useEffect, useState } from "react";
import { api } from "../api";
import type { RunDetail } from "../types";
import { RunView } from "./RunView";

const EXAMPLES = [
  "Help me clean up old conference-related emails",
  "Find emails that require my attention",
  "Which newsletters and promotions can I archive?",
  "Find important deadlines and upcoming events",
  "Show me everything related to Orbital Labs",
];

interface Props { version: number; onChanged: () => void; onOpenEmail: (id: string) => void }

export function AgentView({ onChanged, onOpenEmail }: Props) {
  const [goal, setGoal] = useState("");
  const [detail, setDetail] = useState<RunDetail | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");

  // Open the most recent run on first load so the page isn't empty after a refresh.
  useEffect(() => { api.runs().then((r) => (r[0] ? api.run(r[0].id).then(setDetail) : undefined)).catch(() => {}); }, []);

  async function submit(text: string) {
    if (!text.trim() || running) return;
    setRunning(true); setError("");
    try { setDetail(await api.runAgent(text.trim())); setGoal(""); onChanged(); }
    catch (e) { setError((e as Error).message); }
    finally { setRunning(false); }
  }

  return (
    <div className="agent">
      <section className="panel ask">
        <form onSubmit={(e) => { e.preventDefault(); submit(goal); }}>
          <textarea rows={2} placeholder="Tell DeCluck what you want, e.g. “Help me clean up old conference-related emails”" value={goal} onChange={(e) => setGoal(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(goal); } }} />
          <button className="btn primary" disabled={running || goal.trim().length < 3}>{running ? "Investigating…" : "Run agent"}</button>
        </form>
        <div className="examples">{EXAMPLES.map((x) => <button key={x} className="chip" disabled={running} onClick={() => submit(x)}>{x}</button>)}</div>
        {running && <p className="note">The agent is searching and reading your emails. This can take up to a minute with a real model.</p>}
        {error && <p className="error-text">{error}</p>}
      </section>
      {detail && <RunView detail={detail} onChanged={(d) => { setDetail(d); onChanged(); }} onOpenEmail={onOpenEmail} />}
    </div>
  );
}
