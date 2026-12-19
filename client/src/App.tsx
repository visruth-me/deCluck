import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { AgentView } from "./components/AgentView";
import { HistoryView } from "./components/HistoryView";
import { InboxView } from "./components/InboxView";
import type { Health, Stats } from "./types";

type Tab = "inbox" | "agent" | "history";

export default function App() {
  const [tab, setTab] = useState<Tab>("agent");
  const [stats, setStats] = useState<Stats | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [offline, setOffline] = useState(false);
  const [version, setVersion] = useState(0); // bumped whenever data may have changed (decisions, new runs)
  const [selectedEmail, setSelectedEmail] = useState<string | null>(null);

  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => { api.health().then(setHealth).catch(() => setOffline(true)); }, []);
  useEffect(() => { api.stats().then((s) => { setStats(s); setOffline(false); }).catch(() => setOffline(true)); }, [version]);

  const openEmail = (id: string) => { setSelectedEmail(id); setTab("inbox"); };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand"><span className="logo">🐔</span> DeCluck <small>AI inbox assistant</small></div>
        <nav className="tabs">
          {(["agent", "inbox", "history"] as Tab[]).map((t) => (
            <button key={t} className={tab === t ? "tab active" : "tab"} onClick={() => setTab(t)}>
              {t === "agent" ? "Agent" : t === "inbox" ? "Inbox" : "History"}
              {t === "agent" && stats && stats.pendingRecommendations > 0 && <span className="pill">{stats.pendingRecommendations}</span>}
            </button>
          ))}
        </nav>
        {health && (
          <span className={`mode ${health.llmMode}`} title={health.llmMode === "mock" ? "Offline scripted stand-in, not a real model. Set LLM_MODE=openai for the real agent." : "Real LLM with tool calling"}>
            {health.llmMode === "mock" ? "MOCK MODE" : health.model}
          </span>
        )}
      </header>

      {offline && <div className="banner error">Can't reach the API. Is the server running on port 4000, and is MongoDB up? (See README)</div>}
      {stats && stats.unanalyzed > 0 && <div className="banner">Analyzing {stats.unanalyzed} email(s) in the background… reload in a moment.</div>}

      <StatsBar stats={stats} />
      <main>
        {tab === "agent" && <AgentView version={version} onChanged={refresh} onOpenEmail={openEmail} />}
        {tab === "inbox" && <InboxView version={version} selectedId={selectedEmail} onSelect={setSelectedEmail} />}
        {tab === "history" && <HistoryView version={version} onChanged={refresh} onOpenEmail={openEmail} />}
      </main>
    </div>
  );
}

function StatsBar({ stats }: { stats: Stats | null }) {
  if (!stats) return null;
  const items: [string, number][] = [["In inbox", stats.inbox], ["Archived", stats.archived], ["Awaiting your decision", stats.pendingRecommendations]];
  return (
    <section className="stats">
      {items.map(([label, n]) => (<div className="stat" key={label}><b>{n}</b><span>{label}</span></div>))}
      <div className="stat cats">
        {Object.entries(stats.byCategory).sort((a, b) => b[1] - a[1]).map(([c, n]) => (<span key={c} className={`badge cat-${c}`}>{c} {n}</span>))}
      </div>
    </section>
  );
}
