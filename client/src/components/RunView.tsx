import { useState } from "react";
import { api } from "../api";
import type { Recommendation, RunDetail } from "../types";
import { ActionBadge, fmtDate } from "./Badges";

interface Props { detail: RunDetail; onChanged: (d: RunDetail) => void; onOpenEmail: (id: string) => void }

/** One agent run: the request, recommendations with approve/reject, the final answer, and the full activity trace. */
export function RunView({ detail, onChanged, onOpenEmail }: Props) {
  const { run, recommendations } = detail;
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function decide(rec: Recommendation, decision: "approve" | "reject") {
    setBusy(rec.id); setError("");
    try { await api.decide(rec.id, decision); onChanged(await api.run(run.id)); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(null); }
  }

  return (
    <div className="run">
      <section className="panel">
        <div className="request"><span className="who">You asked</span><p>{run.goal}</p></div>
        {run.status === "failed" && <p className="error-text">The agent failed: {run.error}</p>}
        {run.finalAnswer && (
          <div className="answer"><span className="who">DeCluck{run.mode === "mock" && " (mock mode)"}</span><p>{run.finalAnswer}</p></div>
        )}
        {run.status === "max_steps" && <p className="note">The agent hit its step limit, so this is a partial result.</p>}
      </section>

      <section className="panel">
        <h3>Recommendations <small>nothing changes until you approve</small></h3>
        {error && <p className="error-text">{error}</p>}
        {recommendations.length === 0 && <p className="empty">The agent made no recommendations for this request.</p>}
        <ul className="recs">
          {recommendations.map((r) => (
            <li key={r.id} className={`rec ${r.status.toLowerCase()}`}>
              <div className="row">
                <ActionBadge action={r.action} />
                <button className="link subject" onClick={() => r.email && onOpenEmail(r.email.id)}>{r.email?.subject ?? "(email missing)"}</button>
              </div>
              <p className="reason">{r.reason}</p>
              <div className="row actions">
                {r.status === "PENDING" ? (
                  <>
                    <button className="btn approve" disabled={busy === r.id} onClick={() => decide(r, "approve")}>
                      {r.action === "ARCHIVE" ? "Approve & archive" : "Approve"}
                    </button>
                    <button className="btn reject" disabled={busy === r.id} onClick={() => decide(r, "reject")}>Reject</button>
                  </>
                ) : (
                  <span className={`decision ${r.status.toLowerCase()}`}>
                    {r.status === "APPROVED" ? (r.executed ? "✓ Approved · email archived" : "✓ Approved") : "✕ Rejected"}
                    {r.decidedAt && <> · {fmtDate(r.decidedAt)}</>}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel">
        <h3>Agent activity <small>{run.steps.length} tool call(s) · {run.llmCalls} model call(s) · {run.model}</small></h3>
        <ol className="steps">
          {run.steps.map((s) => (
            <li key={s.index} className={s.isError ? "step error" : "step"}>
              {s.thought && <p className="thought">💭 {s.thought}</p>}
              <details>
                <summary><code>{s.tool}</code> {summarizeArgs(s.args)} <span className="ms">{s.durationMs} ms</span>{s.isError && <span className="badge act-ARCHIVE">error</span>}</summary>
                <div className="io"><b>Arguments</b><pre>{JSON.stringify(s.args, null, 2)}</pre><b>Result returned to the agent</b><pre>{JSON.stringify(s.result, null, 2)}</pre></div>
              </details>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function summarizeArgs(args: unknown) {
  if (!args || typeof args !== "object") return null;
  const text = Object.entries(args as Record<string, unknown>).map(([k, v]) => `${k}=${typeof v === "string" ? v.slice(0, 28) : JSON.stringify(v)}`).join(", ");
  return <span className="args">{text}</span>;
}
