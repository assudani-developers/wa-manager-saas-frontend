import { format, isToday, isYesterday, differenceInCalendarDays } from "date-fns";
import { normalizeMediaUrl } from "../lib/api";

export const DAY_MS = 24 * 60 * 60 * 1000;

const LABELS = {
  "[Image]": "Photo",
  "[Video]": "Video",
  "[Audio]": "Voice message",
  "[Document]": "Document",
  "[Sticker]": "Sticker",
  "[Location]": "Location",
  "[Media]": "File",
  "[button]": "Button reply",
  "[unsupported]": "This message type cannot be shown here",
};
export const isMediaLabel = (body) => !!LABELS[body] && body !== "[button]" && body !== "[unsupported]";
export const templateNameOf = (body) => body?.match(/^\[Template: (.+)\]$/)?.[1] || null;

/** One line of plain words for the list, quotes and alerts. */
export const previewText = (body) => {
  if (!body) return "";
  const template = templateNameOf(body);
  if (template) return `Template: ${template.replace(/_/g, " ")}`;
  return LABELS[body] || body.replace(/\s+/g, " ");
};

export const displayName = (c) => (c?.name && c.name !== "Unknown" ? c.name : `+${c?.phone_number || ""}`);

export const initials = (c) => {
  const words = (c?.name && c.name !== "Unknown" ? c.name : "").replace(/[^\p{L}\p{M}\s]/gu, "").trim().split(/\s+/).filter(Boolean);
  return words.length ? words.slice(0, 2).map((w) => [...w][0]).join("").toUpperCase() : "#";
};

/** The same person always gets the same colour, which makes a long list easy to scan. */
const TONES = ["#0a46c8", "#8a5a00", "#0b7552", "#6a3d9a", "#b0372f", "#0b6f8f", "#a03672"];
export const toneOf = (id) => {
  let sum = 0;
  for (const ch of String(id || "")) sum = (sum * 31 + ch.charCodeAt(0)) >>> 0;
  return TONES[sum % TONES.length];
};

const valid = (value) => {
  const d = value ? new Date(value) : null;
  return d && !Number.isNaN(d.getTime()) && d.getTime() > 0 ? d : null;
};
export const clock = (value) => (valid(value) ? format(valid(value), "h:mm a") : "");
export const listTime = (value) => {
  const d = valid(value);
  if (!d) return "";
  if (isToday(d)) return format(d, "h:mm a");
  if (isYesterday(d)) return "Yesterday";
  return differenceInCalendarDays(new Date(), d) < 7 ? format(d, "EEEE") : format(d, "dd/MM/yy");
};
export const dayLabel = (value) => {
  const d = valid(value);
  if (!d) return "Older messages";
  if (isToday(d)) return "Today";
  if (isYesterday(d)) return "Yesterday";
  return format(d, differenceInCalendarDays(new Date(), d) < 7 ? "EEEE" : "d MMMM yyyy");
};
export const dayKey = (value) => (valid(value) ? format(valid(value), "yyyy-MM-dd") : "none");

export const timeLeft = (expiresAt) => {
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (!(ms > 0)) return "";
  const hours = Math.floor(ms / 3600000);
  return hours >= 1 ? `${hours} h ${Math.floor((ms % 3600000) / 60000)} min` : `${Math.max(1, Math.floor(ms / 60000))} min`;
};

/** "22 h left" while this person can be written to freely, otherwise "". */
export const windowLeft = (from) => {
  const ms = from ? new Date(from).getTime() + DAY_MS - Date.now() : 0;
  if (!(ms > 0)) return "";
  return ms >= 3600000 ? `${Math.floor(ms / 3600000)} h left` : `${Math.max(1, Math.floor(ms / 60000))} min left`;
};

const isImageLink = (url) =>
  /^https?:\/\/\S+$/.test(url) &&
  (/\.(jpg|jpeg|png|webp|gif|svg|bmp|heic)(\?.*)?$/i.test(url) ||
    /googleusercontent\.com|encrypted-tbn[0-9]\.gstatic\.com\/images|images\.unsplash\.com|cdn\.pixabay\.com|res\.cloudinary\.com|lookaside\.fbsbx\.com|mmg\.whatsapp\.net/i.test(url));

/** What to draw for a message's file: { kind, url } or null. */
export const mediaOf = (m) => {
  if (m.local_url) return { kind: m.local_kind, url: m.local_url, name: m.local_name };
  const raw = m.media_url || (m.message_body && isImageLink(m.message_body.trim()) ? m.message_body.trim() : null);
  if (!raw) return null;
  const url = normalizeMediaUrl(raw);
  const path = url.toLowerCase().split("?")[0];
  const name = decodeURIComponent(path.split("/").pop() || "Document");
  if (/\.(mp3|wav|ogg|aac|amr|m4a|opus)$/.test(path) || m.message_body === "[Audio]") return { kind: "audio", url, name };
  if (/\.(mp4|webm|mov|3gp)$/.test(path) || path.includes("video/upload") || m.message_body === "[Video]") return { kind: "video", url, name };
  if (/\.(pdf|docx?|xlsx?|pptx?|csv|txt|zip|rar|json|xml)$/.test(path) || path.includes("raw/upload") || m.message_body === "[Document]") {
    return { kind: "document", url, name };
  }
  return { kind: "image", url, name };
};

export const sameMessage = (a, b) =>
  (a.id != null && b.id != null && String(a.id) === String(b.id)) ||
  (!!a.meta_message_id && a.meta_message_id === b.meta_message_id) ||
  (!!a.client_ref && a.client_ref === b.client_ref);

/** Adds a message, or updates the copy already on screen. */
export const mergeMessage = (list, msg) => {
  const i = list.findIndex((m) => sameMessage(m, msg));
  if (i === -1) return [...list, msg];
  const next = list.slice();
  next[i] = { ...list[i], ...Object.fromEntries(Object.entries(msg).filter(([, v]) => v !== undefined)) };
  return next;
};

const time = (c) => (c.last_message_time ? new Date(c.last_message_time).getTime() : 0);
export const sortChats = (list) => [...list].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || time(b) - time(a));

// Unsent text stays with its chat until the page is reloaded
export const drafts = new Map();
