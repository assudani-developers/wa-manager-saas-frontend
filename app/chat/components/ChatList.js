"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle, Bell, BellOff, Check, CheckCheck, ChevronDown, Clock, Mail, MailOpen, Megaphone, MoreVertical, Pin, PinOff, Search, SquarePen, X,
} from "lucide-react";
import CampaignPicker from "./CampaignPicker";
import PopMenu from "./PopMenu";
import useLongPress from "../useLongPress";
import { alertsOn, setAlerts } from "../../lib/alerts";
import { displayName, drafts, initials, listTime, previewText, toneOf, windowLeft } from "../lib";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
  { key: "replied", label: "Replied" },
  { key: "open", label: "Window open" },
];

export function Ticks({ status, size = 16 }) {
  if (status === "sending") return <Clock size={size - 3} className="tick" aria-label="Sending" />;
  if (status === "failed") return <AlertCircle size={size - 1} className="tick failed" aria-label="Not sent" />;
  if (status === "read") return <CheckCheck size={size} className="tick read" aria-label="Read" />;
  if (status === "delivered") return <CheckCheck size={size} className="tick" aria-label="Delivered" />;
  return <Check size={size} className="tick" aria-label="Sent" />;
}

export function Avatar({ contact, size = 48 }) {
  return (
    <span className="ch-avatar" aria-hidden="true" style={{ width: size, height: size, background: toneOf(contact.id), fontSize: size * 0.36 }}>
      {initials(contact)}
    </span>
  );
}

const ChatRow = memo(function ChatRow({ chat, open, draft, left, master, onOpen, onPoint, onMenu }) {
  const pointing = useRef(null);
  const unread = Number(chat.unread_count || 0);
  const press = useLongPress((x, y) => onMenu(chat, x, y));
  return (
    <div
      className={`ch-row ${open ? "open" : ""} ${unread ? "unread" : ""}`}
      {...press}
    >
      <button type="button" className="ch-row-main" onClick={() => onOpen(chat)}
        onPointerEnter={(e) => { if (e.pointerType === "mouse") pointing.current = setTimeout(() => onPoint(chat.id), 90); }}
        onPointerLeave={() => clearTimeout(pointing.current)}
        aria-current={open ? "true" : undefined}>
        <Avatar contact={chat} />
        <span className="ch-row-body">
          <span className="ch-row-top">
            <span className="ch-row-name">{displayName(chat)}</span>
            <time>{listTime(chat.last_message_time)}</time>
          </span>
          <span className="ch-row-bottom">
            <span className="ch-row-text">
              {draft ? (
                <><em>Draft:</em> {draft}</>
              ) : (
                <>
                  {chat.last_message_direction === "outbound" && <Ticks status={chat.last_message_status} />}
                  {previewText(chat.last_message) || "No messages yet"}
                </>
              )}
            </span>
            {chat.pinned && <Pin size={14} className="ch-pin" aria-label="Pinned" />}
            {unread > 0 && <b className="ch-count" aria-label={`${unread} unread`}>{unread > 99 ? "99+" : unread}</b>}
          </span>
          {(master || left) && (
            <span className="ch-tags">
              {left && <span className="ch-window-left" title="You can write freely until this time runs out"><Clock size={12} /> {left}</span>}
              {master && (
                <span className={`ch-owner ${chat.user_id ? "" : "none"}`}>{chat.client_owner_name || (chat.user_id ? "My account" : "No client yet")}</span>
              )}
            </span>
          )}
        </span>
      </button>
      <button
        type="button"
        className="ch-row-more"
        aria-label={`Options for ${displayName(chat)}`}
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          onMenu(chat, box.left, box.bottom);
        }}
      >
        <ChevronDown size={18} />
      </button>
    </div>
  );
});

const emptyText = (view, query, campaign) => {
  if (query) return ["Nothing found", "Try a name, a number or a word from the message."];
  if (campaign && view.filter === "replied") return ["No replies yet", "The moment someone replies to this campaign, the chat appears here."];
  if (view.filter === "unread") return ["You are all caught up", "Every message has been read."];
  if (view.filter === "open") return ["No open windows right now", "You can write freely for 24 hours after a person's last message. After that, send a template."];
  if (view.filter === "replied") return ["No one has replied yet", "Chats appear here once people write back."];
  return ["No chats yet", "Send a campaign or message a new number to start."];
};

export default function ChatList({
  view, onView, query, onQuery, chats, state, hasMore, onMore, onReload, openId, onOpen, onPoint, onPin, onUnread, onRead, onNew,
  campaigns, onCampaign, master, clients,
}) {
  const [menu, setMenu] = useState(null);
  const [picking, setPicking] = useState(false);
  const [alerts, setAlertState] = useState(false);
  const listRef = useRef(null);
  const endRef = useRef(null);
  const more = useRef(onMore);
  more.current = onMore;
  const campaign = view?.campaign ? campaigns.find((c) => c.id === view.campaign) || { id: view.campaign, name: "This campaign" } : null;

  useEffect(() => setAlertState(alertsOn()), []);

  // Keeps the time left on every row up to date
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 60000);
    return () => clearInterval(timer);
  }, []);

  // The next page loads shortly before you reach the end
  useEffect(() => {
    if (!hasMore || !endRef.current) return;
    const watcher = new IntersectionObserver((entries) => entries[0].isIntersecting && more.current(), { root: listRef.current, rootMargin: "500px" });
    watcher.observe(endRef.current);
    return () => watcher.disconnect();
  }, [hasMore, state]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: 0 });
  }, [view, query]);

  const openRowMenu = useCallback(
    (chat, x, y) =>
      setMenu({
        x,
        y,
        items: [
          { icon: chat.pinned ? PinOff : Pin, label: chat.pinned ? "Unpin chat" : "Pin to top", onClick: () => onPin(chat) },
          Number(chat.unread_count) > 0
            ? { icon: MailOpen, label: "Mark as read", onClick: () => onRead(chat.id) }
            : { icon: Mail, label: "Mark as unread", onClick: () => onUnread(chat) },
        ],
      }),
    [onPin, onUnread, onRead]
  );

  const toggleAlerts = async () => {
    await setAlerts(!alerts);
    setAlertState(!alerts);
  };

  const [emptyTitle, emptyNote] = emptyText(view || { filter: "all" }, query, campaign);

  return (
    <aside className="ch-list" aria-label="Chats">
      <header className="ch-list-head">
        <div className="ch-title">
          <h1>Chats</h1>
          <button type="button" className="ch-icon" title="Message a new number" aria-label="Message a new number" onClick={onNew}>
            <SquarePen size={20} />
          </button>
          <button
            type="button"
            className="ch-icon"
            title="More"
            aria-label="More options"
            onClick={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              setMenu({
                x: box.right - 230,
                y: box.bottom + 4,
                items: [{ icon: alerts ? BellOff : Bell, label: alerts ? "Turn off message alerts" : "Turn on message alerts", onClick: toggleAlerts }],
              });
            }}
          >
            <MoreVertical size={20} />
          </button>
        </div>

        <label className="ch-search">
          <Search size={17} />
          <input value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Search name, number or message" aria-label="Search chats" />
          {query && (
            <button type="button" aria-label="Clear search" onClick={() => onQuery("")}>
              <X size={16} />
            </button>
          )}
        </label>

        <div className={`ch-campaign ${campaign ? "on" : ""}`}>
          <button type="button" className="ch-campaign-pick" aria-expanded={picking} onClick={() => setPicking(!picking)}>
            <Megaphone size={17} />
            <span>
              <strong>{campaign ? campaign.name : "All campaigns"}</strong>
              {campaign?.people != null && <small>{campaign.reply_count} of {campaign.people} people replied</small>}
            </span>
            {!campaign && <ChevronDown size={17} />}
          </button>
          {campaign && (
            <button type="button" className="ch-campaign-clear" aria-label="Show chats from all campaigns" title="Show all chats" onClick={() => onCampaign(null)}>
              <X size={17} />
            </button>
          )}
        </div>
        {picking && (
          <CampaignPicker campaigns={campaigns} selected={view?.campaign} master={master} onClose={() => setPicking(false)} onPick={(id) => { setPicking(false); onCampaign(id); }} />
        )}

        {master && (
          <div className="ch-admin">
            <select aria-label="Client" value={view?.client || "all"} onChange={(e) => onView({ client: e.target.value })}>
              <option value="all">Every client</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.username}</option>)}
            </select>
            <select aria-label="Whose chats" value={view?.scope || "all"} onChange={(e) => onView({ scope: e.target.value })}>
              <option value="all">All chats</option>
              <option value="assigned">With a client</option>
              <option value="unassigned">No client yet</option>
            </select>
          </div>
        )}

        <div className="ch-filters" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button key={f.key} type="button" aria-pressed={view?.filter === f.key} onClick={() => onView({ filter: f.key })}>
              {campaign && f.key === "all" ? "Everyone" : f.label}
            </button>
          ))}
        </div>
      </header>

      <div className="ch-rows" ref={listRef} aria-busy={state === "loading"}>
        {state === "loading" && chats.length === 0 ? (
          Array.from({ length: 8 }, (_, i) => <div key={i} className="ch-skeleton"><i /><span><b /><b /></span></div>)
        ) : state === "error" ? (
          <div className="ch-empty">
            <strong>Chats did not load</strong>
            <p>Check your internet, then try again.</p>
            <button type="button" className="btn-secondary" onClick={onReload}>Try again</button>
          </div>
        ) : chats.length === 0 ? (
          <div className="ch-empty"><strong>{emptyTitle}</strong><p>{emptyNote}</p></div>
        ) : (
          <>
            {chats.map((chat) => (
              <ChatRow
                key={chat.id}
                chat={chat}
                open={openId === chat.id}
                draft={openId === chat.id ? "" : drafts.get(String(chat.id))?.trim() || ""}
                left={windowLeft(chat.window_from)}
                master={master}
                onOpen={onOpen}
                onPoint={onPoint}
                onMenu={openRowMenu}
              />
            ))}
            {hasMore && <div ref={endRef} className="ch-more"><div className="loading-spinner" /></div>}
          </>
        )}
      </div>

      {menu && <PopMenu {...menu} onClose={() => setMenu(null)} />}
    </aside>
  );
}
