"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { Plus, Megaphone, Trash2, Zap, Filter, Play, Pause } from "lucide-react";
import api, { deleteCampaign, lastSeen, load } from "../lib/api";
import { getSocket } from "../lib/socket";
import { format } from "date-fns";
import { useToast } from "../components/ToastProvider";
import DeleteDialog from "../components/DeleteDialog";
import LoadError from "../components/LoadError";
import CampaignTotals from "../components/CampaignTotals";
import RepliesLink from "../components/RepliesLink";
import ResumeModal from "../components/ResumeModal";
import { isMessageForWorkspace } from "../lib/session";

export default function CampaignsPage() {
  const { showSuccess, showError } = useToast();
  const [deleting, setDeleting] = useState(null); // what the delete dialog asks about
  const [resumingTarget, setResumingTarget] = useState(null); // { campaign, remaining, defaultBatch, defaultSendNow }
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const latest = useRef(0);
  const [liveEvent, setLiveEvent] = useState(null);

  // Master Admin client filtering
  const [isMasterAdmin, setIsMasterAdmin] = useState(false);
  const [adminClients, setAdminClients] = useState([]);
  const [selectedClientId, setSelectedClientId] = useState("all");

  useEffect(() => {
    try {
      const role = localStorage.getItem("user_role");
      const userStr = localStorage.getItem("user");
      const user = userStr ? JSON.parse(userStr) : null;
      const isMaster =
        role === "master_admin" ||
        user?.role === "master_admin" ||
        user?.username?.toLowerCase() === "piyushassudani";
      setIsMasterAdmin(isMaster);
      if (isMaster) {
        api
          .get("/api/billing/admin/clients")
          .then((res) => setAdminClients(res.data?.clients || []))
          .catch(() => {});
      }
    } catch (e) {}
  }, []);

  const fetchCampaigns = async (isSilent = false) => {
    const request = ++latest.current;
    try {
      const params = {};
      if (selectedClientId && selectedClientId !== "all") {
        params.client_id = selectedClientId;
      }
      const saved = isSilent ? null : lastSeen("/api/campaigns", params);
      if (!isSilent) {
        setCampaigns(saved || []);
        setLoading(!saved);
      }
      const res = await load("/api/campaigns", params);
      if (request !== latest.current) return; // another client was picked meanwhile
      setCampaigns(res.data || []);
      setLoadError("");
    } catch (err) {
      if (request === latest.current && (!isSilent || !lastSeen("/api/campaigns", selectedClientId === "all" ? {} : { client_id: selectedClientId }))) setLoadError(err.response?.data?.error || "Campaigns did not load.");
    } finally {
      if (request === latest.current) setLoading(false);
    }
  };

  const [actionLoadingId, setActionLoadingId] = useState(null);
  const [resumeBatchSizes, setResumeBatchSizes] = useState({});

  const handlePause = async (campaignId) => {
    try {
      setActionLoadingId(campaignId);
      const res = await api.post(`/api/campaigns/${campaignId}/pause`);
      showSuccess(res.data?.message || "Campaign paused.");
      setCampaigns((prev) =>
        prev.map((c) =>
          String(c.id) === String(campaignId)
            ? { ...c, status: "paused", is_running: false }
            : c
        )
      );
    } catch (err) {
      showError(err.response?.data?.error || "Failed to pause campaign.");
    } finally {
      setActionLoadingId(null);
    }
  };

  const openResumeModal = (campaign) => {
    const remaining = Number(campaign.remaining_count ?? (Number(campaign.total_recipients) - Number(campaign.total_messages)));
    setResumingTarget({
      campaign,
      remaining,
      defaultBatch: resumeBatchSizes[campaign.id] || "",
      defaultSendNow: campaign.status === "scheduled",
    });
  };

  const handleResume = async (campaignId, payload) => {
    try {
      setActionLoadingId(campaignId);
      const res = await api.post(`/api/campaigns/${campaignId}/resume`, payload);
      showSuccess(res.data?.message || "Campaign resumed!");
      setCampaigns((prev) =>
        prev.map((c) =>
          String(c.id) === String(campaignId)
            ? { ...c, status: "in_progress", is_running: true }
            : c
        )
      );
      fetchCampaigns(true);
    } catch (err) {
      showError(err.response?.data?.error || "Failed to resume campaign.");
      throw err;
    } finally {
      setActionLoadingId(null);
    }
  };

  useEffect(() => {
    fetchCampaigns(false);
  }, [selectedClientId]);

  const lastSyncRef = useRef(0);
  const syncTimer = useRef(null);
  const throttledSync = useCallback(() => {
    if (syncTimer.current) return;
    // The last change is always picked up, even when many arrive together
    syncTimer.current = setTimeout(() => {
      syncTimer.current = null;
      lastSyncRef.current = Date.now();
      fetchCampaigns(true);
    }, Math.max(400, 4000 - (Date.now() - lastSyncRef.current)));
  }, [selectedClientId]);
  useEffect(() => () => { clearTimeout(syncTimer.current); syncTimer.current = null; }, [throttledSync]);

  // Real-time socket updates for campaigns list
  useEffect(() => {
    const socket = getSocket();

    const handleCampaignProgress = (data) => {
      if (data?.campaignId) {
        // The numbers come from the refresh below, all together, so they always add up
        setLiveEvent(`Campaign active: ${data.phone || "recipient"}`);
        setTimeout(() => setLiveEvent(null), 3000);
      }
      throttledSync();
    };

    const handleMessageStatus = (data) => {
      throttledSync();
    };

    const handleCampaignStatusChanged = (data) => {
      if (data?.campaignId) {
        setCampaigns((prev) =>
          prev.map((c) =>
            String(c.id) === String(data.campaignId)
              ? { ...c, status: data.status, is_running: data.status === "in_progress", scheduled_at: data.scheduled_at || c.scheduled_at }
              : c
          )
        );
        if (data.status === "scheduled" && data.message) showSuccess(data.message);
        if (data.status === "paused" && data.message) {
          if (data.reason === "batch_complete") {
            showSuccess(data.message);
          } else if (data.reason && data.reason !== "manual") {
            showError(data.message);
          }
        }
      }
      throttledSync();
    };

    // A new customer message may be a reply to one of these campaigns
    let replyTimer = null;
    const handleReply = (msg) => {
      if (msg.direction !== "inbound" || !isMessageForWorkspace(msg)) return;
      replyTimer = replyTimer || setTimeout(() => { replyTimer = null; fetchCampaigns(true); }, 1500);
    };

    socket.on("new_message", handleReply);
    socket.on("campaign_progress", handleCampaignProgress);
    socket.on("message_status", handleMessageStatus);
    socket.on("campaign_status_changed", handleCampaignStatusChanged);

    return () => {
      clearTimeout(replyTimer);
      socket.off("new_message", handleReply);
      socket.off("campaign_progress", handleCampaignProgress);
      socket.off("message_status", handleMessageStatus);
      socket.off("campaign_status_changed", handleCampaignStatusChanged);
    };
  }, [selectedClientId, throttledSync]);

  // The "Try failed again" button appears by itself when the 24 hours are over
  const nextTry = campaigns.reduce((first, c) => {
    const at = Number(c.waiting_count) > 0 && c.waiting_until ? new Date(c.waiting_until).getTime() : 0;
    return at && (!first || at < first) ? at : first;
  }, 0);
  useEffect(() => {
    if (!nextTry) return;
    const timer = setTimeout(() => fetchCampaigns(true), Math.max(nextTry - Date.now() + 2000, 15000));
    return () => clearTimeout(timer);
  }, [nextTry, selectedClientId]);

  const handleDelete = (campaign) =>
    setDeleting({
      title: `Delete the campaign ${campaign.name}?`,
      text: "The campaign and its report are removed. Chats with these customers stay.",
      action: "Delete campaign",
      backup: { type: "campaign", id: campaign.id, name: campaign.name },
      run: async () => {
        await deleteCampaign(campaign.id);
        setCampaigns((prev) => prev.filter((c) => c.id !== campaign.id));
        showSuccess("Campaign deleted.");
      },
    });

  return (
    <div className="page-container">
      <div
        className="page-header"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <h1 className="page-title" style={{ margin: 0 }}>Campaigns</h1>
          </div>
          <p style={{ color: "var(--text-secondary)", fontSize: "14.5px", marginTop: "4px" }}>
            Who got your message, who read it, and what is still to send.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          {/* Master Admin Client-Wise Selector */}
          {isMasterAdmin && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                background: "#fff",
                border: "1px solid var(--line-strong)",
                borderRadius: "8px",
                padding: "6px 12px",
                boxShadow: "var(--shadow-sm)",
              }}
            >
              <Filter size={15} color="var(--ink-3)" />
              <span style={{ fontSize: "12.5px", fontWeight: 600, color: "var(--ink-3)" }}>Client:</span>
              <select
                value={selectedClientId}
                onChange={(e) => setSelectedClientId(e.target.value)}
                style={{
                  border: "none",
                  outline: "none",
                  fontSize: "13.5px",
                  fontWeight: 600,
                  color: "var(--ink)",
                  background: "transparent",
                  cursor: "pointer",
                }}
              >
                <option value="all">All clients</option>
                {adminClients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.username}
                  </option>
                ))}
              </select>
            </div>
          )}

          <Link href="/campaigns/new" className="btn-primary">
            <Plus size={18} />
            New campaign
          </Link>
        </div>
      </div>

      {liveEvent && (
        <div
          style={{
            marginBottom: "16px",
            padding: "8px 14px",
            background: "var(--royal-soft)",
            border: "1px solid var(--royal-line)",
            borderRadius: "8px",
            display: "flex",
            alignItems: "center",
            gap: "8px",
            fontSize: "13.5px",
            color: "var(--royal)",
          }}
        >
          <Zap size={15} color="var(--royal)" />
          <span>{liveEvent}</span>
        </div>
      )}

      <div className="page-content">
        {loadError && <LoadError text={loadError} onRetry={() => fetchCampaigns(false)} />}
        {loadError && campaigns.length === 0 ? null : loading && campaigns.length === 0 ? (
          <div className="loading-container">
            <div className="loading-spinner" />
          </div>
        ) : campaigns.length === 0 ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              padding: "80px 20px",
              textAlign: "center",
              color: "var(--text-secondary)",
            }}
          >
            <div
              style={{
                width: "72px",
                height: "72px",
                background: "var(--bg-tertiary)",
                borderRadius: "50%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: "16px",
                color: "var(--accent)",
              }}
            >
              <Megaphone size={32} />
            </div>
            <h2
              style={{
                fontSize: "20px",
                fontWeight: "600",
                color: "var(--text-primary)",
                marginBottom: "8px",
              }}
            >
              No campaigns yet
            </h2>
            <p style={{ fontSize: "14.5px", maxWidth: "400px", lineHeight: 1.6 }}>
              {selectedClientId !== "all"
                ? "This client has not created any broadcast campaigns yet."
                : "Pick an approved template and a contact list to send your first one."}
            </p>
            <Link href="/campaigns/new" className="btn-primary" style={{ marginTop: "24px" }}>
              <Plus size={18} />
              Create campaign
            </Link>
          </div>
        ) : (
          <div className="campaign-grid">
            {campaigns.map((campaign) => (
              <div
                key={campaign.id}
                className="ui-card"
                style={{ display: "flex", flexDirection: "column" }}
              >
                <div className="ui-card-header">
                  <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    <h3 className="ui-card-title">{campaign.name}</h3>
                    {isMasterAdmin && (
                      <span
                        style={{
                          fontSize: "12px",
                          padding: "2px 8px",
                          borderRadius: "10px",
                          background: "var(--royal-soft)",
                          color: "var(--royal)",
                          fontWeight: 700,
                          width: "fit-content",
                        }}
                      >
                        {campaign.client_username || "Master admin"}
                      </span>
                    )}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    {(campaign.status === "in_progress" || campaign.is_running) && (
                      <span
                        style={{
                          fontSize: "12px",
                          padding: "3px 8px",
                          borderRadius: "10px",
                          background: "var(--green-soft)",
                          color: "var(--green)",
                          fontWeight: 700,
                          border: "1px solid var(--green-line)",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "5px",
                          whiteSpace: "nowrap",
                        }}
                      >
                        <span style={{ width: "6px", height: "6px", borderRadius: "50%", background: "var(--green)", boxShadow: "none" }} />
                        Sending
                      </span>
                    )}
                    {campaign.status === "paused" && (
                      <span
                        style={{
                          fontSize: "12px",
                          padding: "3px 8px",
                          borderRadius: "10px",
                          background: "var(--gold-soft)",
                          color: "var(--gold)",
                          fontWeight: 700,
                          border: "1px solid var(--gold-line)",
                          whiteSpace: "nowrap",
                        }}
                      >
                        Paused
                      </span>
                    )}
                    {campaign.status === "completed" && !campaign.is_running && <span className="done-badge">Finished</span>}
                    {campaign.status === "scheduled" && (
                      <span
                        style={{
                          fontSize: "12px",
                          padding: "2px 8px",
                          borderRadius: "10px",
                          background: "var(--plum-soft)",
                          color: "var(--plum)",
                          fontWeight: 700,
                          border: "1px solid var(--plum-line)",
                          whiteSpace: "nowrap",
                        }}
                      >
                        Scheduled
                      </span>
                    )}
                    <button
                      onClick={() => handleDelete(campaign)}
                      style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-muted)" }}
                      title="Delete Campaign"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>

                <div className="ui-card-subtitle" style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <Megaphone size={16} />
                  <span style={{ fontWeight: 500, color: "var(--text-primary)" }}>{campaign.message_text != null ? "WhatsApp Web message" : campaign.template_name}</span>
                  <span style={{ marginLeft: "auto", whiteSpace: "nowrap" }}>
                    {campaign.created_at ? format(new Date(campaign.created_at), "d MMM yyyy") : ""}
                  </span>
                </div>

                {campaign.status === "scheduled" && campaign.scheduled_at && (
                  <div
                    style={{
                      marginTop: "8px",
                      padding: "6px 10px",
                      background: "var(--plum-soft)",
                      borderRadius: "8px",
                      fontSize: "12.5px",
                      color: "var(--plum)",
                      fontWeight: 600,
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                    }}
                  >
                    <span>{Number(campaign.total_messages) > 0 ? "Continues on" : "Goes out on"}</span>
                    <span>{format(new Date(campaign.scheduled_at), "d MMM yyyy, h:mm a")}</span>
                  </div>
                )}

                <CampaignTotals campaign={campaign} />

                {campaign.eta_label && Number(campaign.remaining_count) > 0 && (
                  <div
                    style={{
                      marginTop: "10px",
                      padding: "8px 11px",
                      borderRadius: "8px",
                      background: "var(--sunken)",
                      border: "1px solid var(--line)",
                      fontSize: "12.5px",
                      color: "var(--ink-2)",
                      lineHeight: 1.45,
                    }}
                  >
                    <div style={{ fontWeight: 600, color: "var(--ink)" }}>
                      Est. finish: {campaign.eta_label}
                      {campaign.eta_finish_at && ` (${format(new Date(campaign.eta_finish_at), "d MMM, h:mm a")})`}
                    </div>
                    {(campaign.is_running || campaign.status === "in_progress") && (
                      <div style={{ fontSize: "11.5px", color: "var(--text-muted)", marginTop: "2px" }}>
                        Runs on the server — safe to close this tab or shut down your computer.
                      </div>
                    )}
                  </div>
                )}

                {campaign.status !== "scheduled" && <RepliesLink campaign={campaign} />}

                <div
                  style={{
                    marginTop: "20px",
                    paddingTop: "14px",
                    borderTop: "1px solid var(--border-color)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "10px",
                    flexWrap: "wrap",
                  }}
                >
                  <Link
                    href={`/campaigns/${campaign.id}`}
                    style={{
                      color: "var(--accent)",
                      fontWeight: 600,
                      fontSize: "13.5px",
                      textDecoration: "none",
                      whiteSpace: "nowrap",
                    }}
                  >
                    View report
                  </Link>

                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    {/* When actively sending in progress: direct Pause button */}
                    {(campaign.status === "in_progress" || campaign.is_running) && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          handlePause(campaign.id);
                        }}
                        disabled={actionLoadingId === campaign.id}
                        title="Pause this campaign"
                        style={{
                          padding: "5px 12px",
                          background: "var(--gold-soft)",
                          color: "var(--gold)",
                          border: "1px solid var(--gold-line)",
                          borderRadius: "6px",
                          fontSize: "12.5px",
                          fontWeight: 600,
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "5px",
                          whiteSpace: "nowrap",
                        }}
                      >
                        <Pause size={13} />
                        <span>{actionLoadingId === campaign.id ? "Pausing..." : "Pause"}</span>
                      </button>
                    )}

                    {/* When NOT actively running and has remaining unsent/retryable recipients: show batch input + Resume button */}
                    {!campaign.is_running && campaign.status !== "in_progress" && Number(campaign.remaining_count ?? (Number(campaign.total_recipients) - Number(campaign.total_messages))) > 0 && (
                      <div style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                        <input
                          type="number"
                          min="1"
                          placeholder="Batch"
                          title="Optional batch size to send now (blank = all remaining)"
                          value={resumeBatchSizes[campaign.id] || ""}
                          onChange={(e) =>
                            setResumeBatchSizes((prev) => ({ ...prev, [campaign.id]: e.target.value }))
                          }
                          style={{
                            width: "64px",
                            padding: "4px 6px",
                            fontSize: "12.5px",
                            borderRadius: "6px",
                            border: "1px solid var(--border-color)",
                            background: "var(--bg-primary)",
                            color: "var(--text-primary)",
                          }}
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            openResumeModal(campaign);
                          }}
                          disabled={actionLoadingId === campaign.id}
                          title="Choose WhatsApp Web or Meta API to resume sending"
                          style={{
                            padding: "5px 12px",
                            background: "var(--royal)",
                            color: "#ffffff",
                            border: "none",
                            borderRadius: "6px",
                            fontSize: "12.5px",
                            fontWeight: 600,
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "5px",
                            whiteSpace: "nowrap",
                            boxShadow: "var(--shadow-sm)",
                          }}
                        >
                          <Play size={12} fill="#ffffff" />
                          <span>
                            {actionLoadingId === campaign.id
                              ? "Resuming..."
                              : `${campaign.status === "scheduled" ? "Send now" : Number(campaign.never_attempted_count) === 0 ? "Try failed again" : "Resume"} (${Number(campaign.remaining_count ?? (Number(campaign.total_recipients) - Number(campaign.total_messages)))})`}
                          </span>
                        </button>
                      </div>
                    )}

                    {Number(campaign.total_failed) > 0 && (
                      <Link
                        href={`/campaigns/${campaign.id}`}
                        style={{
                          padding: "5px 10px",
                          background: "var(--red-soft)",
                          color: "var(--red)",
                          borderRadius: "6px",
                          fontSize: "12.5px",
                          fontWeight: 600,
                          textDecoration: "none",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          whiteSpace: "nowrap",
                        }}
                      >
                        <span>See {campaign.total_failed} failed</span>
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      {deleting && <DeleteDialog {...deleting} onClose={() => setDeleting(null)} />}
      {resumingTarget && (
        <ResumeModal
          campaign={resumingTarget.campaign}
          remainingCount={resumingTarget.remaining}
          defaultBatchSize={resumingTarget.defaultBatch}
          defaultSendNow={resumingTarget.defaultSendNow}
          onSubmit={(payload) => handleResume(resumingTarget.campaign.id, payload)}
          onClose={() => setResumingTarget(null)}
        />
      )}
    </div>
  );
}
