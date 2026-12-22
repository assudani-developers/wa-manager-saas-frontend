"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Download } from "lucide-react";
import { downloadBackup } from "../lib/api";
import { canDownloadData } from "../lib/session";

/**
 * Asks before something is deleted for good.
 * With `backup` ({ type, id, name }) an administrator can first save the data as a ZIP.
 */
export default function DeleteDialog({ title, text, details, action, backup, ready = true, run, onClose }) {
  const [working, setWorking] = useState(""); // "", "zip" or "delete"
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const cancel = useRef(null);
  const busy = !!working;
  const offerZip = !!backup && canDownloadData();

  useEffect(() => cancel.current?.focus(), []);
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const start = async (kind, job) => {
    setWorking(kind);
    setError("");
    try {
      return await job();
    } catch (err) {
      setError(err.response?.data?.error || err.message || "That did not work. Nothing was deleted. Try again.");
      return null;
    } finally {
      setWorking("");
    }
  };

  const download = () => start("zip", async () => setSaved(await downloadBackup(backup)));
  const remove = () => start("delete", async () => {
    await run();
    onClose();
  });

  return (
    <div className="modal-overlay" onClick={() => !busy && onClose()}>
      <div className="modal delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-title" aria-describedby="delete-text" onClick={(e) => e.stopPropagation()}>
        <h2 className="modal-title" id="delete-title">{title}</h2>
        <p id="delete-text">{text}</p>
        {details}
        {offerZip && (
          saved
            ? <p className="delete-note is-saved" role="status"><CheckCircle2 size={18} /> <span>{saved} went to your downloads. Open it once to check it before you delete.</span></p>
            : <p className="delete-note"><AlertTriangle size={18} /> <span>This cannot be undone. Download the ZIP first if you may need this data again.</span></p>
        )}
        {error && <p className="delete-error" role="alert">{error}</p>}
        <div className="delete-actions">
          {offerZip && (
            <button type="button" className="btn-primary" onClick={download} disabled={busy}>
              <Download size={18} /> {working === "zip" ? "Preparing the ZIP..." : saved ? "Download again" : "Download ZIP"}
            </button>
          )}
          <button type="button" className="btn-secondary" ref={cancel} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="btn-delete" onClick={remove} disabled={busy || !ready}>
            {working === "delete" ? "Deleting..." : action}
          </button>
        </div>
      </div>
    </div>
  );
}
