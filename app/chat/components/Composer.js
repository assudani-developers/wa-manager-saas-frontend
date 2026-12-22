"use client";

import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { Clock, FileText, LayoutTemplate, Paperclip, Plus, SendHorizontal, Smile, Trash2, X, Zap } from "lucide-react";
import { addQuickReply, deleteQuickReply, getQuickReplies } from "../../lib/api";
import { useToast } from "../../components/ToastProvider";
import TemplateModal from "./TemplateModal";
import { drafts } from "../lib";

const EMOJI = [..."😀😃😄😁😅😂🤣😊😇🙂😉😍🥰😘😋😎🤩🥳😏😔😢😭😡😱🤔🤗🤝🙏👍👎👌✌🤞👏🙌💪👋☝👇👉👈💯🔥✨🎉🎊🎁🎂🌹🌸💐❤🧡💛💚💙💜💔💕✅❌⚠❓❗⏰📅📍📞📱💻📦🚚🛒🛍💰💳🏷🧾🏠🏬🚗☕🍽🪔👗👔💍👶🎓🩺🦷⭐🙋🤷"].filter((c) => c !== "\ufe0f");
const MAX_FILE = 16 * 1024 * 1024;

const Composer = forwardRef(function Composer(
  { contact, templates, isOpen, ready, readOnly, quote, quoteText, quoteName, onClearQuote, onSend, onTemplateSent, webSenders = [], senderId, onSender, linked },
  ref
) {
  const { showError, showSuccess } = useToast();
  const key = String(contact.id);
  const [text, setText] = useState(() => drafts.get(key) || "");
  const [file, setFile] = useState(null); // { file, url }
  const [panel, setPanel] = useState(null); // emoji, quick
  const [quickReplies, setQuickReplies] = useState(null);
  const [adding, setAdding] = useState(null);
  const [picking, setPicking] = useState(false);
  const input = useRef(null);
  const picker = useRef(null);
  const closed = ready && !isOpen;

  const attach = (picked) => {
    if (!picked || closed) return;
    if (picked.size > MAX_FILE) return showError("WhatsApp files can be at most 16 MB. Choose a smaller one.");
    setFile({ file: picked, url: URL.createObjectURL(picked) });
    setPanel(null);
    setTimeout(() => input.current?.focus(), 0);
  };
  useImperativeHandle(ref, () => ({ focus: () => setTimeout(() => input.current?.focus(), 0), attach }));

  useEffect(() => {
    if (text.trim()) drafts.set(key, text);
    else drafts.delete(key);
  }, [text, key]);

  // A phone keyboard should not jump open every time a chat is opened
  useEffect(() => {
    if (window.innerWidth > 768) input.current?.focus();
  }, []);

  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight + 3, 150)}px`;
    el.style.overflowY = el.scrollHeight > 150 ? "auto" : "hidden";
  }, [text, closed]);

  const slash = text.startsWith("/") && !text.includes("\n") ? text.slice(1).toLowerCase() : null;
  const showQuick = !closed && (panel === "quick" || slash !== null);
  useEffect(() => {
    if (showQuick && quickReplies === null) getQuickReplies().then((res) => setQuickReplies(res.data)).catch(() => setQuickReplies([]));
  }, [showQuick, quickReplies]);
  const matches = (quickReplies || []).filter((r) => !slash || `${r.title} ${r.body}`.toLowerCase().includes(slash));

  const dropFile = () => {
    if (file) URL.revokeObjectURL(file.url);
    setFile(null);
  };

  const submit = () => {
    const body = text.trim();
    if (closed || (!body && !file)) return;
    if (body.length > (file ? 1024 : 4096)) return showError(`This is too long for WhatsApp. Keep it under ${file ? 1024 : 4096} characters.`);
    onSend({ text: body, file: file?.file || null });
    setText("");
    dropFile();
    setPanel(null);
    input.current?.focus();
  };

  const applyQuick = (reply) => {
    setText(reply.body);
    setPanel(null);
    input.current?.focus();
  };

  const insert = (emoji) => {
    const el = input.current;
    const at = el?.selectionStart ?? text.length;
    const next = text.slice(0, at) + emoji + text.slice(el?.selectionEnd ?? at);
    setText(next);
    requestAnimationFrame(() => el?.setSelectionRange(at + emoji.length, at + emoji.length));
  };

  const saveQuick = async (e) => {
    e.preventDefault();
    try {
      const { data } = await addQuickReply(adding);
      setQuickReplies((prev) => [...(prev || []), data].sort((a, b) => a.title.localeCompare(b.title)));
      setAdding(null);
      showSuccess("Quick reply saved.");
    } catch (err) {
      showError(err.response?.data?.error || "Could not save the quick reply.");
    }
  };

  const removeQuick = async (reply) => {
    try {
      await deleteQuickReply(reply.id);
      setQuickReplies((prev) => prev.filter((r) => r.id !== reply.id));
    } catch (err) {
      showError(err.response?.data?.error || "Could not delete the quick reply.");
    }
  };

  if (readOnly) return <div className="ch-compose ch-closed"><p>Your login can read chats but not reply.</p></div>;

  const kind = file?.file.type.split("/")[0];

  return (
    <div className="ch-compose">
      {webSenders.length > 0 && (
        <label className="ch-from">
          Send from
          <select value={senderId} onChange={(e) => onSender(e.target.value)}>
            <option value="official">Official Meta number</option>
            {webSenders.map((s) => <option key={s.id} value={s.id}>{s.display_phone_number} (WhatsApp Web)</option>)}
          </select>
        </label>
      )}
      {closed && linked ? (
        <div className="ch-closed">
          <Clock size={20} />
          <p>{linked.display_phone_number} is not connected. Connect it in Settings, or choose another number above.</p>
        </div>
      ) : closed ? (
        <div className="ch-closed">
          <Clock size={20} />
          <p>WhatsApp allows free typing only within 24 hours of the customer&apos;s last message. Send a template now; when they reply, you can type again.</p>
          <button type="button" className="btn-primary" onClick={() => setPicking(true)}><LayoutTemplate size={18} /> Send a template</button>
        </div>
      ) : (
        <>
          {showQuick && (
            <div className="ch-tray" aria-label="Quick replies">
              <div className="ch-tray-head">
                <strong>Quick replies</strong>
                <button type="button" onClick={() => setAdding(adding ? null : { title: "", body: slash === null ? text : "" })}><Plus size={16} /> New</button>
                {panel === "quick" && <button type="button" aria-label="Close quick replies" onClick={() => setPanel(null)}><X size={16} /></button>}
              </div>
              {adding && (
                <form onSubmit={saveQuick} className="ch-quick-form">
                  <input className="form-input" placeholder="Short name, like Address" maxLength={60} value={adding.title} onChange={(e) => setAdding({ ...adding, title: e.target.value })} required autoFocus />
                  <textarea className="form-input" placeholder="The message" rows={2} value={adding.body} onChange={(e) => setAdding({ ...adding, body: e.target.value })} required />
                  <button type="submit" className="btn-primary">Save</button>
                </form>
              )}
              {quickReplies === null ? (
                <p>Loading...</p>
              ) : matches.length === 0 ? (
                !adding && <p>{quickReplies.length ? "No quick reply matches." : "Save answers you type often, like your address or timings. Then type / to use them."}</p>
              ) : (
                matches.map((r) => (
                  <div key={r.id} className="ch-quick">
                    <button type="button" onClick={() => applyQuick(r)}><strong>{r.title}</strong><span>{r.body}</span></button>
                    <button type="button" aria-label={`Delete ${r.title}`} onClick={() => removeQuick(r)}><Trash2 size={16} /></button>
                  </div>
                ))
              )}
            </div>
          )}
          {panel === "emoji" && (
            <div className="ch-tray ch-emoji" aria-label="Emoji">
              {EMOJI.map((e) => <button type="button" key={e} onClick={() => insert(e)}>{e}</button>)}
            </div>
          )}
          {quote && (
            <div className="ch-replying">
              <span><strong>{quoteName}</strong>{quoteText}</span>
              <button type="button" className="ch-icon" aria-label="Cancel reply" onClick={onClearQuote}><X size={18} /></button>
            </div>
          )}
          {file && (
            <div className="ch-attached">
              {kind === "image" ? <img src={file.url} alt="" /> : kind === "video" ? <video src={file.url} muted /> : <FileText size={30} />}
              <span><strong>{file.file.name}</strong>{(file.file.size / 1048576).toFixed(1)} MB</span>
              <button type="button" className="ch-icon" aria-label="Remove file" onClick={dropFile}><X size={18} /></button>
            </div>
          )}
          <div className="ch-bar">
            <button type="button" className="ch-icon" title="Emoji" aria-label="Emoji" aria-pressed={panel === "emoji"} onClick={() => setPanel(panel === "emoji" ? null : "emoji")}><Smile size={22} /></button>
            <button type="button" className="ch-icon" title="Attach a photo, video or file" aria-label="Attach a file" onClick={() => picker.current.click()}><Paperclip size={21} /></button>
            <button type="button" className="ch-icon" title="Quick replies" aria-label="Quick replies" aria-pressed={showQuick} onClick={() => setPanel(panel === "quick" ? null : "quick")}><Zap size={21} /></button>
            {!linked && <button type="button" className="ch-icon ch-tplbtn" title="Send a template" aria-label="Send a template" onClick={() => setPicking(true)}><LayoutTemplate size={21} /></button>}
            <input ref={picker} type="file" hidden onChange={(e) => { attach(e.target.files?.[0]); e.target.value = ""; }} />
            <textarea
              ref={input}
              rows={1}
              value={text}
              placeholder={file ? "Add a caption" : "Type a message"}
              aria-label="Message"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                // On a phone, Enter starts a new line and the button sends
                if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || window.matchMedia("(pointer: coarse)").matches) return;
                e.preventDefault();
                if (slash && matches.length) applyQuick(matches[0]);
                else submit();
              }}
              onPaste={(e) => {
                const image = [...(e.clipboardData?.files || [])][0];
                if (image) {
                  e.preventDefault();
                  attach(image);
                }
              }}
            />
            <button type="button" className="ch-send" aria-label="Send" title="Send" disabled={!text.trim() && !file} onMouseDown={(e) => e.preventDefault()} onClick={submit}><SendHorizontal size={21} /></button>
          </div>
        </>
      )}
      {picking && (
        <TemplateModal
          contact={contact}
          templates={templates}
          onClose={() => setPicking(false)}
          onSent={(saved) => {
            setPicking(false);
            onTemplateSent(saved);
          }}
        />
      )}
    </div>
  );
});

export default Composer;
