"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Plus } from "lucide-react";
import { format } from "date-fns";
import { API_URL, createApiKey, getApiKeys, getApiSenders, getClientsDropdown, stopApiKey } from "../lib/api";
import { useToast } from "../components/ToastProvider";
import { getUser, isMasterUser } from "../lib/session";

const errorText = (err, fallback) => err.response?.data?.error || fallback;
const KINDS = { company: "Company Meta number", meta: "Meta number", web: "WhatsApp Web number" };

const EXAMPLES = [
  ["Send a text", `curl -X POST ${API_URL}/api/v1/messages \\
  -H "Authorization: Bearer YOUR_KEY" \\
  -H "Idempotency-Key: order-1042" \\
  -H "Content-Type: application/json" \\
  -d '{ "to": "919876543210", "text": "Your order is ready." }'`,
  "Send the same Idempotency-Key again after a network problem and the message still goes out only once. On a Meta number, plain text works for 24 hours after the person writes to you."],
  ["Send a template (Meta numbers)", `curl -X POST ${API_URL}/api/v1/messages \\
  -H "Authorization: Bearer YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{ "to": "919876543210", "template": { "name": "order_ready", "language": "en", "params": ["Asha"] } }'`,
  "For a template with a photo, video or document on top, add media_url with a public link."],
  ["Send a file", `curl -X POST ${API_URL}/api/v1/messages \\
  -H "Authorization: Bearer YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{ "to": "919876543210", "media_url": "https://example.com/bill.pdf", "media_type": "document", "caption": "Your bill" }'`,
  "media_type can be image, video, document or audio."],
  ["Read replies", `curl "${API_URL}/api/v1/messages?direction=inbound&since=2026-12-01T00:00:00Z" \\
  -H "Authorization: Bearer YOUR_KEY"`,
  "Use the created_at of the last message as the next since. To check one message, open /api/v1/messages/ID. Also available: /api/v1/templates and /api/v1/me."],
];

export default function ApiAccessPage() {
  const router = useRouter();
  const { showSuccess, showError } = useToast();
  const [keys, setKeys] = useState(null);
  const [workspaces, setWorkspaces] = useState([]);
  const [form, setForm] = useState(null); // { name, user_id, sender }
  const [senders, setSenders] = useState(null);
  const [created, setCreated] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    getApiKeys()
      .then((res) => setKeys(res.data.keys))
      .catch((err) => showError(errorText(err, "Could not load API keys.")));
  }, [showError]);

  useEffect(() => {
    if (!isMasterUser()) return router.replace("/dashboard");
    load();
    getClientsDropdown()
      .then((res) => {
        const me = getUser();
        const clients = (res.data?.clients || []).filter((c) => !isMasterUser(c));
        setWorkspaces([{ id: me.id, username: "My own workspace" }, ...clients]);
      })
      .catch(() => {});
  }, [load, router]);

  const workspaceId = form?.user_id;
  useEffect(() => {
    if (!workspaceId) return;
    let current = true;
    setSenders(null);
    getApiSenders(workspaceId)
      .then((res) => current && setSenders(res.data.senders))
      .catch((err) => showError(errorText(err, "Could not load numbers.")));
    return () => { current = false; };
  }, [workspaceId, showError]);

  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      showSuccess("Copied.");
    } catch {
      showError("Could not copy. Select the text and copy it yourself.");
    }
  };

  const create = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { data } = await createApiKey(form);
      setForm(null);
      setCreated(data);
      load();
    } catch (err) {
      showError(errorText(err, "Could not create the key."));
    } finally {
      setBusy(false);
    }
  };

  const stop = async (key) => {
    if (!window.confirm(`Stop the key "${key.name}"? Software using it can no longer send. This cannot be undone.`)) return;
    try {
      await stopApiKey(key.id);
      showSuccess("Key stopped.");
      load();
    } catch (err) {
      showError(errorText(err, "Could not stop the key."));
    }
  };

  if (!keys) return <div className="page-container"><div className="loading-container"><div className="loading-spinner" /></div></div>;

  return (
    <div className="page-container">
      <div className="page-header" style={{ flexWrap: "wrap", gap: "14px" }}>
        <div>
          <h1 className="page-title">API</h1>
          <p style={{ fontSize: "14.5px", color: "var(--ink-3)", margin: "4px 0 0" }}>Let other software send and read WhatsApp messages. Everything is saved in this panel. Only you can see this page.</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setForm({ name: "", user_id: "", sender: "" })}><Plus size={18} /> New key</button>
      </div>

      <div className="page-content" style={{ maxWidth: "1000px" }}>
        <section className="panel">
          <h2 className="panel-title">Keys</h2>
          <p className="panel-note">Each key works for one workspace and one number.</p>
          {keys.length === 0 && <p style={{ padding: "18px 0 0", color: "var(--ink-3)" }}>No keys yet. Create one for each software that needs access.</p>}
          {keys.map((k) => (
            <div className="link-row" key={k.id}>
              <div className="link-main">
                <strong>{k.name}</strong>
                <span>{isMasterUser({ username: k.client_username }) ? "My own workspace" : k.client_username}, {KINDS[k.sender_kind]}{k.display_phone_number ? ` ${k.display_phone_number}` : ""}</span>
                <span><code>{k.key_hint}</code> {k.messages_sent} sent. {k.last_used_at ? `Last used ${format(new Date(k.last_used_at), "d MMM, h:mm a")}.` : "Never used."}</span>
                {!k.revoked_at && k.sender_kind !== "company" && !k.channel_id && <span className="problem">Its number was removed, so this key cannot send. Create a new key.</span>}
              </div>
              <span className={`link-state ${k.revoked_at ? "stopped" : "connected"}`}>{k.revoked_at ? "Stopped" : "Working"}</span>
              {!k.revoked_at && <button type="button" className="btn-secondary" onClick={() => stop(k)}>Stop key</button>}
            </div>
          ))}
        </section>

        <section className="panel" style={{ marginTop: "20px" }}>
          <h2 className="panel-title">How to use it</h2>
          <p className="panel-note">Give this and the key to the person who builds the other software.</p>
          {EXAMPLES.map(([title, code, note]) => (
            <div key={title} style={{ marginTop: "22px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong>{title}</strong>
                <button type="button" className="btn-secondary" style={{ padding: "5px 12px", minHeight: "34px", fontSize: "13px" }} onClick={() => copy(code)}><Copy size={14} /> Copy</button>
              </div>
              <pre className="code-block">{code}</pre>
              <p className="panel-note" style={{ marginTop: "8px" }}>{note}</p>
            </div>
          ))}
        </section>
      </div>

      {form && (
        <div className="modal-overlay" onClick={() => setForm(null)}>
          <form className="modal" role="dialog" aria-modal="true" aria-label="New API key" onClick={(e) => e.stopPropagation()} onSubmit={create}>
            <h2 className="modal-title">New API key</h2>
            <div className="form-group">
              <label className="form-label" htmlFor="key-name">Which software will use it?</label>
              <input id="key-name" className="form-input" value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Billing software" required autoFocus />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="key-owner">Workspace</label>
              <select id="key-owner" className="form-select" value={form.user_id} onChange={(e) => setForm({ ...form, user_id: e.target.value, sender: "" })} required>
                <option value="" disabled>Choose a workspace</option>
                {workspaces.map((w) => <option key={w.id} value={w.id}>{w.username}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="key-sender">Sends from</label>
              <select id="key-sender" className="form-select" value={form.sender} disabled={!senders} onChange={(e) => setForm({ ...form, sender: e.target.value })} required>
                <option value="" disabled>{form.user_id ? "Choose a number" : "Choose a workspace first"}</option>
                {(senders || []).map((s) => <option key={s.id} value={s.id}>{KINDS[s.kind]}{s.phone ? ` ${s.phone}` : ""}{s.kind === "company" ? "" : ` (${s.name})`}</option>)}
              </select>
            </div>
            <div className="modal-actions" style={{ marginTop: "20px" }}>
              <button type="button" className="btn-secondary" onClick={() => setForm(null)}>Cancel</button>
              <button type="submit" className="btn-primary" disabled={busy}>{busy ? "Creating..." : "Create key"}</button>
            </div>
          </form>
        </div>
      )}

      {created && (
        <div className="modal-overlay">
          <div className="modal" role="dialog" aria-modal="true" aria-label="Your new key">
            <h2 className="modal-title" style={{ marginBottom: "10px" }}>Copy this key now</h2>
            <p style={{ fontSize: "14.5px", color: "var(--ink-2)" }}>It is shown only once. Anyone who has it can send messages, so keep it private.</p>
            <pre className="code-block" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{created.key}</pre>
            <div className="modal-actions" style={{ marginTop: "20px" }}>
              <button type="button" className="btn-secondary" onClick={() => setCreated(null)}>Done</button>
              <button type="button" className="btn-primary" onClick={() => copy(created.key)}><Copy size={16} /> Copy key</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
