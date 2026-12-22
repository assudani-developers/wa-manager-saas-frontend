"use client";

import { useState } from "react";

export default function NewChatModal({ onClose, onStart }) {
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onStart({ phone: phone.trim(), name: name.trim() });
    } catch (err) {
      setError(err.response?.data?.error || "Could not open the chat. Check the number and try again.");
      setBusy(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={() => !busy && onClose()}>
      <form className="modal" role="dialog" aria-modal="true" aria-labelledby="new-chat-title" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2 className="modal-title" id="new-chat-title">Message a new number</h2>
        <div className="form-group" style={{ marginBottom: "16px" }}>
          <label className="form-label" htmlFor="new-phone">WhatsApp number</label>
          <input id="new-phone" type="tel" className="form-input" placeholder="98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} required autoFocus />
          <span style={{ fontSize: "13px", color: "var(--ink-3)", marginTop: "4px", display: "block" }}>10 digits, or start with the country code.</span>
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="new-name">Name (optional)</label>
          <input id="new-name" className="form-input" placeholder="Customer name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        {error && <p role="alert" style={{ color: "var(--red)", margin: "12px 0 0" }}>{error}</p>}
        <div className="modal-actions" style={{ marginTop: "24px" }}>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={busy || !phone.trim()}>{busy ? "Opening..." : "Open chat"}</button>
        </div>
      </form>
    </div>
  );
}
