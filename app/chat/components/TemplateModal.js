"use client";

import { useMemo, useRef, useState } from "react";
import { FileText, FolderOpen, Search, Upload } from "lucide-react";
import { newRequestKey, normalizeMediaUrl, sendTemplate, uploadMedia } from "../../lib/api";
import { useToast } from "../../components/ToastProvider";
import MediaPickerModal from "../../components/MediaPickerModal";

const FILE_KINDS = { IMAGE: ["photo", "image/*"], VIDEO: ["video", "video/*"], DOCUMENT: ["document", "application/pdf"] };
const blanks = (text) => [...new Set((text || "").match(/\{\{\d+\}\}/g) || [])].length;

export default function TemplateModal({ contact, templates, onClose, onSent }) {
  const { showSuccess, showError } = useToast();
  const approved = useMemo(() => templates.filter((t) => t.status === "APPROVED"), [templates]);
  const [q, setQ] = useState("");
  const [chosen, setChosen] = useState(null);
  const [values, setValues] = useState({});
  const [media, setMedia] = useState(null); // { url, name }
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [gallery, setGallery] = useState(false);
  const attempt = useRef(null);

  const part = (type, t = chosen) => t?.components?.find((c) => c.type === type);
  const header = part("HEADER");
  const fileKind = FILE_KINDS[header?.format];
  const headerBlanks = header?.format === "TEXT" ? blanks(header.text) : 0;
  const bodyText = part("BODY")?.text || "";
  const count = blanks(bodyText);

  const choose = (t) => {
    setChosen(t);
    // {{1}} is nearly always the customer's name
    setValues(blanks(part("BODY", t)?.text) ? { 1: contact.name && contact.name !== "Unknown" ? contact.name : "" } : {});
    setMedia(null);
    setError("");
  };

  const upload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy("upload");
    try {
      const form = new FormData();
      form.append("file", file);
      const { data } = await uploadMedia(form);
      setMedia({ url: normalizeMediaUrl(data.media_url), name: file.name });
    } catch (err) {
      showError(err.response?.data?.error || "Could not upload the file.");
    } finally {
      setBusy("");
    }
  };

  const send = async () => {
    if (fileKind && !media) return setError(`This template needs a ${fileKind[0]}. Add one first.`);
    const empty = Array.from({ length: count }, (_, i) => i + 1).find((n) => !values[n]?.trim());
    if (empty || (headerBlanks && !values.header?.trim())) return setError("Fill in every blank first.");

    const components = [];
    if (fileKind) {
      const type = header.format.toLowerCase();
      components.push({ type: "header", parameters: [{ type, [type]: { link: media.url } }] });
    } else if (headerBlanks) {
      components.push({ type: "header", parameters: [{ type: "text", text: values.header.trim() }] });
    }
    if (count) components.push({ type: "body", parameters: Array.from({ length: count }, (_, i) => ({ type: "text", text: values[i + 1].trim() })) });

    // Pressing Send again after a lost connection repeats this same message instead of sending a second one
    const details = JSON.stringify([chosen.name, chosen.language, components]);
    if (attempt.current?.details !== details) attempt.current = { details, ref: newRequestKey() };

    setBusy("send");
    setError("");
    try {
      const { data } = await sendTemplate(contact.id, chosen.name, chosen.language, components, chosen.usable_on?.[0]?.channel_id || null, attempt.current.ref);
      showSuccess("Template sent.");
      onSent(data);
    } catch (err) {
      setError(err.response?.data?.details || err.response?.data?.error || "Could not send the template.");
      setBusy("");
    }
  };

  const shown = approved.filter((t) => !q.trim() || `${t.name} ${part("BODY", t)?.text}`.toLowerCase().replace(/_/g, " ").includes(q.trim().toLowerCase().replace(/_/g, " ")));

  return (
    <div className="modal-overlay" onClick={() => !busy && onClose()}>
      <div className="modal ch-tpl" role="dialog" aria-modal="true" aria-labelledby="tpl-title" onClick={(e) => e.stopPropagation()}>
        <h2 className="modal-title" id="tpl-title" style={{ marginBottom: "14px" }}>{chosen ? chosen.name.replace(/_/g, " ") : "Choose a template"}</h2>

        {!chosen ? (
          <>
            <label className="ch-search"><Search size={17} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search templates" autoFocus /></label>
            <div className="ch-tpl-list">
              {shown.map((t) => (
                <button type="button" key={`${t.name}-${t.language}`} onClick={() => choose(t)}>
                  <strong>{t.name.replace(/_/g, " ")}<small>{t.category?.toLowerCase()}, {t.language}</small></strong>
                  <span>{part("BODY", t)?.text}</span>
                </button>
              ))}
              {shown.length === 0 && <p>{approved.length ? "No template matches." : "You have no approved template yet. Create one on the Templates page."}</p>}
            </div>
          </>
        ) : (
          <div className="ch-tpl-fill">
            {fileKind && (
              <div className="form-group">
                <span className="form-label">The {fileKind[0]} on top</span>
                {media && <p className="ch-tpl-file"><FileText size={17} /> {media.name}</p>}
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  <button type="button" className="btn-secondary" onClick={() => setGallery(true)}><FolderOpen size={16} /> From your media</button>
                  <label className="btn-secondary" style={{ cursor: "pointer" }}>
                    <Upload size={16} /> {busy === "upload" ? "Uploading..." : "Upload"}
                    <input type="file" hidden accept={fileKind[1]} onChange={upload} disabled={!!busy} />
                  </label>
                </div>
              </div>
            )}
            {headerBlanks > 0 && (
              <div className="form-group">
                <label className="form-label" htmlFor="tpl-h">Blank in the heading</label>
                <input id="tpl-h" className="form-input" value={values.header || ""} onChange={(e) => setValues({ ...values, header: e.target.value })} />
              </div>
            )}
            {Array.from({ length: count }, (_, i) => i + 1).map((n) => (
              <div className="form-group" key={n}>
                <label className="form-label" htmlFor={`tpl-${n}`}>Blank {n}</label>
                <input id={`tpl-${n}`} className="form-input" value={values[n] || ""} onChange={(e) => setValues({ ...values, [n]: e.target.value })} />
              </div>
            ))}
            <span className="form-label">What they will see</span>
            <div className="ch-tpl-preview">
              <div className="ch-bubble">
                {fileKind && media && header.format === "IMAGE" && <img src={media.url} alt="" />}
                {header?.format === "TEXT" && <strong className="ch-tpl-head">{header.text.replace(/\{\{\d+\}\}/g, values.header || "___")}</strong>}
                <div className="ch-text">{bodyText.replace(/\{\{(\d+)\}\}/g, (_, n) => values[n]?.trim() || "___")}</div>
                {part("FOOTER") && <small className="ch-tpl-foot">{part("FOOTER").text}</small>}
              </div>
            </div>
            {error && <p role="alert" style={{ color: "var(--red)", margin: "12px 0 0" }}>{error}</p>}
          </div>
        )}

        <div className="modal-actions" style={{ marginTop: "18px" }}>
          <button type="button" className="btn-secondary" disabled={!!busy} onClick={() => (chosen ? setChosen(null) : onClose())}>{chosen ? "Back" : "Cancel"}</button>
          {chosen && <button type="button" className="btn-primary" disabled={!!busy} onClick={send}>{busy === "send" ? "Sending..." : "Send template"}</button>}
        </div>
      </div>
      <div onClick={(e) => e.stopPropagation()}>
        <MediaPickerModal
          isOpen={gallery}
          onClose={() => setGallery(false)}
          onSelect={(asset) => setMedia({ url: normalizeMediaUrl(asset.media_url), name: asset.original_name })}
          mediaType={header?.format?.toLowerCase() || "image"}
          title="Choose from your media"
        />
      </div>
    </div>
  );
}
