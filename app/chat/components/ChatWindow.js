"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown, ArrowLeft, ChevronDown, ChevronUp, Copy, Info, Mail, MoreVertical, PanelLeftClose, PanelLeftOpen, Phone, Pin, PinOff, Reply, Search, Trash2, X,
} from "lucide-react";
import { useToast } from "../../components/ToastProvider";
import Bubble from "./Bubble";
import Composer from "./Composer";
import ContactPanel from "./ContactPanel";
import PopMenu from "./PopMenu";
import { Avatar } from "./ChatList";
import { dayKey, dayLabel, displayName, previewText, templateNameOf, timeLeft } from "../lib";

export default function ChatWindow({
  contact, thread, templates, readOnly, master, clients, onBack, listHidden, onToggleList, onOlder, onReload, onSend, onRetry, onTemplateSent,
  onDeleteMessage, onDeleteContact, onPin, onUnread, onAssign, onContactSaved, onCampaign,
}) {
  const { showSuccess } = useToast();
  const { messages, window: replyWindow, hasMore, loading, error } = thread;
  const [quote, setQuote] = useState(null);
  const [menu, setMenu] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [showInfo, setShowInfo] = useState(false);
  const [searching, setSearching] = useState(false);
  const [find, setFind] = useState("");
  const [hit, setHit] = useState(0);
  const [flash, setFlash] = useState(null);
  const [unseen, setUnseen] = useState(0);
  const [away, setAway] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [, tick] = useState(0);

  const box = useRef(null);
  const inner = useRef(null);
  const composer = useRef(null);
  const atBottom = useRef(true);
  const loadingOlder = useRef(false);
  const before = useRef({ firstId: null, lastKey: null, count: 0, height: 0 });
  const name = displayName(contact);

  // Refreshes the "time left to reply" line
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, []);

  const toBottom = useCallback((smooth) => {
    box.current?.scrollTo({ top: box.current.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    atBottom.current = true;
    setAway(false);
    setUnseen(0);
  }, []);

  const older = useCallback(
    async (limit) => {
      if (loadingOlder.current) return;
      loadingOlder.current = true;
      try {
        await onOlder(limit);
      } catch {
      } finally {
        loadingOlder.current = false;
      }
    },
    [onOlder]
  );

  // Keep the place you are reading: stay at the bottom, or stay put when older messages load above
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !messages.length) return;
    const last = messages.at(-1);
    const key = last.client_ref || last.id;
    const prev = before.current;
    const grewAbove = prev.firstId && prev.firstId !== messages[0].id && prev.lastKey === key;
    if (grewAbove) el.scrollTop += el.scrollHeight - prev.height;
    else if (prev.lastKey !== key) {
      if (!prev.lastKey || atBottom.current || (last.direction === "outbound" && String(last.id).startsWith("tmp-"))) toBottom(false);
      else if (last.direction === "inbound") setUnseen((n) => n + Math.max(1, messages.length - prev.count));
    }
    before.current = { firstId: messages[0].id, lastKey: key, count: messages.length, height: el.scrollHeight };
  }, [messages, toBottom]);

  // Photos change height once loaded
  useEffect(() => {
    if (!inner.current) return;
    const watcher = new ResizeObserver(() => {
      if (atBottom.current && box.current) box.current.scrollTop = box.current.scrollHeight;
      if (box.current) before.current.height = box.current.scrollHeight;
    });
    watcher.observe(inner.current);
    watcher.observe(box.current);
    return () => watcher.disconnect();
  }, []);

  const onScroll = () => {
    const el = box.current;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    atBottom.current = bottom;
    if (bottom === away) setAway(!bottom);
    if (bottom && unseen) setUnseen(0);
    if (el.scrollTop < 400 && hasMore) older();
  };

  const byMeta = useMemo(() => new Map(messages.filter((m) => m.meta_message_id).map((m) => [m.meta_message_id, m])), [messages]);

  const jumpTo = useCallback((selector, key) => {
    const el = box.current?.querySelector(selector);
    if (!el) return;
    atBottom.current = false;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    setFlash(key);
    setTimeout(() => setFlash(null), 1600);
  }, []);
  const jumpToQuoted = useCallback((metaId) => jumpTo(`[data-meta="${CSS.escape(metaId)}"]`, metaId), [jumpTo]);

  // ---- search inside this chat
  const term = searching ? find.trim() : "";
  const hits = useMemo(() => {
    if (term.length < 2) return [];
    const lower = term.toLowerCase();
    return messages
      .filter((m) => {
        const tpl = templateNameOf(m.message_body);
        const text = tpl ? templates.find((t) => t.name === tpl)?.components?.find((c) => c.type === "BODY")?.text || tpl : m.message_body;
        return text?.toLowerCase().includes(lower);
      })
      .map((m) => m.id)
      .reverse();
  }, [term, messages, templates]);

  useEffect(() => {
    setHit(0);
  }, [term]);
  useEffect(() => {
    if (hits[hit]) jumpTo(`[data-id="${CSS.escape(String(hits[hit]))}"]`, hits[hit]);
  }, [hits, hit, jumpTo]);

  const openSearch = () => {
    setSearching(true);
    if (hasMore) older(500); // look further back than what is on screen
  };

  const copy = useCallback(
    async (text) => {
      try {
        await navigator.clipboard.writeText(text);
        showSuccess("Copied.");
      } catch {}
    },
    [showSuccess]
  );

  const messageMenu = useCallback(
    (m, x, y) => {
      const tpl = templateNameOf(m.message_body);
      const text = tpl ? templates.find((t) => t.name === tpl)?.components?.find((c) => c.type === "BODY")?.text || tpl : m.message_body;
      setMenu({
        x,
        y,
        items: [
          !readOnly && m.meta_message_id && m.status !== "failed" && {
            icon: Reply,
            label: "Reply",
            onClick: () => {
              setQuote(m);
              composer.current?.focus();
            },
          },
          text && { icon: Copy, label: "Copy text", onClick: () => copy(text) },
          !readOnly && m.direction === "outbound" && m.status !== "sending" && { icon: Trash2, label: "Delete", danger: true, onClick: () => onDeleteMessage(m) },
        ],
      });
    },
    [templates, copy, onDeleteMessage, readOnly]
  );

  const headMenu = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    setMenu({
      x: r.right - 220,
      y: r.bottom + 4,
      items: [
        { icon: Info, label: "Contact details", onClick: () => setShowInfo(true) },
        { icon: Search, label: "Search this chat", onClick: openSearch },
        { icon: contact.pinned ? PinOff : Pin, label: contact.pinned ? "Unpin chat" : "Pin to top", onClick: () => onPin(contact) },
        { icon: Mail, label: "Mark as unread", onClick: () => onUnread(contact) },
        { icon: Copy, label: "Copy number", onClick: () => copy(`+${contact.phone_number}`) },
        !readOnly && { icon: Trash2, label: "Delete contact", danger: true, onClick: () => onDeleteContact(contact) },
      ],
    });
  };

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector(".modal-overlay")) return;
      if (viewing) setViewing(null);
      else if (searching) setSearching(false);
      else if (quote) setQuote(null);
      else if (showInfo) setShowInfo(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewing, searching, quote, showInfo]);

  // Which number a reply leaves from: the one this chat last used, unless another is picked
  const webSenders = thread.webSenders || [];
  const [picked, setPicked] = useState(null);
  const fallback = webSenders.some((s) => s.id === thread.replySenderId) ? thread.replySenderId : "official";
  const senderId = webSenders.some((s) => s.id === picked) || picked === "official" ? picked : fallback;
  const linked = webSenders.find((s) => s.id === senderId) || null;
  const windowOpen = replyWindow?.open && new Date(replyWindow.expires_at) > new Date();
  const isOpen = linked ? linked.connected : windowOpen;
  const send = (payload) => {
    onSend(contact, { ...payload, quote, channelId: webSenders.length ? senderId : null });
    setQuote(null);
  };

  return (
    <>
      <section
        className="ch-window"
        aria-label={`Chat with ${name}`}
        onDragOver={(e) => {
          if (!isOpen || readOnly || !e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setDropping(true);
        }}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget) && setDropping(false)}
        onDrop={(e) => {
          if (!dropping) return;
          e.preventDefault();
          setDropping(false);
          if (e.dataTransfer.files[0]) composer.current?.attach(e.dataTransfer.files[0]);
        }}
      >
        <header className="ch-head">
          <button type="button" className="ch-icon ch-back" aria-label="Back to chats" onClick={onBack}><ArrowLeft size={22} /></button>
          <button type="button" className="ch-icon ch-toggle" title={listHidden ? "Show the chat list" : "Hide the chat list"} aria-label={listHidden ? "Show the chat list" : "Hide the chat list"} aria-expanded={!listHidden} onClick={onToggleList}>
            {listHidden ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
          </button>
          <button type="button" className="ch-who" onClick={() => setShowInfo(!showInfo)} title="Contact details">
            <Avatar contact={contact} size={42} />
            <span>
              <strong>{name}</strong>
              <small>
                {contact.name && contact.name !== "Unknown" && <i>+{contact.phone_number}</i>}
                {linked && <b className={linked.connected ? "yes" : "no"}>{linked.connected ? "On WhatsApp Web" : "WhatsApp Web is not connected"}</b>}
                {!linked && replyWindow && <b className={isOpen ? "yes" : "no"}>{isOpen ? `${timeLeft(replyWindow.expires_at)} left to reply` : "Template only"}</b>}
              </small>
            </span>
          </button>
          <a className="ch-icon ch-call" href={`tel:+${contact.phone_number}`} title="Call" aria-label={`Call ${name}`}><Phone size={20} /></a>
          <button type="button" className="ch-icon ch-find" title="Search this chat" aria-label="Search this chat" onClick={openSearch}><Search size={20} /></button>
          <button type="button" className="ch-icon" title="More" aria-label="More options" onClick={headMenu}><MoreVertical size={20} /></button>
        </header>

        {searching && (
          <div className="ch-findbar">
            <label className="ch-search">
              <Search size={17} />
              <input
                autoFocus
                value={find}
                onChange={(e) => setFind(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && hits.length && setHit((hit + (e.shiftKey ? hits.length - 1 : 1)) % hits.length)}
                placeholder="Search this chat"
              />
            </label>
            <span>{term.length < 2 ? "" : hits.length ? `${hit + 1} of ${hits.length}` : "Not found"}</span>
            <button type="button" className="ch-icon" aria-label="Older match" disabled={hits.length < 2} onClick={() => setHit((hit + 1) % hits.length)}><ChevronUp size={20} /></button>
            <button type="button" className="ch-icon" aria-label="Newer match" disabled={hits.length < 2} onClick={() => setHit((hit + hits.length - 1) % hits.length)}><ChevronDown size={20} /></button>
            <button type="button" className="ch-icon" aria-label="Close search" onClick={() => { setSearching(false); setFind(""); }}><X size={20} /></button>
          </div>
        )}

        {master && !contact.client_owner_name && (
          <label className="ch-assign">
            This person does not belong to a client yet.
            <select value="" onChange={(e) => onAssign(contact, e.target.value)}>
              <option value="" disabled>Give to a client</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.username}</option>)}
            </select>
          </label>
        )}

        <div className="ch-thread" ref={box} onScroll={onScroll} role="log" aria-label="Messages" tabIndex={-1}>
          <div ref={inner} className="ch-thread-in">
            {hasMore && <div className="ch-more"><div className="loading-spinner" /></div>}
            {loading && !messages.length && <div className="ch-center"><div className="loading-spinner" /></div>}
            {error && (
              <div className="ch-center">
                <p>{error}</p>
                <button type="button" className="btn-secondary" onClick={() => onReload(contact.id)}>Try again</button>
              </div>
            )}
            {!loading && !error && !messages.length && <div className="ch-center"><p>No messages with {name} yet.</p></div>}
            {messages.map((m, i) => {
              const prev = messages[i - 1];
              const newDay = !prev || dayKey(prev.timestamp) !== dayKey(m.timestamp);
              return (
                <Fragment key={m.client_ref || m.id}>
                  {newDay && <div className="ch-day"><span>{dayLabel(m.timestamp)}</span></div>}
                  <Bubble
                    message={m}
                    quoted={m.reply_to_meta_id ? byMeta.get(m.reply_to_meta_id) : undefined}
                    first={newDay || prev.direction !== m.direction}
                    templates={templates}
                    find={term.length >= 2 && hits.includes(m.id) ? term : ""}
                    flash={flash === m.id || (!!flash && flash === m.meta_message_id)}
                    contactName={name}
                    contactRealName={contact.name}
                    contactCity={contact.city}
                    onMenu={messageMenu}
                    onView={setViewing}
                    onJump={jumpToQuoted}
                    onRetry={onRetry}
                    onCampaign={onCampaign}
                  />
                </Fragment>
              );
            })}
          </div>
        </div>

        {away && (
          <div className="ch-latest">
            <button type="button" onClick={() => toBottom(true)} aria-label={unseen ? `${unseen} new messages, go to the latest` : "Go to the latest message"}>
              {unseen > 0 && <b>{unseen}</b>}
              <ArrowDown size={20} />
            </button>
          </div>
        )}

        <Composer
          ref={composer}
          contact={contact}
          templates={templates}
          isOpen={isOpen}
          ready={!!replyWindow}
          readOnly={readOnly}
          quote={quote}
          webSenders={webSenders}
          senderId={senderId}
          onSender={setPicked}
          linked={linked}
          onClearQuote={() => setQuote(null)}
          onSend={send}
          onTemplateSent={onTemplateSent}
          quoteText={quote ? previewText(quote.message_body) : ""}
          quoteName={quote?.direction === "outbound" ? "You" : name}
        />
        {dropping && <div className="ch-drop">Drop the file to attach it</div>}
      </section>

      {showInfo && (
        <ContactPanel
          contact={contact}
          readOnly={readOnly}
          master={master}
          clients={clients}
          onClose={() => setShowInfo(false)}
          onAssign={onAssign}
          onSaved={onContactSaved}
          onDelete={onDeleteContact}
          onView={setViewing}
          onCampaign={onCampaign}
        />
      )}

      {menu && <PopMenu {...menu} onClose={() => setMenu(null)} />}
      {viewing && (
        <div className="ch-viewer" role="dialog" aria-modal="true" aria-label="Photo or video" onClick={() => setViewing(null)}>
          <div onClick={(e) => e.stopPropagation()}>
            <a href={viewing.url} target="_blank" rel="noopener noreferrer" download>Open original</a>
            <button type="button" aria-label="Close" onClick={() => setViewing(null)}><X size={24} /></button>
          </div>
          {viewing.kind === "video" ? (
            <video src={viewing.url} controls autoPlay onClick={(e) => e.stopPropagation()} />
          ) : (
            <img src={viewing.url} alt="" onClick={(e) => e.stopPropagation()} />
          )}
        </div>
      )}
    </>
  );
}
