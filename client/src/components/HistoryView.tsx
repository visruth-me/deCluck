import { useEffect, useState } from "react";
import { api } from "../api";
import type { RunDetail, RunListItem } from "../types";
import { fmtDate } from "./Badges";
import { RunView } from "./RunView";

interface Props { version: number; onChanged: () => void; onOpenEmail: (id: string) => void }

export function HistoryView({ version, onChanged, onOpenEmail }: Props) {
  const [runs, setRuns] = useState<RunListItem[]>([]);
  const [detail, setDetail] = useState<RunDetail | null>(null);
  useEffect(() => { api.runs().then(setRuns).catch(() => {}); }, [version]);

  return (
    <div className="history">
      <section className="panel">
        <h3>Past agent runs</h3>
        {runs.length === 0 && <p className="empty">No runs yet. Ask the agent something first.</p>}
        <ul className="runs">
          {runs.map((r) => (
            <li key={r.id} className={detail?.run.id === r.id ? "selected" : ""} onClick={() => api.run(r.id).then(setDetail)}>
              <div className="row"><b>{r.goal}</b><span className="date">{fmtDate(r.startedAt)}</span></div>
              <div className="row small">
                <span>{r.status}{r.mode === "mock" && " · mock"}</span><span>{r.steps} steps</span><span>{r.recommendations} recs</span>
                <span className="ok">{r.approved} approved</span><span className="no">{r.rejected} rejected</span><span>{r.pending} pending</span>
              </div>
            </li>
          ))}
        </ul>
      </section>
      {detail && <RunView detail={detail} onChanged={(d) => { setDetail(d); onChanged(); }} onOpenEmail={onOpenEmail} />}
    </div>
  );
}
