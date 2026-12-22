"use client";

import { memo, useState } from "react";
import { ChevronDown, FileText, Megaphone, Play } from "lucide-react";
import { normalizeMediaUrl } from "../../lib/api";
import { Ticks } from "./ChatList";
import useLongPress from "../useLongPress";
import { deliveryReason } from "../../lib/errors";
import { clock, isMediaLabel, mediaOf, previewText, templateNameOf } from "../lib";

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Links, *bold*, _italic_ and ~struck~ text, the way WhatsApp shows them; `find` is highlighted. */
export function RichText({ text, find }) {
  const mark = (part, key) => {
    if (!find) return part;
    return part.split(new RegExp(`(${escape(find)})`, "gi")).map((bit, i) => (i % 2 ? <mark key={`${key}-${i}`}>{bit}</mark> : bit));
  };
  return text.split(/(https?:\/\/[^\s<]+|\*[^*\n]+\*|(?<![\w])_[^_\n]+_(?![\w])|~[^~\n]+~)/g).map((part, i) => {
    if (i % 2 === 0) return <span key={i}>{mark(part, i)}</span>;
    if (/^https?:/.test(part)) return <a key={i} href={part} target="_blank" rel="noopener noreferrer nofollow">{mark(part, i)}</a>;
    const Tag = { "*": "strong", _: "em", "~": "s" }[part[0]];
    return <Tag key={i}>{mark(part.slice(1, -1), i)}</Tag>;
  });
}

function Media({ media, onView }) {
  const [broken, setBroken] = useState(false);
  if (media.kind === "document" || broken) {
    return (
      <a className="ch-file" href={media.url} target="_blank" rel="noopener noreferrer" download={media.name}>
        <FileText size={26} />
        <span>{media.name}<small>{broken ? "Preview not available. Tap to open." : "Tap to open"}</small></span>
      </a>
    );
  }
  if (media.kind === "audio") {
    // Safari cannot play WhatsApp's .ogg files; Cloudinary converts them when asked for .mp3
    const src = media.url.includes("cloudinary.com/") ? media.url.replace(/\.[^/.]+$/, "") + ".mp3" : media.url;
    return <audio src={src} controls preload="metadata" />;
  }
  if (media.kind === "video") {
    return (
      <button type="button" className="ch-photo" onClick={() => onView(media)} aria-label="Play video">
        <video src={`${media.url}#t=0.1`} preload="metadata" muted playsInline onError={() => setBroken(true)} />
        <i><Play size={24} fill="currentColor" /></i>
      </button>
    );
  }
  return (
    <button type="button" className="ch-photo" onClick={() => onView(media)} aria-label="Open photo">
      <img src={media.url} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} />
    </button>
  );
}

/** Campaigns fill the blanks with the customer's saved name and city; single templates keep what was typed. */
const fillBlanks = (text, message, contact) =>
  text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, n) =>
    !message.campaign_id ? message.template_params?.[Number(n) - 1] || "___" : n === "1" ? contact.name || "Customer" : n === "2" ? contact.city || "Valued Client" : "Update"
  );

function Template({ name, contact, message, templates, find, onView }) {
  const template = templates.find((t) => t.name === name);
  const part = (type) => template?.components?.find((c) => c.type === type);
  const header = part("HEADER");
  const sample = header?.example?.header_handle?.[0];
  const url = message.media_url || (typeof sample === "string" && /^https?:/.test(sample) ? sample : null);
  const kind = { IMAGE: "image", VIDEO: "video", DOCUMENT: "document" }[header?.format] || (message.media_url ? mediaOf({ media_url: message.media_url })?.kind : null);

  return (
    <>
      {kind && url && <Media media={{ kind, url: normalizeMediaUrl(url), name: "Document" }} onView={onView} />}
      <div className="ch-text">
        {header?.format === "TEXT" && <strong className="ch-tpl-head">{header.text}</strong>}
        {part("BODY") ? <RichText text={fillBlanks(part("BODY").text, message, contact)} find={find} /> : <>Template sent: <strong>{name.replace(/_/g, " ")}</strong></>}
        {part("FOOTER") && <small className="ch-tpl-foot">{part("FOOTER").text}</small>}
      </div>
      {part("BUTTONS")?.buttons?.length > 0 && (
        <div className="ch-tpl-buttons">{part("BUTTONS").buttons.map((b) => <span key={b.text}>{b.text}</span>)}</div>
      )}
    </>
  );
}

function Bubble({ message: m, quoted, first, templates, find, flash, contactName, contactRealName, contactCity, onMenu, onView, onJump, onRetry, onCampaign }) {
  const mine = m.direction === "outbound";
  const template = templateNameOf(m.message_body);
  const media = template ? null : mediaOf(m);
  const bare = !!media && (isMediaLabel(m.message_body) || m.message_body?.trim() === m.media_url || (!m.media_url && !m.local_url));
  const press = useLongPress((x, y) => onMenu(m, x, y));

  return (
    <div className={`ch-msg ${mine ? "mine" : ""} ${first ? "first" : ""} ${flash ? "flash" : ""}`} data-meta={m.meta_message_id || undefined} data-id={m.id}>
      <div className={`ch-bubble ${media && media.kind !== "audio" && media.kind !== "document" ? "has-media" : ""}`} {...press}>
        <button
          type="button"
          className="ch-bubble-more"
          aria-label="Message options"
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            onMenu(m, box.left - 120, box.bottom);
          }}
        >
          <ChevronDown size={18} />
        </button>
        {m.campaign_id && m.campaign_name && (
          <button type="button" className="ch-from" onClick={() => onCampaign(m.campaign_id)} title="Show this campaign's replies">
            <Megaphone size={13} /> {m.campaign_name}
          </button>
        )}
        {m.reply_to_meta_id && (
          <button type="button" className="ch-quote" onClick={() => onJump(m.reply_to_meta_id)}>
            <strong>{quoted ? (quoted.direction === "outbound" ? "You" : contactName) : "Reply to"}</strong>
            <span>{quoted ? previewText(quoted.message_body) : "An earlier message"}</span>
          </button>
        )}
        {media && <Media media={media} onView={onView} />}
        {template ? (
          <Template name={template} contact={{ name: contactRealName, city: contactCity }} message={m} templates={templates} find={find} onView={onView} />
        ) : (
          !bare && <div className="ch-text">{isMediaLabel(m.message_body) || m.message_body === "[unsupported]" || m.message_body === "[button]" ? <em>{previewText(m.message_body)}</em> : <RichText text={m.message_body || ""} find={find} />}</div>
        )}
        <span className="ch-meta">
          {clock(m.timestamp)}
          {mine && <Ticks status={m.status} />}
        </span>
      </div>
      {mine && m.status === "failed" && (
        <p className="ch-fail" role="alert" title={m.error_message || undefined}>
          <strong>Not delivered.</strong> {deliveryReason(m.error_message)}
          {m.retry && <button type="button" onClick={() => onRetry(m)}>Try again</button>}
        </p>
      )}
    </div>
  );
}

export default memo(Bubble);
