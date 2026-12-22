"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { Plus, Check, CheckCheck } from "lucide-react";
import { format, isToday, isYesterday, startOfMonth, endOfMonth } from "date-fns";
import api, { getChatCampaigns, lastSeen, load } from "../lib/api";
import RepliesLink from "../components/RepliesLink";
import { getSocket } from "../lib/socket";
import { isMessageForWorkspace } from "../lib/session";

const count = (value) => Number(value || 0).toLocaleString("en-IN");
const share = (part, whole) => (whole > 0 ? Math.min(100, Math.round((part / whole) * 100)) : 0);

const replyTime = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (isToday(date)) return format(date, "h:mm a");
  return isYesterday(date) ? "Yesterday" : format(date, "d MMM");
};

/** The three ticks every WhatsApp user knows: sent, delivered, read. */
function MessageJourney({ stats }) {
  const status = stats.campaignStatus || {};
  const sent = Number(stats.totalMessagesSent || 0);
  const read = Number(status.read || 0);
  const delivered = Number(status.delivered || 0); // includes the ones that were read
  const failed = Number(status.failed || 0);

  const steps = [
    { label: "Sent", value: sent, icon: <Check size={18} color="var(--ink-3)" />, color: "var(--line-strong)" },
    { label: "Delivered", value: delivered, icon: <CheckCheck size={18} color="var(--ink-3)" />, color: "var(--ink-3)" },
    { label: "Read", value: read, icon: <CheckCheck size={18} color="var(--royal)" />, color: "var(--royal)" },
  ];

  return (
    <section className="panel">
      <h2 className="panel-title">Messages you sent</h2>
      {sent === 0 && failed === 0 ? (
        <div style={{ padding: "26px 0 8px" }}>
          <p style={{ margin: "0 0 16px", color: "var(--ink-2)", maxWidth: "52ch" }}>
            Nothing was sent in these dates. Send a campaign and you will see here how many people received and read it.
          </p>
          <Link href="/campaigns/new" className="btn-secondary">Create a campaign</Link>
        </div>
      ) : (
        <>
          <dl className="journey">
            {steps.map((step, i) => (
              <div key={step.label}>
                <dt>
                  {step.icon} {step.label}
                </dt>
                <dd>
                  {count(step.value)}
                  <small>{i === 0 ? "messages" : `${share(step.value, sent)}% of sent`}</small>
                </dd>
              </div>
            ))}
          </dl>
          {steps.map((step) => (
            <div className="track" key={step.label} role="img" aria-label={`${step.label}: ${share(step.value, sent)}%`}>
              <div style={{ width: `${share(step.value, sent)}%`, background: step.color }} />
            </div>
          ))}
          {failed > 0 && (
            <p style={{ margin: "16px 0 0", fontSize: "14px", color: "var(--ink-2)" }}>
              <strong style={{ fontWeight: 600, color: "var(--red)" }}>{count(failed)} could not be delivered.</strong>{" "}
              Their charge goes back to your wallet. <Link href="/campaigns" style={{ color: "var(--royal)" }}>See which campaigns</Link>
            </p>
          )}
        </>
      )}
    </section>
  );
}

export default function DashboardPage() {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState(null);
  const [replies, setReplies] = useState(null);
  const [campaigns, setCampaigns] = useState([]);
  const [startDate, setStartDate] = useState(() => format(startOfMonth(new Date()), "yyyy-MM-dd"));
  const [endDate, setEndDate] = useState(() => format(endOfMonth(new Date()), "yyyy-MM-dd"));
  const refreshTimer = useRef(null);
  const replyTimer = useRef(null);
  const latestRequest = useRef(0);

  const loadStats = useCallback(
    async (fresh = false) => {
      if (!startDate || !endDate) return;
      const request = ++latestRequest.current;
      try {
        const saved = fresh ? null : lastSeen("/api/dashboard", { startDate, endDate });
        if (saved) setStats(saved);
        const res = fresh
          ? await api.get("/api/dashboard", { params: { startDate, endDate, nocache: "1" } })
          : await load("/api/dashboard", { startDate, endDate });
        if (request !== latestRequest.current) return; // a newer date range was picked meanwhile
        setStats(res.data);
        setError(null);
      } catch (err) {
        if (request === latestRequest.current) {
          setError(err.response?.data?.error || "Could not load your numbers. Check your connection and try again.");
        }
      }
    },
    [startDate, endDate]
  );

  const loadReplies = useCallback(async () => {
    getChatCampaigns().then((res) => setCampaigns((res.data || []).filter((c) => c.people > 0).slice(0, 4))).catch(() => {});
    try {
      const res = await api.get("/api/messages/inbound");
      setReplies(Array.isArray(res.data) ? res.data.slice(0, 6) : []);
    } catch {
      setReplies((prev) => prev || []);
    }
  }, []);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  useEffect(() => {
    loadReplies();
  }, [loadReplies]);

  // During a campaign events arrive many times a second: refresh once things settle for a moment
  useEffect(() => {
    const socket = getSocket();
    const refreshSoon = () => {
      if (refreshTimer.current) return;
      refreshTimer.current = setTimeout(() => {
        refreshTimer.current = null;
        loadStats(true);
      }, 2000);
    };
    const onMessage = (msg) => {
      if (!isMessageForWorkspace(msg)) return;
      if (msg.direction === "inbound" && !replyTimer.current) {
        replyTimer.current = setTimeout(() => {
          replyTimer.current = null;
          loadReplies();
        }, 800);
      }
      refreshSoon();
    };

    socket.on("new_message", onMessage);
    socket.on("message_status", refreshSoon);
    socket.on("campaign_progress", refreshSoon);
    return () => {
      socket.off("new_message", onMessage);
      socket.off("message_status", refreshSoon);
      socket.off("campaign_progress", refreshSoon);
      clearTimeout(refreshTimer.current);
      refreshTimer.current = null;
      clearTimeout(replyTimer.current);
      replyTimer.current = null;
    };
  }, [loadStats, loadReplies]);

  return (
    <div className="page-container overview">
      <header className="overview-head">
        <div>
          <h1 className="page-title" style={{ margin: 0 }}>Overview</h1>
          <p style={{ margin: "4px 0 0", color: "var(--ink-2)" }}>How your messages are doing.</p>
        </div>
        <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
          <input
            type="date"
            aria-label="From date"
            className="form-input"
            style={{ width: "auto", padding: "8px 12px", fontSize: "14px" }}
            value={startDate}
            max={endDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
          <span style={{ color: "var(--ink-3)", fontSize: "14px" }}>to</span>
          <input
            type="date"
            aria-label="To date"
            className="form-input"
            style={{ width: "auto", padding: "8px 12px", fontSize: "14px" }}
            value={endDate}
            min={startDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
          <Link href="/campaigns/new" className="btn-primary">
            <Plus size={18} /> New campaign
          </Link>
        </div>
      </header>

      {error && (
        <div className="window-warning" role="alert">
          <span className="window-warning-text">{error}</span>
          <button type="button" className="btn-secondary" onClick={() => loadStats(true)}>Try again</button>
        </div>
      )}

      {!stats && !error && (
        <div className="loading-container">
          <div className="loading-spinner" />
        </div>
      )}

      {stats && (
        <>
          <div className="overview-grid">
            <MessageJourney stats={stats} />
            <section className="panel">
              <h2 className="panel-title" style={{ marginBottom: "6px" }}>Your audience</h2>
              <Link href="/chat" className="fact-row">Replies received <b>{count(stats.totalMessagesReceived)}</b></Link>
              <Link href="/campaigns" className="fact-row">Campaigns in these dates <b>{count(stats.totalCampaigns)}</b></Link>
              <Link href="/contacts" className="fact-row">All contacts <b>{count(stats.totalLeads)}</b></Link>
              <Link href="/contacts" className="fact-row">Contact lists <b>{count(stats.totalLists)}</b></Link>
            </section>
          </div>

          {campaigns.length > 0 && (
            <section className="panel" style={{ marginTop: "18px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "12px" }}>
                <h2 className="panel-title">Replies to your latest campaigns</h2>
                <Link href="/campaigns" style={{ color: "var(--royal)", fontSize: "14px", fontWeight: 600, textDecoration: "none" }}>All campaigns</Link>
              </div>
              <div className="reply-campaigns">
                {campaigns.map((c) => (
                  <div key={c.id}>
                    <p className="one-line" title={c.name}><strong>{c.name}</strong> to {count(c.people)}</p>
                    <RepliesLink campaign={c} />
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="panel" style={{ marginTop: "18px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "12px", marginBottom: "6px" }}>
              <h2 className="panel-title">Latest replies</h2>
              <Link href="/chat" style={{ color: "var(--royal)", fontSize: "14px", fontWeight: 600, textDecoration: "none" }}>Open chats</Link>
            </div>
            {!replies ? (
              <p className="panel-note">Loading replies...</p>
            ) : replies.length === 0 ? (
              <p className="panel-note">No one has replied yet. Replies to your campaigns will show here.</p>
            ) : (
              replies.map((reply) => (
                <Link key={reply.id} href={`/chat?contactId=${reply.contact_id}`} className="reply-row">
                  <strong className="one-line">{reply.name || `+${reply.phone_number}`}</strong>
                  <span className="one-line">{reply.message_body || "Sent a file"}</span>
                  <time style={{ fontSize: "13.5px", color: "var(--ink-3)", whiteSpace: "nowrap" }}>{replyTime(reply.timestamp)}</time>
                </Link>
              ))
            )}
          </section>
        </>
      )}
    </div>
  );
}
