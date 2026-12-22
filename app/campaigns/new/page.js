"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Megaphone, ArrowLeft, X, Image as ImageIcon, FolderOpen, Upload, Calendar, Clock, Send, Video } from "lucide-react";
import api, { normalizeMediaUrl, newRequestKey } from "../../lib/api";
import { useToast } from "../../components/ToastProvider";
import MediaPickerModal from "../../components/MediaPickerModal";
import { getSocket } from "../../lib/socket";
import { RichText } from "../../chat/components/Bubble";
import { templateToText, unknownBlanks } from "../../lib/templateText";

export default function NewCampaignPage() {
  const router = useRouter();
  const { showSuccess, showError } = useToast();
  const [name, setName] = useState("");
  const [templateName, setTemplateName] = useState("");
  const [languageCode, setLanguageCode] = useState("en_US");
  const [selectedListIds, setSelectedListIds] = useState([]);
  const [mediaFile, setMediaFile] = useState(null);
  const [selectedGalleryMedia, setSelectedGalleryMedia] = useState(null);
  const [isMediaPickerOpen, setIsMediaPickerOpen] = useState(false);

  const [templates, setTemplates] = useState([]);
  const [loadingTemplates, setLoadingTemplates] = useState(true);

  const [contactLists, setContactLists] = useState([]);
  const [loadingLists, setLoadingLists] = useState(true);

  const [senderChannels, setSenderChannels] = useState([]);
  const [selectedChannelId, setSelectedChannelId] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const launchKey = useRef(null);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [activeChannel, setActiveChannel] = useState(null);
  const [isMasterAdmin, setIsMasterAdmin] = useState(false);

  // Scheduling states
  const [linkedNumbers, setLinkedNumbers] = useState([]);
  const [messageText, setMessageText] = useState("");
  const [webAllowed, setWebAllowed] = useState(false);
  const [sourceTemplate, setSourceTemplate] = useState(""); // template whose words were copied into the message
  const [isScheduled, setIsScheduled] = useState(false);
  const [scheduleDate, setScheduleDate] = useState("");
  const [scheduleTime, setScheduleTime] = useState("");

  // Batching & safety states
  const [batchSize, setBatchSize] = useState("");
  const [skipAlreadySent, setSkipAlreadySent] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [listsRes, templatesRes, channelsRes] = await Promise.all([
          api.get("/api/contact_lists"),
          api.get("/api/templates"),
          api.get("/api/users/channels").catch(() => ({ data: { channels: [] } }))
        ]);
        setContactLists(listsRes.data);

        const approvedOnly = (templatesRes.data || []).filter(t => t.status === 'APPROVED');
        setTemplates(approvedOnly);

        const chList = channelsRes.data?.channels || [];
        setSenderChannels(chList);
        setLinkedNumbers(channelsRes.data?.web_channels || []);
        setWebAllowed(channelsRes.data?.web_allowed === true);
        const def = chList.find((c) => c.is_default) || chList[0];
        if (def) {
          setSelectedChannelId(def.id);
        } else if (channelsRes.data?.company) {
          setSelectedChannelId("company");
        }

        if (typeof window !== "undefined") {
          const role = localStorage.getItem("user_role");
          const userStr = localStorage.getItem("user");
          const user = userStr ? JSON.parse(userStr) : null;
          const activeClientId = localStorage.getItem("active_client_id");
          const isMaster = (role === "master_admin" || user?.role === "master_admin" || user?.username?.toLowerCase() === "piyushassudani") && !activeClientId;
          setIsMasterAdmin(isMaster);
        }

        api.get("/api/users/channel-config")
          .then((res) => setActiveChannel(res.data))
          .catch(() => { });
      } catch (err) {
        console.error("Failed to fetch data:", err);
        setError("Failed to load required data. Please refresh and try again.");
      } finally {
        setLoadingLists(false);
        setLoadingTemplates(false);
      }
    };
    fetchData();

    const socket = getSocket();
    const handleListCreated = (data) => {
      if (data?.list) {
        setContactLists((prev) => {
          if (prev.some((l) => l.id === data.list.id)) return prev;
          return [data.list, ...prev];
        });
      }
    };
    const handleListDeleted = (data) => {
      if (data?.id) {
        setContactLists((prev) => prev.filter((l) => l.id !== data.id));
      }
    };

    socket.on("contact_list_created", handleListCreated);
    socket.on("contact_list_deleted", handleListDeleted);

    return () => {
      socket.off("contact_list_created", handleListCreated);
      socket.off("contact_list_deleted", handleListDeleted);
    };
  }, []);

  // A linked WhatsApp Web number sends the client's own words; templates belong to Meta numbers
  const linked = linkedNumbers.find((c) => c.id === selectedChannelId) || null;
  const chosenPeople = contactLists.filter((l) => selectedListIds.includes(l.id)).reduce((sum, l) => sum + Number(l.member_count || 0), 0);
  const linkedDays = linked ? Math.max(1, Math.ceil(chosenPeople / linked.daily_limit)) : 0;
  const pickSender = (id) => {
    const toLinked = linkedNumbers.some((c) => c.id === id);
    if (toLinked !== !!linked) {
      setMediaFile(null);
      setSelectedGalleryMedia(null);
    }
    setSelectedChannelId(id);
  };
  const selectedTemplate = linked ? null : templates.find((t) => t.name === templateName);
  const headerComponent = selectedTemplate?.components?.find((c) => c.type === "HEADER");
  const bodyComponent = selectedTemplate?.components?.find((c) => c.type === "BODY");
  const footerComponent = selectedTemplate?.components?.find((c) => c.type === "FOOTER");
  const buttonsComponent = selectedTemplate?.components?.find((c) => c.type === "BUTTONS");

  const requiresMediaHeader = headerComponent && ["IMAGE", "VIDEO", "DOCUMENT"].includes(headerComponent.format);
  const requiredMediaFormat = requiresMediaHeader ? headerComponent.format : null;

  const localPreviewUrl = useMemo(() => (mediaFile ? URL.createObjectURL(mediaFile) : null), [mediaFile]);
  useEffect(() => () => localPreviewUrl && URL.revokeObjectURL(localPreviewUrl), [localPreviewUrl]);

  let previewMediaUrl = null;
  if (selectedGalleryMedia) {
    previewMediaUrl = normalizeMediaUrl(selectedGalleryMedia.media_url);
  } else if (mediaFile && (mediaFile.type?.startsWith("image/") || mediaFile.type?.startsWith("video/"))) {
    previewMediaUrl = localPreviewUrl;
  } else if (headerComponent?.example?.header_handle?.[0]?.startsWith("http")) {
    previewMediaUrl = headerComponent.example.header_handle[0];
  }

  const previewBodyText = bodyComponent?.text
    ? bodyComponent.text.replace(/\{\{1\}\}/g, "[Customer Name]").replace(/\{\{2\}\}/g, "[City]").replace(/\{\{\d+\}\}/g, "...")
    : "";

  // A linked number sends the template's words as a normal message
  const copied = linked ? templates.find((t) => `${t.name}|${t.language}` === sourceTemplate) : null;
  const copiedFormat = copied?.components?.find((c) => c.type === "HEADER")?.format;
  const copiedNeeds = ["IMAGE", "VIDEO", "DOCUMENT"].includes(copiedFormat) ? copiedFormat.toLowerCase() : null;
  const useTemplateWords = (key) => {
    const picked = templates.find((t) => `${t.name}|${t.language}` === key);
    const before = templates.find((t) => `${t.name}|${t.language}` === sourceTemplate);
    const written = messageText.trim() && messageText !== (before ? templateToText(before) : "");
    if (written && !window.confirm("Replace the message you wrote?")) return;
    setSourceTemplate(key);
    setMessageText(picked ? templateToText(picked) : "");
  };

  const handleTemplateSelect = (e) => {
    const selected = templates.find(t => t.name === e.target.value);
    if (selected) {
      setTemplateName(selected.name);
      setLanguageCode(selected.language);
      const hdr = selected.components?.find(c => c.type === "HEADER");
      if (!hdr || !["IMAGE", "VIDEO", "DOCUMENT"].includes(hdr.format)) {
        setMediaFile(null);
        setSelectedGalleryMedia(null);
      }
    } else {
      setTemplateName("");
      setLanguageCode("en_US");
      setMediaFile(null);
      setSelectedGalleryMedia(null);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!name.trim() || !(linked ? messageText : templateName).trim() || selectedListIds.length === 0) {
      showError(`Give the campaign a name, ${linked ? "write the message" : "choose a template"} and pick at least one contact list.`);
      setError("Please fill all fields and select at least one contact list");
      return;
    }

    const blanks = linked ? unknownBlanks(messageText) : [];
    const linkedProblem = blanks.length
      ? `${blanks.join(", ")} cannot be filled in. Use {{name}} or {{city}}, or write the words yourself.`
      : copiedNeeds && !mediaFile && !selectedGalleryMedia
        ? `This template goes out with ${copiedNeeds === "image" ? "a photo" : `a ${copiedNeeds}`}. Attach it below the message.`
        : "";
    if (linkedProblem) {
      showError(linkedProblem);
      setError(linkedProblem);
      return;
    }

    if (requiresMediaHeader && !mediaFile && !selectedGalleryMedia) {
      const msg = `Template "${templateName}" requires a ${requiredMediaFormat.toLowerCase()} header. Please select from Media Gallery or attach a file.`;
      showError(msg);
      setError(msg);
      return;
    }

    if (isScheduled) {
      const when = scheduleDate && scheduleTime ? new Date(`${scheduleDate}T${scheduleTime}`) : null;
      if (!when || Number.isNaN(when.getTime()) || when <= new Date()) {
        const msg = when ? "The schedule time has already passed. Pick a later time." : "Pick both a date and a time, or turn off scheduling.";
        setError(msg);
        showError(msg);
        return;
      }
    }

    setSubmitting(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append("name", name.trim());
      if (linked) formData.append("message_text", messageText.trim());
      else {
        formData.append("template_name", templateName.trim());
        formData.append("language_code", languageCode);
      }
      formData.append("contact_list_ids", JSON.stringify(selectedListIds));
      formData.append("skip_already_sent", String(skipAlreadySent));
      if (batchSize && parseInt(batchSize, 10) > 0) {
        formData.append("batch_size", String(parseInt(batchSize, 10)));
      }
      if (selectedChannelId) {
        formData.append("sender_channel_id", selectedChannelId);
      }
      if (isScheduled && scheduleDate && scheduleTime) {
        const scheduledDateTime = new Date(`${scheduleDate}T${scheduleTime}`);
        formData.append("scheduled_at", scheduledDateTime.toISOString());
      }
      if (requiresMediaHeader || linked) {
        if (mediaFile) {
          formData.append("mediaFile", mediaFile);
        } else if (selectedGalleryMedia) {
          formData.append("media_url", selectedGalleryMedia.media_url);
          if (selectedGalleryMedia.meta_media_id) {
            formData.append("media_id", selectedGalleryMedia.meta_media_id);
          }
          formData.append("media_type", (selectedGalleryMedia.resource_type || requiredMediaFormat || "image").toLowerCase());
        }
      }

      // The same key is reused if this exact form is sent again after a network error, so nobody gets it twice
      const details = [name, linked ? messageText : templateName, languageCode, selectedListIds, batchSize, skipAlreadySent, selectedChannelId, isScheduled && scheduleDate, isScheduled && scheduleTime, mediaFile?.name, selectedGalleryMedia?.id].join("|");
      if (launchKey.current?.details !== details) launchKey.current = { details, key: newRequestKey() };

      const res = await api.post("/api/campaigns", formData, {
        headers: { "Content-Type": "multipart/form-data", "Idempotency-Key": launchKey.current.key },
        timeout: 120000,
      });

      const launchMsg = res.data?.message || "Campaign started.";
      setSuccess(launchMsg);
      showSuccess(launchMsg);

      setTimeout(() => {
        router.push("/campaigns");
      }, 1500);
    } catch (err) {
      console.error("Campaign creation failed:", err);
      const errMsg = err.response?.data?.error || (err.code === "ECONNABORTED" ? "Upload timed out. Please try with a smaller video file or use Media Gallery." : err.message) || "Failed to create campaign";
      setError(errMsg);
      showError(errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          <Link href="/campaigns" className="btn-secondary" style={{ padding: "10px" }}>
            <ArrowLeft size={20} />
          </Link>
          <h1 className="page-title">New campaign</h1>
        </div>
      </div>

      <div className="page-content form-with-preview" style={{ display: "flex", gap: "28px", alignItems: "flex-start", maxWidth: "1280px" }}>
        <div className="ui-card" style={{ flex: 1, minWidth: 0, padding: "28px" }}>
          <form onSubmit={handleSubmit}>
            { }
            {error && (
              <div className="window-warning" style={{ marginBottom: "24px" }}>
                <span className="window-warning-text">{error}</span>
                <button
                  type="button"
                  style={{ background: "none", border: "none", color: "var(--text-muted)", cursor: "pointer" }}
                  onClick={() => setError(null)}
                >
                  <X size={16} />
                </button>
              </div>
            )}

            { }
            {success && (
              <div style={{ padding: "16px", background: "var(--bubble-outbound)", border: "1px solid var(--secondary-accent-muted)", borderRadius: "12px", marginBottom: "24px", color: "var(--secondary-accent)", fontSize: "15px", fontWeight: "600" }}>
                {success}
              </div>
            )}

            {/* Active Channel Indicator (Master Admin Only - Hidden from regular clients) */}
            {isMasterAdmin && activeChannel && !linked && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "12px 16px",
                  borderRadius: "10px",
                  background: activeChannel.active_mode === "personal" ? "var(--plum-soft)" : "var(--royal-soft)",
                  border: `1px solid ${activeChannel.active_mode === "personal" ? "var(--plum-line)" : "var(--royal-line)"}`,
                  marginBottom: "20px",
                  fontSize: "13.5px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>Sending from</span>
                  <span style={{ color: activeChannel.active_mode === "personal" ? "var(--plum)" : "var(--royal)", fontWeight: 700 }}>
                    {activeChannel.active_mode === "personal"
                      ? `Personal Meta API (${activeChannel.personal?.display_phone_number || activeChannel.personal?.verified_name || "Custom Number"})`
                      : (activeChannel.company?.phone_number ? `Company WhatsApp Central (${activeChannel.company.phone_number})` : "Company WhatsApp Central Channel")}
                  </span>
                </div>
                <Link href="/settings" style={{ fontSize: "12.5px", color: "var(--accent)", textDecoration: "none", fontWeight: 600 }}>
                  Change number
                </Link>
              </div>
            )}

            <div className="form-group">
              <label className="form-label">Campaign Name</label>
              <input
                className="form-input"
                type="text"
                placeholder="e.g., Diwali Offer 2026"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            {/* WhatsApp Sender Number Selector (Multiple Numbers Supported) */}
            <div className="form-group">
              <label className="form-label" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span>WhatsApp Sender Number</span>
                <span style={{ fontSize: "12.5px", color: "var(--text-muted)", fontWeight: "normal" }}>
                  {senderChannels.length > 1 ? `${senderChannels.length} Numbers Available` : "Target Sender"}
                </span>
              </label>

              {senderChannels.length > 0 ? (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "10px", marginTop: "6px" }}>
                  {senderChannels.map((chan) => {
                    const isSelected = selectedChannelId === chan.id;
                    return (
                      <div
                        key={chan.id}
                        onClick={() => pickSender(chan.id)}
                        style={{
                          padding: "12px 14px",
                          borderRadius: "10px",
                          border: isSelected ? "2px solid var(--accent)" : "1px solid var(--border)",
                          background: isSelected ? "var(--royal-soft)" : "var(--bg-surface)",
                          cursor: "pointer",
                          transition: "all 0.15s ease",
                          display: "flex",
                          alignItems: "center",
                          gap: "12px",
                        }}
                      >
                        <div
                          style={{
                            width: "18px",
                            height: "18px",
                            borderRadius: "50%",
                            border: isSelected ? "5px solid var(--accent)" : "2px solid var(--border)",
                            background: "#fff",
                            flexShrink: 0,
                          }}
                        />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontWeight: 700, fontSize: "13.5px", color: "var(--text-primary)", display: "flex", alignItems: "center", gap: "6px" }}>
                            <span>{chan.display_phone_number || chan.phone_number_id}</span>
                            {chan.is_default && (
                              <span style={{ fontSize: "11.5px", background: "var(--green-soft)", color: "var(--green)", padding: "1px 6px", borderRadius: "6px", fontWeight: 600 }}>
                                Default
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: "12.5px", color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {chan.verified_name || chan.channel_name} (ID: {chan.phone_number_id})
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : linkedNumbers.length === 0 && (
                <div style={{ padding: "12px 16px", background: "var(--bg-tertiary)", borderRadius: "10px", fontSize: "13.5px", color: "var(--text-secondary)" }}>
                  Using the company WhatsApp number
                </div>
              )}
              {webAllowed && linkedNumbers.length === 0 && (
                <Link href="/whatsapp-web" className="web-offer">
                  <strong>Send from your own WhatsApp instead</strong>
                  <span>Link a phone by WhatsApp Web first. The same templates work there too.</span>
                </Link>
              )}
              {linkedNumbers.length > 0 && (
                <div className="sender-picks" role="radiogroup" aria-label="Other numbers">
                  {senderChannels.length === 0 && (
                    <button type="button" role="radio" aria-checked={!linked} onClick={() => pickSender("company")}>
                      <strong>Company WhatsApp</strong>
                      <span>Official Meta number, uses templates</span>
                    </button>
                  )}
                  {linkedNumbers.map((n) => (
                    <button key={n.id} type="button" role="radio" aria-checked={linked?.id === n.id} disabled={!n.connected} onClick={() => pickSender(n.id)}>
                      <strong>{n.display_phone_number}</strong>
                      <span>{n.connected ? `WhatsApp Web${n.channel_name === "WhatsApp Web" ? "" : `, ${n.channel_name}`}` : "WhatsApp Web, not connected. Connect it in Settings."}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {linked && (
              <div className="form-group">
                <label className="form-label" htmlFor="own-template">Start from a template</label>
                <select id="own-template" className="form-select" value={sourceTemplate} onChange={(e) => useTemplateWords(e.target.value)} style={{ marginBottom: "18px" }}>
                  <option value="">{loadingTemplates ? "Loading templates..." : "None, I will write it myself"}</option>
                  {templates.map((t) => <option key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>{t.name} ({t.language})</option>)}
                </select>
                <label className="form-label" htmlFor="own-message">Message</label>
                <textarea
                  id="own-message"
                  className="form-input"
                  rows={6}
                  maxLength={4096}
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  placeholder="Namaste {{name}}, our new collection is in store from Friday."
                  required
                />
                <p style={{ margin: "8px 0 14px", fontSize: "13.5px", color: "var(--ink-3)" }}>
                  <code>{"{{name}}"}</code> and <code>{"{{city}}"}</code> are filled in for each person.
                  {copied?.components?.some((c) => c.type === "BUTTONS") && " WhatsApp Web cannot send buttons, so their links are written in the message."}
                  {copiedNeeds && ` This template needs ${copiedNeeds === "image" ? "a photo" : `a ${copiedNeeds}`}, attach it here.`}
                </p>
                <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
                  {mediaFile || selectedGalleryMedia ? (
                    <>
                      <span style={{ fontSize: "14px" }}>Attached: <b>{mediaFile?.name || selectedGalleryMedia.original_name || "file from Media"}</b></span>
                      <button type="button" className="btn-secondary" onClick={() => { setMediaFile(null); setSelectedGalleryMedia(null); }}><X size={16} /> Remove</button>
                    </>
                  ) : (
                    <>
                      <button type="button" className="btn-secondary" onClick={() => setIsMediaPickerOpen(true)}><FolderOpen size={16} /> Photo from Media</button>
                      <label className="btn-secondary" style={{ cursor: "pointer" }}>
                        <Upload size={16} /> Upload a file
                        <input type="file" hidden accept="image/*,video/mp4,application/pdf" onChange={(e) => setMediaFile(e.target.files[0] || null)} />
                      </label>
                    </>
                  )}
                </div>
                <div className="note-box">
                  <strong>Sent slowly to protect your number.</strong> One message about every minute, with breaks, from 9 AM to 8 PM and at most {linked.daily_limit} a day. The rest continue by themselves the next morning.
                  {chosenPeople > 0 && ` Up to ${chosenPeople} people can take ${linkedDays === 1 ? "a day" : `up to ${linkedDays} days`}.`}
                  {" "}Message only people who know you, and tell them they can reply STOP. WhatsApp can still block a number that people report.
                </div>
              </div>
            )}

            {!linked && <div className="form-group">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <label className="form-label">Meta Template</label>
                <Link href="/templates/new" style={{ fontSize: "12.5px", color: "var(--accent)", textDecoration: "none", fontWeight: "500" }}>
                  + Create New
                </Link>
              </div>
              {loadingTemplates ? (
                <div style={{ padding: "14px 16px", background: "var(--bg-tertiary)", borderRadius: "12px", color: "var(--text-secondary)" }}>
                  Fetching approved templates from Meta...
                </div>
              ) : templates.length === 0 ? (
                <div style={{ padding: "16px", background: "var(--warning-bg)", borderRadius: "12px", color: "var(--warning-text)" }}>
                  No approved templates found in your Meta account.
                </div>
              ) : (
                <select
                  className="form-select"
                  value={templateName}
                  onChange={handleTemplateSelect}
                  required
                >
                  <option value="" disabled>-- Select a template --</option>
                  {templates.map((tpl) => (
                    <option key={`${tpl.name}-${tpl.language}`} value={tpl.name}>
                      {tpl.name} ({tpl.language})
                    </option>
                  ))}
                </select>
              )}
            </div>}

            {requiresMediaHeader && (
              <div className="form-group" style={{ background: "var(--bg-tertiary)", padding: "20px", borderRadius: "14px", border: "1px dashed var(--border-color)", marginBottom: "24px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                  <label className="form-label" style={{ display: "flex", alignItems: "center", gap: "8px", margin: 0 }}>
                    <ImageIcon size={18} color="var(--accent)" />
                    Select {requiredMediaFormat.charAt(0) + requiredMediaFormat.slice(1).toLowerCase()} Header (Required)
                  </label>
                  <span style={{ fontSize: "12px", fontWeight: "600", padding: "3px 8px", background: "var(--accent-glow)", color: "var(--accent)", borderRadius: "6px" }}>
                    Header Media
                  </span>
                </div>
                <p style={{ fontSize: "13.5px", color: "var(--text-muted)", marginBottom: "16px" }}>
                  This Meta template requires a {requiredMediaFormat.toLowerCase()} in the message header. You can pick an image from your software&apos;s Media Gallery or upload from your device.
                </p>

                {/* Selected Gallery Media Card */}
                {selectedGalleryMedia ? (
                  <div style={{ display: "flex", alignItems: "center", gap: "14px", background: "var(--bg-primary)", padding: "12px 14px", borderRadius: "12px", border: "1px solid var(--border-color)", marginBottom: "8px" }}>
                    {selectedGalleryMedia.resource_type === "video" || selectedGalleryMedia.media_url?.match(/\.(mp4|mov|webm)$/i) ? (
                      <video
                        src={normalizeMediaUrl(selectedGalleryMedia.media_url)}
                        style={{ width: "64px", height: "64px", borderRadius: "8px", objectFit: "cover" }}
                      />
                    ) : (
                      <img
                        src={normalizeMediaUrl(selectedGalleryMedia.media_url)}
                        alt="Selected"
                        style={{ width: "64px", height: "64px", borderRadius: "8px", objectFit: "cover" }}
                      />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: "14.5px", fontWeight: "600", color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {selectedGalleryMedia.original_name || "Gallery Media"}
                      </div>
                      <span style={{ fontSize: "12px", color: "var(--secondary-accent)", fontWeight: "500", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                        ✓ Selected from Media Gallery ({selectedGalleryMedia.resource_type || "media"})
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: "8px" }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ fontSize: "12.5px", padding: "6px 12px" }}
                        onClick={() => setIsMediaPickerOpen(true)}
                      >
                        Change
                      </button>
                      <button
                        type="button"
                        style={{ background: "none", border: "none", color: "var(--danger)", cursor: "pointer", padding: "6px" }}
                        onClick={() => setSelectedGalleryMedia(null)}
                        title="Remove"
                      >
                        <X size={18} />
                      </button>
                    </div>
                  </div>
                ) : mediaFile ? (
                  <div style={{ display: "flex", alignItems: "center", gap: "14px", background: "var(--bg-primary)", padding: "12px 14px", borderRadius: "12px", border: "1px solid var(--border-color)", marginBottom: "8px" }}>
                    <div style={{ width: "64px", height: "64px", borderRadius: "8px", background: "var(--accent-glow)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--accent)" }}>
                      {mediaFile.type?.startsWith("video/") ? <Video size={28} /> : <ImageIcon size={28} />}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: "14.5px", fontWeight: "600", color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {mediaFile.name}
                      </div>
                      <span style={{ fontSize: "12px", color: "var(--text-muted)" }}>
                        {(mediaFile.size / (1024 * 1024)).toFixed(2)} MB • {mediaFile.type?.startsWith("video/") ? "Video File" : "Device File"} • Ready to upload
                      </span>
                    </div>
                    <button
                      type="button"
                      style={{ background: "none", border: "none", color: "var(--danger)", cursor: "pointer", padding: "6px" }}
                      onClick={() => setMediaFile(null)}
                      title="Remove"
                    >
                      <X size={18} />
                    </button>
                  </div>
                ) : (
                  <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontSize: "13.5px", padding: "10px 18px" }}
                      onClick={() => setIsMediaPickerOpen(true)}
                    >
                      <FolderOpen size={16} />
                      <span>Choose from Media Gallery</span>
                    </button>

                    <label
                      className="btn-secondary"
                      style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontSize: "13.5px", padding: "10px 18px", cursor: "pointer" }}
                    >
                      <Upload size={16} />
                      <span>Upload from Device</span>
                      <input
                        type="file"
                        style={{ display: "none" }}
                        accept={
                          requiredMediaFormat === "IMAGE"
                            ? "image/*"
                            : requiredMediaFormat === "VIDEO"
                              ? "video/*"
                              : "application/pdf"
                        }
                        onChange={(e) => {
                          const file = e.target.files[0] || null;
                          setMediaFile(file);
                          setSelectedGalleryMedia(null);
                        }}
                      />
                    </label>
                  </div>
                )}
              </div>
            )}

            <div className="form-group">
              <label className="form-label">Select Contact Lists (Sheets)</label>
              {loadingLists ? (
                <div style={{ padding: "14px 16px", background: "var(--bg-tertiary)", borderRadius: "12px", color: "var(--text-secondary)" }}>
                  Loading lists...
                </div>
              ) : contactLists.length === 0 ? (
                <div style={{ padding: "16px", background: "var(--warning-bg)", borderRadius: "12px", color: "var(--warning-text)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span>No contact lists found. Please upload a sheet first.</span>
                  <Link href="/contacts" className="btn-secondary" style={{ padding: "8px 16px", fontSize: "13.5px" }}>
                    Go to Contacts
                  </Link>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "8px", background: "var(--bg-tertiary)", padding: "16px", borderRadius: "12px", border: "1px solid var(--border-color)", maxHeight: "240px", overflowY: "auto" }}>
                  {contactLists.map((list) => (
                    <label key={list.id} style={{ display: "flex", alignItems: "center", gap: "12px", cursor: "pointer", padding: "8px", borderRadius: "8px", transition: "background 0.2s" }} className="hover:bg-var(--bg-secondary)">
                      <input
                        type="checkbox"
                        style={{ width: "18px", height: "18px", accentColor: "var(--accent)", cursor: "pointer" }}
                        checked={selectedListIds.includes(list.id)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedListIds([...selectedListIds, list.id]);
                          } else {
                            setSelectedListIds(selectedListIds.filter(id => id !== list.id));
                          }
                        }}
                      />
                      <div style={{ display: "flex", flexDirection: "column" }}>
                        <span style={{ fontSize: "14.5px", fontWeight: "500", color: "var(--text-primary)" }}>{list.name}</span>
                        <span style={{ fontSize: "12.5px", color: "var(--text-muted)" }}>{list.member_count || 0} contacts</span>
                      </div>
                    </label>
                  ))}
                </div>
              )}
            </div>

            {/* Delivery Timing & Scheduling */}
            <div style={{ marginTop: "28px", padding: "18px", borderRadius: "12px", background: "var(--bg-tertiary)", border: "1px solid var(--border-color)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "12px" }}>
                <Clock size={18} color="var(--accent)" />
                <span style={{ fontSize: "14.5px", fontWeight: 700, color: "var(--text-primary)" }}>
                  Delivery Timing &amp; Dispatch
                </span>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "14px" }}>
                <button
                  type="button"
                  onClick={() => setIsScheduled(false)}
                  style={{
                    padding: "10px 14px",
                    borderRadius: "8px",
                    border: `2px solid ${!isScheduled ? "var(--accent)" : "var(--border-color)"}`,
                    background: !isScheduled ? "var(--royal-soft)" : "var(--bg-secondary)",
                    color: !isScheduled ? "var(--accent)" : "var(--text-muted)",
                    fontWeight: 600,
                    fontSize: "13.5px",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "6px",
                  }}
                >
                  <Send size={15} />
                  Send Immediately
                </button>

                <button
                  type="button"
                  onClick={() => setIsScheduled(true)}
                  style={{
                    padding: "10px 14px",
                    borderRadius: "8px",
                    border: `2px solid ${isScheduled ? "var(--plum)" : "var(--border-color)"}`,
                    background: isScheduled ? "var(--plum-soft)" : "var(--bg-secondary)",
                    color: isScheduled ? "var(--plum)" : "var(--text-muted)",
                    fontWeight: 600,
                    fontSize: "13.5px",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "6px",
                  }}
                >
                  <Calendar size={15} />
                  Schedule for Later
                </button>
              </div>

              {isScheduled && (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginTop: "12px" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "12.5px", fontWeight: 600, marginBottom: "4px", color: "var(--text-primary)" }}>
                      Dispatch Date
                    </label>
                    <input
                      type="date"
                      required={isScheduled}
                      value={scheduleDate}
                      min={new Date().toISOString().split("T")[0]}
                      onChange={(e) => setScheduleDate(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "8px 10px",
                        borderRadius: "6px",
                        background: "var(--bg-secondary)",
                        border: "1px solid var(--border-color)",
                        color: "var(--text-primary)",
                        fontSize: "13.5px",
                      }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "12.5px", fontWeight: 600, marginBottom: "4px", color: "var(--text-primary)" }}>
                      Dispatch Time
                    </label>
                    <input
                      type="time"
                      required={isScheduled}
                      value={scheduleTime}
                      onChange={(e) => setScheduleTime(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "8px 10px",
                        borderRadius: "6px",
                        background: "var(--bg-secondary)",
                        border: "1px solid var(--border-color)",
                        color: "var(--text-primary)",
                        fontSize: "13.5px",
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Batch Sending & Safety Guardrails */}
            <div style={{ marginTop: "20px", padding: "18px", borderRadius: "12px", background: "var(--bg-tertiary)", border: "1px solid var(--border-color)" }}>
              <div style={{ fontSize: "14.5px", fontWeight: 700, color: "var(--text-primary)", marginBottom: "10px" }}>
                Who gets it
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px", alignItems: "center" }}>
                <div>
                  <label className="form-label" style={{ fontSize: "12.5px", marginBottom: "6px", display: "block" }}>
                    Batch Size (optional — blank = send all)
                  </label>
                  <input
                    className="form-input"
                    type="number"
                    min="1"
                    placeholder="e.g., 25 or 50"
                    value={batchSize}
                    onChange={(e) => setBatchSize(e.target.value)}
                    style={{ width: "100%", padding: "9px 12px", fontSize: "13.5px" }}
                  />
                </div>

                <label style={{ display: "flex", alignItems: "flex-start", gap: "10px", cursor: "pointer", paddingTop: "16px" }}>
                  <input
                    type="checkbox"
                    checked={skipAlreadySent}
                    onChange={(e) => setSkipAlreadySent(e.target.checked)}
                    style={{ width: "17px", height: "17px", marginTop: "2px", accentColor: "var(--accent)", cursor: "pointer" }}
                  />
                  <span style={{ fontSize: "13px", color: "var(--text-primary)", lineHeight: 1.4 }}>
                    <strong>Skip people messaged before.</strong> Untick to include everyone in the list, even if an earlier campaign reached them.
                  </span>
                </label>
              </div>

              <div style={{ marginTop: "12px", fontSize: "12.5px", color: "var(--text-muted)", lineHeight: 1.5 }}>
                The campaign pauses by itself if money runs out, the number has a problem, or 3 messages fail in a row. When you resume, only people who have not received it are messaged. Nobody gets the same campaign twice.
              </div>
            </div>

            <div style={{ display: "flex", gap: "16px", marginTop: "32px" }}>
              <button
                type="submit"
                className="btn-primary"
                disabled={submitting || !name.trim() || !(linked ? messageText : templateName).trim() || selectedListIds.length === 0 || (isScheduled && (!scheduleDate || !scheduleTime))}
              >
                {submitting ? (
                  <>
                    <div className="loading-spinner" style={{ width: "18px", height: "18px", borderWidth: "3px" }} />
                    {mediaFile ? "Uploading Video & Launching..." : isScheduled ? "Scheduling..." : "Launching..."}
                  </>
                ) : (
                  <>
                    {isScheduled ? <Calendar size={18} /> : <Megaphone size={18} />}
                    {isScheduled ? "Schedule Campaign" : "Launch Campaign"}
                  </>
                )}
              </button>
              <Link href="/campaigns" className="btn-secondary">
                Cancel
              </Link>
            </div>
          </form>
        </div>

        {/* Right side: Live WhatsApp Preview */}
        <div style={{ width: "380px", flexShrink: 0, position: "sticky", top: "24px" }}>
          <div style={{ background: "#e5ddd5", borderRadius: "16px", overflow: "hidden", boxShadow: "var(--shadow-sm)", border: "1px solid var(--line-strong)" }}>
            {/* Header */}
            <div style={{ background: "#075e54", padding: "14px 16px", color: "white", display: "flex", alignItems: "center", gap: "10px" }}>
              <div style={{ width: "32px", height: "32px", borderRadius: "50%", background: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <ImageIcon size={18} color="#075e54" />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: "600", fontSize: "14.5px" }}>WhatsApp Preview</div>
                <div style={{ fontSize: "12px", opacity: 0.85, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {linked ? linked.display_phone_number : selectedTemplate ? selectedTemplate.name : "Select a template"}
                </div>
              </div>
              <span style={{ fontSize: "11.5px", padding: "3px 7px", background: "rgba(255,255,255,0.2)", borderRadius: "4px", fontWeight: "600" }}>
                Preview
              </span>
            </div>

            {/* Chat Wallpaper Area */}
            <div style={{ padding: "18px 14px", backgroundColor: "#efeae2", backgroundImage: "radial-gradient(rgba(0,0,0,0.04) 1px, transparent 1px)", backgroundSize: "16px 16px", minHeight: "360px" }}>
              {linked ? (
                <div style={{ background: "white", borderRadius: "10px", borderTopLeftRadius: "2px", padding: "12px", boxShadow: "var(--shadow-sm)", maxWidth: "96%", fontSize: "14px", lineHeight: 1.45, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                  {previewMediaUrl && (mediaFile?.type?.startsWith("video/")
                    ? <video src={previewMediaUrl} controls style={{ width: "100%", borderRadius: "6px", marginBottom: "8px" }} />
                    : <img src={previewMediaUrl} alt="" style={{ width: "100%", maxHeight: "300px", objectFit: "contain", borderRadius: "6px", marginBottom: "8px" }} />)}
                  {messageText.trim()
                    ? <RichText text={messageText.replace(/\{\{\s*(name|1)\s*\}\}/gi, "Asha").replace(/\{\{\s*(city|2)\s*\}\}/gi, "Indore")} />
                    : <span style={{ color: "var(--ink-3)" }}>Your message shows here as you type.</span>}
                </div>
              ) : selectedTemplate ? (
                <div style={{ background: "white", borderRadius: "10px", padding: "12px", boxShadow: "var(--shadow-sm)", maxWidth: "96%", borderTopLeftRadius: "2px" }}>
                  {/* Header Image / Media */}
                  {requiresMediaHeader && (
                    <div style={{ width: "100%", background: "var(--ink)", borderRadius: "6px", marginBottom: "8px", overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center" }}>
                      {previewMediaUrl ? (
                        requiredMediaFormat === "VIDEO" || selectedGalleryMedia?.resource_type === "video" || mediaFile?.type?.startsWith("video/") ? (
                          <video
                            src={previewMediaUrl}
                            controls
                            playsInline
                            style={{ width: "100%", maxHeight: "280px", display: "block", borderRadius: "6px" }}
                          />
                        ) : (
                          <img
                            src={previewMediaUrl}
                            alt="Header Preview"
                            style={{ width: "100%", height: "auto", maxHeight: "320px", objectFit: "contain", display: "block", borderRadius: "6px" }}
                          />
                        )
                      ) : (
                        <div style={{ padding: "28px 0", display: "flex", flexDirection: "column", alignItems: "center", gap: "6px", color: "var(--ink-3)" }}>
                          {requiredMediaFormat === "VIDEO" ? <Video size={28} /> : <ImageIcon size={28} />}
                          <span style={{ fontSize: "12px" }}>Attach or select {requiredMediaFormat.toLowerCase()}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Template Body */}
                  {bodyComponent && (
                    <div style={{ fontSize: "14px", color: "var(--ink)", whiteSpace: "pre-wrap", lineHeight: "1.45" }}>
                      {previewBodyText}
                    </div>
                  )}

                  {/* Footer */}
                  {footerComponent && (
                    <div style={{ fontSize: "12px", color: "var(--ink-3)", marginTop: "6px" }}>
                      {footerComponent.text}
                    </div>
                  )}

                  {/* Message Time & Double Checkmark */}
                  <div style={{ fontSize: "12px", color: "var(--ink-3)", textAlign: "right", marginTop: "4px", display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "3px" }}>
                    <span>12:00 PM</span>
                    <span style={{ color: "#53bdeb" }}>✓✓</span>
                  </div>

                  {/* Buttons */}
                  {buttonsComponent?.buttons && buttonsComponent.buttons.length > 0 && (
                    <div style={{ borderTop: "1px solid var(--sunken)", marginTop: "8px", paddingTop: "6px", display: "flex", flexDirection: "column", gap: "4px" }}>
                      {buttonsComponent.buttons.map((btn, idx) => (
                        <div key={idx} style={{ padding: "8px 10px", textAlign: "center", color: "#00a884", fontSize: "13.5px", fontWeight: "500", background: "var(--canvas)", borderRadius: "6px" }}>
                          {btn.type === "URL" ? "" : btn.type === "PHONE_NUMBER" ? "" : "↩"}
                          {btn.text}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "300px", color: "var(--ink-3)", textAlign: "center", background: "rgba(255,255,255,0.75)", borderRadius: "12px", padding: "20px" }}>
                  <ImageIcon size={36} style={{ opacity: 0.4, marginBottom: "8px" }} />
                  <span style={{ fontSize: "13.5px", fontWeight: "600" }}>No Template Selected</span>
                  <span style={{ fontSize: "12px", color: "var(--ink-3)", marginTop: "2px" }}>Choose a template on the left to see live WhatsApp preview</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <MediaPickerModal
        isOpen={isMediaPickerOpen}
        onClose={() => setIsMediaPickerOpen(false)}
        onSelect={(asset) => {
          setSelectedGalleryMedia(asset);
          setMediaFile(null);
        }}
        mediaType={requiredMediaFormat ? requiredMediaFormat.toLowerCase() : "image"}
        title={`Select ${requiredMediaFormat ? requiredMediaFormat.charAt(0) + requiredMediaFormat.slice(1).toLowerCase() : "Media"} from Gallery`}
      />
    </div>
  );
}
