"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { FileText, Play, Trash2, X } from "lucide-react";
import { getChatInfo, updateContact } from "../../lib/api";
import { Avatar, Ticks } from "./ChatList";
import { displayName, mediaOf } from "../lib";

export default function ContactPanel({ contact, readOnly, master, clients, onClose, onAssign, onSaved, onDelete, onView, onCampaign }) {
  const [info, setInfo] = useState(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: "", city: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getChatInfo(contact.id)
      .then((res) => setInfo(res.data))
      .catch(() => setInfo({ campaigns: [], media: [], lists: [], failed: true }));
  }, [contact.id]);

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data } = await updateContact(contact.id, { ...form, phone_number: contact.phone_number });
      onSaved(data.contact);
      setEditing(false);
    } catch (err) {
      setError(err.response?.data?.error || "Could not save the details.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="ch-info" aria-label="Contact details">
      <header className="ch-head">
        <button type="button" className="ch-icon" aria-label="Close details" onClick={onClose}><X size={20} /></button>
        <strong>Contact details</strong>
      </header>
      <div className="ch-info-body">
        <div className="ch-card">
          <Avatar contact={contact} size={84} />
          {editing ? (
            <form onSubmit={save}>
              <input className="form-input" aria-label="Name" placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus required />
              <input className="form-input" aria-label="City" placeholder="City" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
              {error && <p role="alert" style={{ color: "var(--red)", margin: 0 }}>{error}</p>}
              <div>
                <button type="button" className="btn-secondary" onClick={() => setEditing(false)}>Cancel</button>
                <button type="submit" className="btn-primary" disabled={busy}>{busy ? "Saving..." : "Save"}</button>
              </div>
            </form>
          ) : (
            <>
              <h2>{displayName(contact)}</h2>
              <p>+{contact.phone_number}{contact.city ? `, ${contact.city}` : ""}</p>
              {!readOnly && (
                <button type="button" className="btn-secondary" onClick={() => { setForm({ name: contact.name === "Unknown" ? "" : contact.name || "", city: contact.city || "" }); setEditing(true); }}>
                  Edit name
                </button>
              )}
            </>
          )}
          {contact.is_opted_out && <p className="ch-stop">Replied STOP. Offers cannot be sent to this person.</p>}
        </div>

        {master && (
          <section>
            <h3>Client</h3>
            <select className="form-input" aria-label="Client this contact belongs to" value={contact.client_owner_name ? contact.user_id : ""} onChange={(e) => onAssign(contact, e.target.value)}>
              <option value="">No client yet</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.username}</option>)}
            </select>
          </section>
        )}

        {!info ? (
          <div className="ch-center"><div className="loading-spinner" /></div>
        ) : info.failed ? (
          <section><p>Details did not load. Close this panel and open it again.</p></section>
        ) : (
          <>
            <section>
              <h3>Campaigns they received</h3>
              {info.campaigns.length === 0 && <p>None yet.</p>}
              {info.campaigns.map((c) => (
                <button type="button" key={c.id} className="ch-info-row" onClick={() => onCampaign(c.id)} title="Show this campaign's replies">
                  <span>{c.name}<small>{format(new Date(c.sent_at), "d MMM yyyy")}</small></span>
                  {c.replied ? <b>Replied</b> : <Ticks status={c.status} />}
                </button>
              ))}
            </section>
            <section>
              <h3>Photos and files</h3>
              {info.media.length === 0 && <p>None yet.</p>}
              <div className="ch-grid">
                {info.media.map((m) => {
                  const media = mediaOf(m);
                  if (media.kind === "image") return <button type="button" key={m.id} aria-label="Open photo" onClick={() => onView(media)}><img src={media.url} alt="" loading="lazy" /></button>;
                  if (media.kind === "video") return <button type="button" key={m.id} aria-label="Play video" onClick={() => onView(media)}><Play size={22} /></button>;
                  return <a key={m.id} href={media.url} target="_blank" rel="noopener noreferrer" aria-label="Open file"><FileText size={22} /></a>;
                })}
              </div>
            </section>
            {info.lists.length > 0 && (
              <section>
                <h3>In these lists</h3>
                <p>{info.lists.map((l) => l.name).join(", ")}</p>
              </section>
            )}
          </>
        )}

        {!readOnly && (
          <button type="button" className="ch-delete" onClick={() => onDelete(contact)}><Trash2 size={17} /> Delete contact</button>
        )}
      </div>
    </aside>
  );
}
