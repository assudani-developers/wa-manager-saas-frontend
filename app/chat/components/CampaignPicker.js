"use client";

import { useState } from "react";
import { format } from "date-fns";
import { Check, Search } from "lucide-react";

/** Choose one campaign to see only its chats. */
export default function CampaignPicker({ campaigns, selected, master, onPick, onClose }) {
  const [q, setQ] = useState("");
  const words = q.trim().toLowerCase();
  const shown = campaigns.filter((c) => !words || `${c.name} ${c.template_name} ${c.client_username || ""}`.toLowerCase().includes(words));

  return (
    <>
      <div className="ch-scrim" onClick={onClose} />
      <div className="ch-picker" role="dialog" aria-label="Choose a campaign" onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <label className="ch-search">
          <Search size={17} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a campaign" autoFocus />
        </label>
        <div className="ch-picker-list">
          {!words && (
            <button type="button" aria-current={!selected} onClick={() => onPick(null)}>
              <span><strong>All campaigns</strong><small>Show every chat</small></span>
              {!selected && <Check size={17} />}
            </button>
          )}
          {shown.map((c) => (
            <button type="button" key={c.id} aria-current={selected === c.id} onClick={() => onPick(c.id)}>
              <span>
                <strong>{c.name}</strong>
                <small>
                  {format(new Date(c.created_at), "d MMM yyyy")}, sent to {c.people}
                  {master && c.client_username ? `, ${c.client_username}` : ""}
                </small>
              </span>
              <span className={`ch-replies ${c.unread_reply_count ? "new" : ""}`}>
                {c.reply_count} {c.reply_count === 1 ? "reply" : "replies"}
                {c.unread_reply_count > 0 && <small>{c.unread_reply_count} unread</small>}
              </span>
            </button>
          ))}
          {shown.length === 0 && <p>{campaigns.length ? "No campaign with that name." : "No campaigns yet."}</p>}
        </div>
      </div>
    </>
  );
}
