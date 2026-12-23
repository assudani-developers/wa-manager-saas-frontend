"use client";

import { useEffect, useState } from "react";
import { Globe, Smartphone, X, Play } from "lucide-react";
import api from "../lib/api";

/**
 * Lets the user pick how to resume a campaign: WhatsApp Web (linked phone) or Meta API (official template).
 */
export default function ResumeModal({ campaign, remainingCount, defaultBatchSize = "", defaultSendNow = false, onSubmit, onClose }) {
  const isCurrentlyWeb = campaign?.message_text !== null && campaign?.message_text !== undefined;
  const [mode, setMode] = useState(isCurrentlyWeb ? "web" : "meta");
  const [metaChannels, setMetaChannels] = useState([]);
  const [webChannels, setWebChannels] = useState([]);
  const [webAllowed, setWebAllowed] = useState(true);
  const [templates, setTemplates] = useState([]);
  const [selectedChannelId, setSelectedChannelId] = useState(campaign?.sender_channel_id || "");
  const [templateName, setTemplateName] = useState(
    campaign?.template_name && campaign.template_name !== "own_message" ? campaign.template_name : ""
  );
  const [messageText, setMessageText] = useState(campaign?.message_text || "");
  const [batchSize, setBatchSize] = useState(defaultBatchSize ? String(defaultBatchSize) : "");
  const [sendNow, setSendNow] = useState(Boolean(defaultSendNow));
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && !submitting && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [submitting, onClose]);

  useEffect(() => {
    let active = true;
    const headers = campaign?.user_id ? { "x-client-id": campaign.user_id } : undefined;
    Promise.all([
      api.get("/api/users/channels", { headers }).catch(() => ({ data: { channels: [], web_channels: [], web_allowed: false, company: null } })),
      api.get("/api/templates", { headers }).catch(() => ({ data: [] })),
    ]).then(([chRes, tplRes]) => {
      if (!active) return;
      const d = chRes.data || {};
      const metas = [...(d.channels || [])];
      if (d.company) metas.push(d.company);
      const webs = d.web_channels || [];
      setMetaChannels(metas);
      setWebChannels(webs);
      setWebAllowed(d.web_allowed !== false && webs.length > 0);
      const approved = (tplRes.data || []).filter((t) => t.status === "APPROVED" || t.status === "ACTIVE");
      setTemplates(approved);

      if (isCurrentlyWeb && webs.length > 0) {
        setMode("web");
        setSelectedChannelId(webs.find((c) => c.id === campaign?.sender_channel_id)?.id || webs[0].id);
      } else if (metas.length > 0) {
        setMode("meta");
        setSelectedChannelId(metas.find((c) => c.id === campaign?.sender_channel_id)?.id || metas[0].id);
      } else if (webs.length > 0) {
        setMode("web");
        setSelectedChannelId(webs[0].id);
      }

      if (!templateName && approved.length > 0) {
        const match = approved.find((t) => t.name === campaign?.template_name);
        setTemplateName((match || approved[0]).name);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [campaign?.id, campaign?.user_id, campaign?.sender_channel_id, campaign?.template_name, isCurrentlyWeb]);

  const handleModeChange = (nextMode) => {
    setMode(nextMode);
    setError("");
    if (nextMode === "web") {
      setSelectedChannelId(webChannels.find((c) => c.id === campaign?.sender_channel_id)?.id || webChannels[0]?.id || "");
    } else {
      setSelectedChannelId(metaChannels.find((c) => c.id === campaign?.sender_channel_id)?.id || metaChannels[0]?.id || "company");
      if (!templateName && templates.length > 0) setTemplateName(templates[0].name);
    }
  };

  const handleConfirm = async (e) => {
    e.preventDefault();
    setError("");

    if (!selectedChannelId) {
      setError(mode === "web" ? "No WhatsApp Web number is linked yet." : "Select a Meta API number.");
      return;
    }
    if (mode === "meta" && !templateName) {
      setError("Select an approved Meta template to send via Meta API.");
      return;
    }
    if (mode === "web" && !messageText.trim() && !campaign?.media_url) {
      setError("Enter a message to send via WhatsApp Web.");
      return;
    }

    const payload = {
      include_failed: true,
      sender_channel_id: selectedChannelId,
      send_now: mode === "web" ? sendNow : false,
    };
    const parsedBatch = parseInt(batchSize, 10);
    if (Number.isFinite(parsedBatch) && parsedBatch > 0) {
      payload.batch_size = parsedBatch;
    }
    if (mode === "meta") {
      payload.template_name = templateName;
    } else {
      payload.message_text = messageText.trim();
    }

    setSubmitting(true);
    try {
      await onSubmit(payload);
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || err.message || "Could not resume campaign.");
    } finally {
      setSubmitting(false);
    }
  };

  const activeList = mode === "web" ? webChannels : metaChannels;

  return (
    <div className="modal-overlay" onClick={() => !submitting && onClose()}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        style={{ maxWidth: "500px", width: "92%", padding: "24px", borderRadius: "14px" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", marginBottom: "16px" }}>
          <div>
            <h2 className="modal-title" style={{ margin: 0, fontSize: "19px" }}>
              Resume &ldquo;{campaign?.name}&rdquo;
            </h2>
            <p style={{ margin: "4px 0 0", fontSize: "13px", color: "var(--text-muted)" }}>
              {remainingCount} {remainingCount === 1 ? "person" : "people"} left. Already-sent contacts will be skipped automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-muted)", padding: "4px" }}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {loading ? (
          <div style={{ padding: "28px 0", textAlign: "center", color: "var(--text-muted)", fontSize: "13.5px" }}>
            Loading numbers &amp; templates...
          </div>
        ) : (
          <form onSubmit={handleConfirm} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            {/* Step 1: Choose WhatsApp Web or Meta API */}
            <div>
              <div style={{ fontSize: "12.5px", fontWeight: 700, color: "var(--ink)", marginBottom: "8px" }}>
                Send via
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                <button
                  type="button"
                  onClick={() => handleModeChange("web")}
                  disabled={!webAllowed}
                  style={{
                    padding: "12px",
                    borderRadius: "10px",
                    border: `2px solid ${mode === "web" ? "var(--green)" : "var(--line)"}`,
                    background: mode === "web" ? "var(--green-soft)" : "var(--surface)",
                    textAlign: "left",
                    cursor: webAllowed ? "pointer" : "not-allowed",
                    opacity: webAllowed ? 1 : 0.5,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: 700, fontSize: "13.5px", color: "var(--ink)" }}>
                    <Smartphone size={15} />
                    WhatsApp Web
                  </div>
                  <div style={{ fontSize: "11.5px", color: "var(--text-muted)", marginTop: "3px" }}>
                    {webAllowed ? "Linked phone • 45–90s pace" : "No number linked"}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleModeChange("meta")}
                  style={{
                    padding: "12px",
                    borderRadius: "10px",
                    border: `2px solid ${mode === "meta" ? "var(--royal)" : "var(--line)"}`,
                    background: mode === "meta" ? "var(--royal-soft)" : "var(--surface)",
                    textAlign: "left",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: 700, fontSize: "13.5px", color: "var(--ink)" }}>
                    <Globe size={15} />
                    Meta API
                  </div>
                  <div style={{ fontSize: "11.5px", color: "var(--text-muted)", marginTop: "3px" }}>
                    Official API • Fast template
                  </div>
                </button>
              </div>
            </div>

            {/* Step 2: Sender number */}
            <div>
              <label style={{ display: "block", fontSize: "12.5px", fontWeight: 700, color: "var(--ink)", marginBottom: "6px" }}>
                Sender number
              </label>
              <select
                className="form-select"
                value={selectedChannelId}
                onChange={(e) => setSelectedChannelId(e.target.value)}
                required
                style={{ width: "100%", fontSize: "13.5px" }}
              >
                {activeList.length === 0 ? (
                  <option value="">No numbers available</option>
                ) : (
                  activeList.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.display_phone_number || ch.phone_number_id || ch.channel_name}
                      {ch.kind === "web" ? (ch.connected ? " (Connected)" : " (Offline)") : ch.is_company ? " (Company Default)" : ""}
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* Step 3: Template (Meta API) OR Message text (WhatsApp Web) */}
            {mode === "meta" ? (
              <div>
                <label style={{ display: "block", fontSize: "12.5px", fontWeight: 700, color: "var(--ink)", marginBottom: "6px" }}>
                  Approved Meta template
                </label>
                <select
                  className="form-select"
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  required
                  style={{ width: "100%", fontSize: "13.5px" }}
                >
                  {templates.length === 0 ? (
                    <option value="">No approved templates found</option>
                  ) : (
                    templates.map((t) => (
                      <option key={`${t.name}-${t.language}`} value={t.name}>
                        {t.name} ({t.language})
                      </option>
                    ))
                  )}
                </select>
              </div>
            ) : (
              <div>
                <label style={{ display: "block", fontSize: "12.5px", fontWeight: 700, color: "var(--ink)", marginBottom: "6px" }}>
                  Message text
                </label>
                <textarea
                  className="form-input"
                  rows={4}
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  placeholder="Write the message to send from your linked WhatsApp number..."
                  style={{ width: "100%", fontSize: "13px", resize: "vertical" }}
                />
              </div>
            )}

            {/* Step 4: Batch size + Send now option for Web */}
            <div style={{ display: "grid", gridTemplateColumns: mode === "web" ? "140px 1fr" : "1fr", gap: "12px", alignItems: "center" }}>
              <div>
                <label style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "var(--ink)", marginBottom: "4px" }}>
                  Batch size (optional)
                </label>
                <input
                  className="form-input"
                  type="number"
                  min="1"
                  placeholder="All"
                  value={batchSize}
                  onChange={(e) => setBatchSize(e.target.value)}
                  style={{ width: "100%", padding: "8px 10px", fontSize: "13px" }}
                />
              </div>

              {mode === "web" && (
                <label style={{ display: "flex", alignItems: "flex-start", gap: "8px", cursor: "pointer", paddingTop: "16px", fontSize: "12.5px", color: "var(--ink-2)" }}>
                  <input
                    type="checkbox"
                    checked={sendNow}
                    onChange={(e) => setSendNow(e.target.checked)}
                    style={{ marginTop: "2px", accentColor: "var(--royal)" }}
                  />
                  <span>Start right now (don&apos;t wait until 9 AM)</span>
                </label>
              )}
            </div>

            {error && (
              <div style={{ padding: "8px 12px", borderRadius: "8px", background: "var(--red-soft)", color: "var(--red)", fontSize: "12.5px", fontWeight: 600 }}>
                {error}
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "4px" }}>
              <button type="button" className="btn-secondary" onClick={onClose} disabled={submitting}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={submitting} style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                <Play size={14} fill="currentColor" />
                {submitting ? "Starting..." : `Start via ${mode === "web" ? "WhatsApp Web" : "Meta API"}`}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
