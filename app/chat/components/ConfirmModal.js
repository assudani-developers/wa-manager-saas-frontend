"use client";

import { useState } from "react";

export default function ConfirmModal({ title, text, action, run, onClose }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const confirm = async () => {
    setBusy(true);
    setError("");
    try {
      await run();
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || "That did not work. Please try again.");
      setBusy(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={() => !busy && onClose()}>
      <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" onClick={(e) => e.stopPropagation()}>
        <h2 className="modal-title" id="confirm-title" style={{ marginBottom: "10px" }}>{title}</h2>
        <p style={{ margin: 0, color: "var(--ink-2)" }}>{text}</p>
        {error && <p role="alert" style={{ color: "var(--red)", margin: "12px 0 0" }}>{error}</p>}
        <div className="modal-actions" style={{ marginTop: "24px" }}>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="btn-primary" style={{ background: "var(--red)" }} onClick={confirm} disabled={busy} autoFocus>
            {busy ? "Deleting..." : action}
          </button>
        </div>
      </div>
    </div>
  );
}
