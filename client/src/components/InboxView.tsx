import { useEffect, useState } from "react";
import { api } from "../api";
import { CATEGORIES, type EmailDetail as Detail, type EmailSummary } from "../types";
import { CategoryBadge, fmtDate } from "./Badges";

interface Props { version: number; selectedId: string | null; onSelect: (id: string | null) => void }

export function InboxView({ version, selectedId, onSelect }: Props) {
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("INBOX");
  const [emails, setEmails] = useState<EmailSummary[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    const t = setTimeout(() => { api.emails({ q, category, status }).then(setEmails).catch((e) => setError(e.message)); }, 200);
    return () => clearTimeout(t);
  }, [q, category, status, version]);

  return (
    <div className={`inbox ${selectedId ? "has-detail" : ""}`}>
      <section className="panel list">
        <div className="filters">
          <input placeholder="Search emails…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="INBOX">Inbox</option><option value="ARCHIVED">Archived</option><option value="">Everything</option>
          </select>
        </div>
        {error && <p className="error-text">{error}</p>}
        <ul className="email-list">
          {emails.map((e) => (
            <li key={e.id} className={e.id === selectedId ? "selected" : ""} onClick={() => onSelect(e.id)}>
              <div className="row"><b className="from">{e.from.replace(/<.*>/, "").trim()}</b><span className="date">{fmtDate(e.receivedAt)}</span></div>
              <div className="subject">{e.subject}</div>
              <div className="row"><span className="snippet">{e.summary}</span><CategoryBadge category={e.category} /></div>
            </li>
          ))}
          {emails.length === 0 && <li className="empty">No emails match.</li>}
        </ul>
      </section>
      <section className="panel detail"><EmailDetail id={selectedId} version={version} onBack={() => onSelect(null)} /></section>
    </div>
  );
}

function EmailDetail({ id, version, onBack }: { id: string | null; version: number; onBack: () => void }) {
  const [email, setEmail] = useState<Detail | null>(null);
  useEffect(() => { setEmail(null); if (id) api.email(id).then(setEmail).catch(() => setEmail(null)); }, [id, version]);
  if (!id) return <p className="empty">Select an email to read it.</p>;
  if (!email) return <p className="empty">Loading…</p>;
  const a = email.analysis;
  return (
    <article>
      <button className="link back" onClick={onBack}>← Back to list</button>
      <h2>{email.subject}</h2>
      <p className="meta">{email.from} · {fmtDate(email.receivedAt)} · <CategoryBadge category={email.category} />{" "}
        {email.status === "ARCHIVED" && <span className="badge act-ARCHIVE">archived</span>}</p>
      <pre className="body">{email.body}</pre>
      {a && (
        <div className="analysis">
          <h3>What DeCluck understood <small>(extracted by {a.model})</small></h3>
          <p><b>Topic:</b> {a.topic} · <b>Relevance:</b> {a.relevance}</p>
          <p>{a.summary}</p>
          {a.dates.length > 0 && <><b>Dates</b><ul>{a.dates.map((d, i) => <li key={i}>{d.date} — {d.label} <em>({d.kind})</em></li>)}</ul></>}
          {a.actionItems.length > 0 && <><b>Action items</b><ul>{a.actionItems.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
          {a.entities.length > 0 && <p><b>Related entities:</b> {a.entities.join(" · ")}</p>}
        </div>
      )}
    </article>
  );
}
