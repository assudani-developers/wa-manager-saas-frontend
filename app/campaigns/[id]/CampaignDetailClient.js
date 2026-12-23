"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Users,
  CheckCircle2,
  XCircle,
  Clock,
  Filter,
  Activity,
  MessageSquare,
  Image as ImageIcon,
  Download,
  RotateCw,
  AlertTriangle,
  ShieldAlert,
  Zap,
  HelpCircle,
  ChevronDown,
  Play,
  Pause
} from "lucide-react";
import api, { lastSeen, load, normalizeMediaUrl } from "../../lib/api";
import { deliveryReason } from "../../lib/errors";
import LoadError from "../../components/LoadError";
import { getSocket } from "../../lib/socket";
import { format } from "date-fns";
import { useToast } from "../../components/ToastProvider";
import RepliesLink from "../../components/RepliesLink";
import SendRounds from "../../components/SendRounds";
import ResumeModal from "../../components/ResumeModal";
import { isMessageForWorkspace } from "../../lib/session";

export default function CampaignDetailPage() {
  const { id } = useParams();
  const { showSuccess, showError } = useToast();

  const [campaign, setCampaign] = useState(null);
  const [recipients, setRecipients] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState("overview"); // overview, messages, analytics
  const [filter, setFilter] = useState("all");
  const [shown, setShown] = useState(100); // long reports open faster when only the first part is drawn

  const [isAdmin, setIsAdmin] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryingId, setRetryingId] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [showRetryMenu, setShowRetryMenu] = useState(false);

  // Check admin privileges for Excel Export
  useEffect(() => {
    try {
      const role = localStorage.getItem("user_role");
      const userStr = localStorage.getItem("user");
      const user = userStr ? JSON.parse(userStr) : null;
      const isMaster = role === "master_admin" || user?.role === "master_admin" || user?.username?.toLowerCase() === "piyushassudani";
      const admin = isMaster || role === "admin" || user?.role === "admin";
      setIsAdmin(admin);
    } catch (e) {}
  }, []);

  const fetchData = useCallback(async (isSilent = false) => {
    try {
      const [url, peopleUrl] = [`/api/campaigns/${id}`, `/api/campaigns/${id}/recipients`];
      if (!isSilent) {
        const saved = [lastSeen(url), lastSeen(peopleUrl)];
        if (saved[0] && saved[1]) {
          setCampaign(saved[0]);
          setRecipients(saved[1]);
        }
        setLoading(!(saved[0] && saved[1]));
        setError(null);
      }
      const [campRes, recRes] = await Promise.all([load(url), load(peopleUrl)]);
      setCampaign(campRes.data);
      setRecipients(recRes.data || []);
    } catch (err) {
      if (!isSilent) setError(err.response?.data?.error || "This campaign did not load.");
    } finally {
      if (!isSilent) setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (id) fetchData(false);
  }, [id, fetchData]);

  // "Try failed again" appears by itself when the 24 hours are over
  const nextTry = Number(campaign?.waiting_count) > 0 && campaign.waiting_until ? new Date(campaign.waiting_until).getTime() : 0;
  useEffect(() => {
    if (!nextTry) return;
    const timer = setTimeout(() => fetchData(true), Math.max(nextTry - Date.now() + 2000, 15000));
    return () => clearTimeout(timer);
  }, [nextTry, fetchData]);

  // Only the message preview needs the templates, so the numbers do not wait for Meta
  useEffect(() => {
    let current = true;
    const saved = lastSeen("/api/templates");
    if (saved) setTemplates(saved);
    load("/api/templates").then((res) => current && setTemplates(res.data || [])).catch(() => {});
    return () => {
      current = false;
    };
  }, []);

  // Real-time Socket.io updates for live campaign progress & delivery status
  const lastSyncTime = useRef(0);

  useEffect(() => {
    if (!id) return;
    const socket = getSocket();

    // The last change is always picked up, even when many arrive together
    let syncTimer = null;
    const throttledDataFetch = () => {
      syncTimer = syncTimer || setTimeout(() => {
        syncTimer = null;
        lastSyncTime.current = Date.now();
        fetchData(true);
      }, Math.max(400, 5000 - (Date.now() - lastSyncTime.current)));
    };

    const handleCampaignUpdate = (data) => {
      if (!data?.campaignId || String(data.campaignId) === String(id)) {
        if (data?.phone) {
          setRecipients((prev) =>
            prev.map((r) => {
              if (r.phone_number === data.phone || r.phone_number === `+${data.phone}`) {
                return {
                  ...r,
                  status: data.success ? "sent" : "failed",
                  error_message: data.error || null,
                };
              }
              return r;
            })
          );
        }
        throttledDataFetch();
      }
    };

    const handleMessageStatus = (data) => {
      if (data?.meta_message_id || data?.recipient) {
        setRecipients((prev) =>
          prev.map((r) => {
            if (
              (data.meta_message_id && r.meta_message_id === data.meta_message_id) ||
              (String(data.campaign_id) === String(id) && data.recipient && (r.phone_number === data.recipient || r.phone_number === `+${data.recipient}`))
            ) {
              return { ...r, status: data.status, error_message: data.status === "failed" ? data.error_message || r.error_message : null };
            }
            return r;
          })
        );
      }
      throttledDataFetch();
    };

    const handleCampaignStatusChanged = (data) => {
      if (String(data?.campaignId) === String(id)) {
        setCampaign((prev) => (prev ? { ...prev, status: data.status, is_running: data.status === "in_progress" } : prev));
        if (data.status === "paused" && data.message) {
          if (data.reason === "batch_complete") {
            showSuccess(data.message);
          } else if (data.reason && data.reason !== "manual") {
            showError(data.message);
          }
        }
        throttledDataFetch();
      }
    };

    // A new customer message may be a reply to this campaign
    let replyTimer = null;
    const handleReply = (msg) => {
      if (msg.direction !== "inbound" || !isMessageForWorkspace(msg)) return;
      replyTimer = replyTimer || setTimeout(() => { replyTimer = null; fetchData(true); }, 1500);
    };

    socket.on("new_message", handleReply);
    socket.on("campaign_progress", handleCampaignUpdate);
    socket.on("message_status", handleMessageStatus);
    socket.on("campaign_status_changed", handleCampaignStatusChanged);

    return () => {
      clearTimeout(replyTimer);
      clearTimeout(syncTimer);
      socket.off("new_message", handleReply);
      socket.off("campaign_progress", handleCampaignUpdate);
      socket.off("message_status", handleMessageStatus);
      socket.off("campaign_status_changed", handleCampaignStatusChanged);
    };
  }, [id, fetchData]);

  const isLinked = campaign?.message_text != null; // sent from a WhatsApp Web number with the client's own words
  const template = templates?.find((t) => t.name === campaign?.template_name);
  const header = template?.components?.find((c) => c.type === "HEADER");
  const body = template?.components?.find((c) => c.type === "BODY");
  const footer = template?.components?.find((c) => c.type === "FOOTER");
  const buttonsComp = template?.components?.find((c) => c.type === "BUTTONS");

  const campaignMediaUrl = campaign?.media_url
    ? normalizeMediaUrl(campaign.media_url)
    : header?.example?.header_handle?.[0]?.startsWith("http")
    ? header.example.header_handle[0]
    : null;

  const getDerivedStatus = (status, errorMessage) => {
    const s = status?.toLowerCase() || "unknown";
    if (s === "failed") {
      const err = (errorMessage || "").toLowerCase();
      if (/^not confirmed|^read e|^write e|socket hang up|econnreset|^timeout of/.test(err)) return "unconfirmed";
      if (err.includes("undeliverable") || err.includes("not on whatsapp") || err.includes("131026")) {
        return "not-on-whatsapp";
      }
      if (
        err.includes("ecosystem") ||
        err.includes("spam") ||
        err.includes("re-engagement") ||
        err.includes("131047") ||
        err.includes("131049") ||
        err.includes("frequency")
      ) {
        return "spam-filtered";
      }
      if (
        err.includes("rate limit") ||
        err.includes("throughput") ||
        err.includes("130429") ||
        err.includes("131048") ||
        err.includes("tier")
      ) {
        return "rate-limit";
      }
      if (
        err.includes("header") ||
        err.includes("parameter") ||
        err.includes("template") ||
        err.includes("132000") ||
        err.includes("132001")
      ) {
        return "template-mismatch";
      }
      return "other-failed";
    }
    return s;
  };

  // Detailed categories breakdown counts
  const categoryCounts = useMemo(() => {
    const counts = {
      all: recipients.length,
      sent: 0,
      delivered: 0,
      read: 0,
      failed: 0,
      "not-on-whatsapp": 0,
      "spam-filtered": 0,
      "rate-limit": 0,
      "template-mismatch": 0,
      unconfirmed: 0,
      "other-failed": 0,
    };

    recipients.forEach((r) => {
      const derived = getDerivedStatus(r.status, r.error_message);
      if (r.status === "read") {
        counts.read++;
        counts.delivered++;
        counts.sent++;
      } else if (r.status === "delivered") {
        counts.delivered++;
        counts.sent++;
      } else if (r.status === "sent") {
        counts.sent++;
      } else if (r.status === "failed") {
        counts.failed++;
        if (counts[derived] !== undefined) {
          counts[derived]++;
        } else {
          counts["other-failed"]++;
        }
      }
    });

    return counts;
  }, [recipients]);

  const totalContacts = categoryCounts.all;
  const readCount = categoryCounts.read;
  const deliveredCount = categoryCounts.delivered;
  const sentCount = categoryCounts.sent;
  const failedCount = categoryCounts.failed;
  const retryNow = Number(campaign?.retryable_failed_count || 0); // failed people who may be messaged again right now
  const repliedCount = Number(campaign?.reply_count || 0);

  const engagementRate = deliveredCount > 0 ? ((readCount / deliveredCount) * 100).toFixed(1) : "0.0";
  const deliveryRate = totalContacts > 0 ? ((deliveredCount / totalContacts) * 100).toFixed(1) : "0.0";

  const getStatusBadge = (status, errorMessage) => {
    const derivedStatus = getDerivedStatus(status, errorMessage);
    const resolvedErr = errorMessage || undefined; // WhatsApp's own words, for support

    switch (derivedStatus) {
      case "read":
        return (
          <span style={{ color: "#34B7F1", display: "inline-flex", alignItems: "center", gap: "5px", fontWeight: "600" }}>
            <CheckCircle2 size={14} /> Read
          </span>
        );
      case "delivered":
        return (
          <span style={{ color: "var(--status-delivered, var(--green))", display: "inline-flex", alignItems: "center", gap: "5px", fontWeight: "600" }}>
            <CheckCircle2 size={14} /> Delivered
          </span>
        );
      case "sent":
        return (
          <span style={{ color: "var(--plum)", display: "inline-flex", alignItems: "center", gap: "5px", fontWeight: "600" }}>
            <Clock size={14} /> Sent
          </span>
        );
      case "not-on-whatsapp":
        return (
          <span
            style={{ color: "var(--red)", background: "var(--red-soft)", padding: "3px 8px", borderRadius: "6px", display: "inline-flex", alignItems: "center", gap: "5px", fontWeight: "600", fontSize: "12.5px" }}
            title={resolvedErr}
          >
            <XCircle size={14} /> Not on WA
          </span>
        );
      case "unconfirmed":
        return (
          <span style={{ color: "var(--ink-2)", background: "var(--sunken)", padding: "3px 8px", borderRadius: "6px", display: "inline-flex", alignItems: "center", gap: "5px", fontWeight: "600", fontSize: "12.5px" }} title={resolvedErr}>
            <HelpCircle size={14} /> Not confirmed
          </span>
        );
      case "spam-filtered":
        return (
          <span
            style={{ color: "var(--red)", background: "var(--red-soft)", padding: "3px 8px", borderRadius: "6px", display: "inline-flex", alignItems: "center", gap: "5px", fontWeight: "600", fontSize: "12.5px" }}
            title={resolvedErr}
          >
            <ShieldAlert size={14} /> WhatsApp limit
          </span>
        );
      case "rate-limit":
        return (
          <span
            style={{ color: "var(--gold)", background: "var(--gold-soft)", padding: "3px 8px", borderRadius: "6px", display: "inline-flex", alignItems: "center", gap: "5px", fontWeight: "600", fontSize: "12.5px" }}
            title={resolvedErr}
          >
            <Zap size={14} /> Too fast
          </span>
        );
      case "template-mismatch":
        return (
          <span
            style={{ color: "var(--gold)", background: "var(--gold-soft)", padding: "3px 8px", borderRadius: "6px", display: "inline-flex", alignItems: "center", gap: "5px", fontWeight: "600", fontSize: "12.5px" }}
            title={resolvedErr}
          >
            <AlertTriangle size={14} /> Template problem
          </span>
        );
      case "other-failed":
      case "failed":
        return (
          <span
            style={{ color: "var(--red)", background: "var(--red-soft)", padding: "3px 8px", borderRadius: "6px", display: "inline-flex", alignItems: "center", gap: "5px", fontWeight: "600", fontSize: "12.5px" }}
            title={resolvedErr}
          >
            <XCircle size={14} /> Failed
          </span>
        );
      default:
        return (
          <span style={{ color: "var(--text-muted)", display: "inline-flex", alignItems: "center", gap: "5px", textTransform: "capitalize" }}>
            <Clock size={14} /> {status}
          </span>
        );
    }
  };

  const filteredRecipients = useMemo(() => {
    if (filter === "all") return recipients;
    if (filter === "failed") return recipients.filter((r) => r.status === "failed");
    if (filter === "replied") return recipients.filter((r) => r.replied_at);
    // A read message was also delivered and sent, so these lists match their counts
    if (filter === "delivered") return recipients.filter((r) => ["delivered", "read"].includes(r.status));
    if (filter === "sent") return recipients.filter((r) => ["sent", "delivered", "read"].includes(r.status));
    return recipients.filter((r) => getDerivedStatus(r.status, r.error_message) === filter);
  }, [recipients, filter]);

  // Handle Retry / Resend API
  const handleRetry = async (categoryOption = "all", singleMessageId = null) => {
    try {
      setShowRetryMenu(false);
      if (singleMessageId) {
        setRetryingId(singleMessageId);
      } else {
        setRetrying(true);
      }

      const payload = {};
      if (singleMessageId) {
        payload.message_id = singleMessageId;
      } else if (categoryOption) {
        payload.category = categoryOption;
      }

      const res = await api.post(`/api/campaigns/${id}/retry`, payload);
      if (res.data?.success) {
        (res.data.resumed_count === 0 ? showError : showSuccess)(res.data.message);
        await fetchData(true);
      } else {
        showError(res.data?.error || "Failed to retry campaign recipients.");
      }
    } catch (err) {
      console.error("Retry failed:", err);
      showError(err.response?.data?.error || "Error retrying campaign messages.");
    } finally {
      setRetrying(false);
      setRetryingId(null);
    }
  };

  const [resuming, setResuming] = useState(false);
  const [pausing, setPausing] = useState(false);
  const [resumeBatchSize, setResumeBatchSize] = useState("");
  const [showResumeModal, setShowResumeModal] = useState(false);

  const handleResumeCampaign = async (payload) => {
    if (resuming) return;
    setResuming(true);
    try {
      const res = await api.post(`/api/campaigns/${id}/resume`, payload);
      if (res.data?.success) {
        (res.data.resumed_count === 0 ? showError : showSuccess)(res.data.message);
        if (res.data.resumed_count > 0) setCampaign((prev) => (prev ? { ...prev, status: "in_progress", is_running: true } : prev));
        await fetchData(true);
      } else {
        const msg = res.data?.error || "Failed to resume campaign.";
        showError(msg);
        throw new Error(msg);
      }
    } catch (err) {
      console.error("Resume failed:", err);
      showError(err.response?.data?.error || err.message || "Error resuming campaign.");
      throw err;
    } finally {
      setResuming(false);
    }
  };

  const handlePauseCampaign = async () => {
    if (pausing) return;
    setPausing(true);
    try {
      const res = await api.post(`/api/campaigns/${id}/pause`);
      if (res.data?.success) {
        showSuccess(res.data.message || "Campaign paused.");
        setCampaign((prev) => (prev ? { ...prev, status: "paused", is_running: false } : prev));
        await fetchData(true);
      } else {
        showError(res.data?.error || "Failed to pause campaign.");
      }
    } catch (err) {
      console.error("Pause failed:", err);
      showError(err.response?.data?.error || "Error pausing campaign.");
    } finally {
      setPausing(false);
    }
  };

  // Handle Admin Excel Export (.xlsx)
  const handleExportExcel = async () => {
    if (!isAdmin) {
      showError("Excel export is restricted to Administrator accounts only.");
      return;
    }

    try {
      setExporting(true);
      const res = await api.get(`/api/campaigns/${id}/export`, {
        responseType: "blob",
      });

      const blob = new Blob([res.data], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = window.URL.createObjectURL(blob);
      const safeTitle = (campaign?.name || "campaign").replace(/[^a-zA-Z0-9_-]/g, "_");
      const a = document.createElement("a");
      a.href = url;
      a.download = `${safeTitle}_analytics_${Date.now()}.xlsx`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      showSuccess("Excel analytics report downloaded successfully!");
    } catch (err) {
      console.error("Failed to export Excel report:", err);
      showError(err.response?.data?.error || "Failed to download Excel report.");
    } finally {
      setExporting(false);
    }
  };

  const analyticsData = useMemo(() => {
    if (!campaign || !recipients.length) return null;

    const errorCategories = {
      "not-on-whatsapp": { label: "Not on WhatsApp", count: 0, sample: "The number is not on WhatsApp, or it cannot receive this message.", color: "var(--red)" },
      "spam-filtered": { label: "WhatsApp marketing limit", count: 0, sample: "This person already got enough marketing messages. WhatsApp allows another try after 24 hours.", color: "var(--red)" },
      "rate-limit": { label: "Sent too fast", count: 0, sample: "Too many messages went out at once. Try these people again later.", color: "var(--gold)" },
      "template-mismatch": { label: "Template problem", count: 0, sample: "The photo or the blanks did not match the template WhatsApp approved.", color: "var(--gold)" },
      unconfirmed: { label: "Not confirmed", count: 0, sample: "The connection broke before WhatsApp answered.", color: "var(--ink-2)" },
      "other-failed": { label: "Other reasons", count: 0, sample: "WhatsApp did not accept the message.", color: "var(--ink-3)" },
    };

    recipients.forEach((r) => {
      if (r.status === "failed") {
        const derived = getDerivedStatus(r.status, r.error_message);
        if (errorCategories[derived]) {
          errorCategories[derived].count++;
          if (derived === "other-failed" && r.error_message) errorCategories[derived].sample = deliveryReason(r.error_message);
        } else {
          errorCategories["other-failed"].count++;
        }
      }
    });

    const activeErrorCategories = Object.entries(errorCategories)
      .filter(([_, data]) => data.count > 0)
      .map(([key, data]) => ({ key, ...data }));

    let totalReadTime = 0;
    let validReadCount = 0;
    recipients.forEach((r) => {
      if (r.status === "read" && r.timestamp) {
        const readTime = new Date(r.timestamp).getTime();
        const sentTime = new Date(campaign.created_at).getTime();
        if (readTime > sentTime) {
          totalReadTime += readTime - sentTime;
          validReadCount++;
        }
      }
    });

    let avgReadTimeText = "N/A";
    if (validReadCount > 0) {
      const avgMs = totalReadTime / validReadCount;
      const avgMins = Math.round(avgMs / 60000);
      if (avgMins < 60) {
        avgReadTimeText = `${avgMins} mins`;
      } else {
        const hours = (avgMins / 60).toFixed(1);
        avgReadTimeText = `${hours} hrs`;
      }
    }

    return { activeErrorCategories, avgReadTimeText, validReadCount };
  }, [campaign, recipients]);

  const senderBreakdown = useMemo(() => {
    if (!recipients.length && !campaign?.sender_breakdown?.length) {
      if (campaign?.sender_phone_number) {
        return [
          {
            phone: campaign.sender_phone_number,
            phoneId: campaign.sender_phone_number_id || "",
            name: campaign.sender_name || "WhatsApp Channel",
            total: 0,
            delivered: 0,
            read: 0,
            sent: 0,
            failed: 0,
            successful: 0,
          },
        ];
      }
      return [];
    }

    if (recipients.length > 0) {
      const liveMap = new Map();
      for (const r of recipients) {
        const key = r.sender_phone_number || campaign?.sender_phone_number || "Default Channel";
        const entry = liveMap.get(key) || {
          phone: key,
          phoneId: r.sender_phone_number_id || campaign?.sender_phone_number_id || "",
          name: campaign?.sender_name || "WhatsApp Channel",
          total: 0,
          delivered: 0,
          read: 0,
          sent: 0,
          failed: 0,
          successful: 0,
        };
        entry.total++;
        if (r.status === "read") {
          entry.read++;
          entry.delivered++;
          entry.sent++;
          entry.successful++;
        } else if (r.status === "delivered") {
          entry.delivered++;
          entry.sent++;
          entry.successful++;
        } else if (r.status === "sent") {
          entry.sent++;
          entry.successful++;
        } else if (r.status === "failed") {
          entry.failed++;
        }
        liveMap.set(key, entry);
      }
      return Array.from(liveMap.values());
    }

    if (campaign?.sender_breakdown && Array.isArray(campaign.sender_breakdown)) {
      return campaign.sender_breakdown.map((b) => ({
        phone: b.sender_phone_number || "Default Channel",
        phoneId: b.sender_phone_number_id || "",
        name: b.sender_name || "WhatsApp Channel",
        total: parseInt(b.total_messages, 10) || 0,
        delivered: parseInt(b.delivered_count, 10) || 0,
        read: parseInt(b.read_count, 10) || 0,
        sent: parseInt(b.sent_count, 10) || 0,
        failed: parseInt(b.failed_count, 10) || 0,
        successful: parseInt(b.total_successful, 10) || 0,
      }));
    }

    return [];
  }, [recipients, campaign]);

  if (loading) {
    return (
      <div className="page-container">
        <div className="loading-container">
          <div className="loading-spinner" />
        </div>
      </div>
    );
  }

  if (!campaign) {
    return (
      <div className="page-container">
        <LoadError text={error || "This campaign was not found."} onRetry={() => fetchData(false)} />
      </div>
    );
  }

  return (
    <div className="page-container" style={{ background: "var(--canvas)" }}>
      {error && <LoadError text={error} onRetry={() => fetchData(false)} />}
      {/* Page Header */}
      <div className="page-header" style={{ display: "flex", flexDirection: "column", alignItems: "stretch", gap: "16px", paddingBottom: 0, borderBottom: "none" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "16px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <Link href="/campaigns" className="btn-secondary" style={{ padding: "10px", background: "#fff" }}>
              <ArrowLeft size={20} />
            </Link>
            <div>
              <h1 className="page-title" style={{ margin: 0 }}>{campaign.name}</h1>
              <p style={{ color: "var(--text-muted)", fontSize: "13.5px", marginTop: "4px" }}>
                Created on {format(new Date(campaign.created_at), "d MMM yyyy, h:mm a")} {isLinked ? "from a WhatsApp Web number" : <>with <strong>{campaign.template_name}</strong></>}
              </p>
              {campaign.eta_label && Number(campaign.unsent_count) > 0 && (
                <p style={{ color: "var(--ink-2)", fontSize: "12.5px", marginTop: "4px" }}>
                  <strong>Est. finish:</strong> {campaign.eta_label}
                  {campaign.eta_finish_at && ` (${format(new Date(campaign.eta_finish_at), "d MMM, h:mm a")})`}
                  {(campaign.is_running || campaign.status === "in_progress") && " • Runs on the server — safe to close your computer."}
                </p>
              )}
            </div>
          </div>

          {/* Action Buttons: Export to Excel (Admin Only) & Resend Failed */}
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", position: "relative" }}>
            {isAdmin && (
              <button
                onClick={handleExportExcel}
                disabled={exporting}
                className="btn-secondary"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  background: "#fff",
                  color: "var(--green)",
                  borderColor: "var(--green)",
                  fontWeight: "600",
                  padding: "8px 14px",
                  fontSize: "13.5px"
                }}
                title="Export all recipient analytics and delivery records to Microsoft Excel (.xlsx)"
              >
                <Download size={15} />
                {exporting ? "Exporting..." : "Export Excel"}
              </button>
            )}

            {/* Pause button when campaign is actively running */}
            {(campaign?.status === "in_progress" || campaign?.is_running) && (
              <button
                onClick={handlePauseCampaign}
                disabled={pausing}
                className="btn-secondary"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  background: "var(--gold-soft)",
                  color: "var(--gold)",
                  borderColor: "var(--gold-line)",
                  fontWeight: "600",
                  padding: "8px 14px",
                  fontSize: "13.5px",
                }}
              >
                <Pause size={15} />
                {pausing ? "Pausing..." : "Pause Campaign"}
              </button>
            )}

            {/* Show Resume button whenever there are unsent/retryable contacts AND campaign is NOT actively running */}
            {!campaign?.is_running && campaign?.status !== "in_progress" && Number(campaign?.unsent_count) > 0 && Number(campaign?.never_attempted_count) > 0 && (
              <div style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                <input
                  type="number"
                  min="1"
                  placeholder="Batch"
                  title="Optional batch size to send now (blank = all remaining)"
                  value={resumeBatchSize}
                  onChange={(e) => setResumeBatchSize(e.target.value)}
                  style={{
                    width: "70px",
                    padding: "7px 8px",
                    fontSize: "13.5px",
                    borderRadius: "8px",
                    border: "1px solid var(--line-strong)",
                    background: "#fff",
                    color: "var(--ink)",
                  }}
                />
                <button
                  onClick={() => setShowResumeModal(true)}
                  disabled={resuming}
                  className="btn-primary"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    background: "var(--royal)",
                    borderColor: "var(--royal)",
                    fontWeight: "600",
                    padding: "8px 14px",
                    fontSize: "13.5px",
                    boxShadow: "var(--shadow-sm)"
                  }}
                  title={
                    Number(campaign?.retryable_failed_count) > 0
                      ? `${campaign.retryable_failed_count} retryable failed + ${campaign.never_attempted_count || 0} unsent (already sent skipped)`
                      : "Resume remaining unsent contacts (already sent skipped)"
                  }
                >
                  <Play size={15} className={resuming ? "animate-spin" : ""} />
                  {resuming
                    ? "Starting..."
                    : `${campaign?.status === "scheduled" ? "Send now" : "Resume"} (${campaign.unsent_count})`}
                </button>
              </div>
            )}

            {!campaign.is_running && retryNow > 0 && (
              <div style={{ position: "relative" }}>
                <button
                  onClick={() => setShowRetryMenu((prev) => !prev)}
                  disabled={retrying}
                  className="btn-primary"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    background: "var(--red)",
                    borderColor: "var(--red)",
                    fontWeight: "600",
                    padding: "8px 14px",
                    fontSize: "13.5px"
                  }}
                >
                  <RotateCw size={15} className={retrying ? "animate-spin" : ""} />
                  {retrying ? "Resending..." : `Try failed again (${retryNow})`}
                  <ChevronDown size={14} />
                </button>

                {showRetryMenu && (
                  <div
                    style={{
                      position: "absolute",
                      right: 0,
                      top: "100%",
                      marginTop: "6px",
                      background: "#fff",
                      border: "1px solid var(--border-color)",
                      borderRadius: "8px",
                      boxShadow: "var(--shadow-lg)",
                      minWidth: "260px",
                      zIndex: 100,
                      overflow: "hidden"
                    }}
                  >
                    <div style={{ padding: "8px 12px", background: "var(--canvas)", fontSize: "12px", fontWeight: "700", color: "var(--ink-3)" }}>
                      Try again in this campaign
                    </div>
                    <button
                      onClick={() => handleRetry("all")}
                      style={{
                        width: "100%",
                        padding: "10px 14px",
                        textAlign: "left",
                        background: "none",
                        border: "none",
                        borderBottom: "1px solid var(--sunken)",
                        cursor: "pointer",
                        fontSize: "13.5px",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center"
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = "var(--canvas)")}
                      onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
                    >
                      <span style={{ fontWeight: "600", color: "var(--ink)" }}>Everyone who can be tried now</span>
                      <span style={{ background: "var(--red-soft)", color: "var(--red)", padding: "2px 6px", borderRadius: "10px", fontSize: "12px", fontWeight: "700" }}>{retryNow}</span>
                    </button>

                    {categoryCounts["rate-limit"] > 0 && (
                      <button
                        onClick={() => handleRetry("rate-limit")}
                        style={{
                          width: "100%",
                          padding: "10px 14px",
                          textAlign: "left",
                          background: "none",
                          border: "none",
                          borderBottom: "1px solid var(--sunken)",
                          cursor: "pointer",
                          fontSize: "13.5px",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center"
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = "var(--canvas)")}
                        onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
                      >
                        <span>Sent too fast</span>
                        <span style={{ background: "var(--gold-soft)", color: "var(--gold)", padding: "2px 6px", borderRadius: "10px", fontSize: "12px", fontWeight: "700" }}>{categoryCounts["rate-limit"]}</span>
                      </button>
                    )}

                    {categoryCounts["spam-filtered"] > 0 && (
                      <button
                        onClick={() => handleRetry("spam-filtered")}
                        style={{
                          width: "100%",
                          padding: "10px 14px",
                          textAlign: "left",
                          background: "none",
                          border: "none",
                          borderBottom: "1px solid var(--sunken)",
                          cursor: "pointer",
                          fontSize: "13.5px",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center"
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = "var(--canvas)")}
                        onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
                      >
                        <span>Stopped by the WhatsApp limit</span>
                        <span style={{ background: "var(--red-soft)", color: "var(--red)", padding: "2px 6px", borderRadius: "10px", fontSize: "12px", fontWeight: "700" }}>{categoryCounts["spam-filtered"]}</span>
                      </button>
                    )}

                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div style={{ display: "flex", gap: "24px", borderBottom: "1px solid var(--border-color)", paddingLeft: "12px" }}>
          {["overview", "messages", "analytics"].map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              style={{
                background: "none",
                border: "none",
                padding: "12px 4px",
                fontSize: "14.5px",
                fontWeight: activeTab === tab ? "600" : "500",
                color: activeTab === tab ? "var(--accent)" : "var(--text-secondary)",
                borderBottom: activeTab === tab ? "2px solid var(--accent)" : "2px solid transparent",
                cursor: "pointer",
                textTransform: "capitalize",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px"
              }}
            >
              {tab}
              {tab === "messages" && failedCount > 0 && (
                <span style={{ background: "var(--red-soft)", color: "var(--red)", fontSize: "12px", padding: "1px 6px", borderRadius: "10px", fontWeight: "700" }}>
                  {failedCount}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="page-content" style={{ paddingTop: "24px" }}>
        {/* OVERVIEW TAB */}
        {activeTab === "overview" && (
          <div className="overview-grid">
            {/* Left Column */}
            <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
              <RepliesLink campaign={campaign} />
              <SendRounds campaign={campaign} />

              {/* Top Stats Cards */}
              <div className="stat-trio" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "16px" }}>
                <div style={{ background: "#fff", padding: "20px", borderRadius: "12px", boxShadow: "var(--shadow-sm)" }}>
                  <div style={{ color: "var(--text-secondary)", fontSize: "14.5px", fontWeight: "500", marginBottom: "8px" }}>Read rate</div>
                  <div style={{ fontSize: "28px", fontWeight: 700, color: "var(--ink)" }}>{engagementRate}%</div>
                  <div style={{ color: "var(--text-muted)", fontSize: "12.5px", marginTop: "4px" }}>Of delivered messages</div>
                </div>
                <div style={{ background: "#fff", padding: "20px", borderRadius: "12px", boxShadow: "var(--shadow-sm)" }}>
                  <div style={{ color: "var(--text-secondary)", fontSize: "14.5px", fontWeight: "500", marginBottom: "8px" }}>Delivery rate</div>
                  <div style={{ fontSize: "28px", fontWeight: 700, color: "var(--ink)" }}>{deliveryRate}%</div>
                  <div style={{ color: "var(--text-muted)", fontSize: "12.5px", marginTop: "4px" }}>Of people messaged</div>
                </div>
                <div style={{ background: "#fff", padding: "20px", borderRadius: "12px", boxShadow: "var(--shadow-sm)" }}>
                  <div style={{ color: "var(--text-secondary)", fontSize: "14.5px", fontWeight: "500", marginBottom: "8px" }}>People tried</div>
                  <div style={{ fontSize: "28px", fontWeight: 700, color: "var(--ink)" }}>{totalContacts}</div>
                  <div style={{ color: "var(--text-muted)", fontSize: "12.5px", marginTop: "4px" }}>Of {campaign.total_recipients ?? totalContacts} in the lists</div>
                </div>
              </div>

              {/* Status Breakdown */}
              <div style={{ background: "#fff", padding: "24px", borderRadius: "12px", boxShadow: "var(--shadow-sm)" }}>
                <h3 style={{ fontSize: "16px", fontWeight: "600", marginBottom: "4px" }}>Status Breakdown</h3>
                <p style={{ fontSize: "13.5px", color: "var(--text-muted)", marginBottom: "24px" }}>
                  How far each person's message got. Everyone is counted once.
                </p>

                <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                  {[
                    { label: "People tried", count: totalContacts, color: "var(--ink-3)" },
                    { label: "Delivered", count: deliveredCount, color: "var(--green)" },
                    { label: "Read", count: readCount, color: "var(--royal)" },
                    { label: "Replied", count: repliedCount, color: "var(--gold-bright)" },
                    { label: "On the way", count: sentCount - deliveredCount, color: "var(--plum)" },
                    { label: "Failed", count: failedCount, color: "var(--red)" },
                  ].map((stat) => (
                    <div key={stat.label}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13.5px", fontWeight: "500", marginBottom: "6px" }}>
                        <span>{stat.label}</span>
                        <span style={{ color: "var(--text-muted)" }}>
                          {stat.count} <span style={{ marginLeft: "8px" }}>{totalContacts > 0 ? Math.round((stat.count / totalContacts) * 100) : 0}%</span>
                        </span>
                      </div>
                      <div style={{ width: "100%", height: "8px", background: "var(--sunken)", borderRadius: "4px", overflow: "hidden" }}>
                        <div
                          style={{
                            width: `${totalContacts > 0 ? (stat.count / totalContacts) * 100 : 0}%`,
                            height: "100%",
                            background: stat.color,
                            borderRadius: "4px",
                          }}
                        ></div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Sender Number Breakdown (नंबर अनुसार डिलीवरी रिपोर्ट) */}
              {senderBreakdown.length > 0 && (
                <div style={{ background: "#fff", padding: "24px", borderRadius: "12px", boxShadow: "var(--shadow-sm)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", flexWrap: "wrap", gap: "10px" }}>
                    <div>
                      <h3 style={{ fontSize: "16px", fontWeight: "600", margin: 0 }}>By sender number</h3>
                      <p style={{ fontSize: "13.5px", color: "var(--text-muted)", margin: "4px 0 0 0" }}>
                        Delivery count and success rate broken down by WhatsApp sender number
                      </p>
                    </div>
                    <span style={{ fontSize: "12.5px", background: "var(--royal-soft)", color: "var(--royal)", padding: "4px 10px", borderRadius: "20px", fontWeight: "600" }}>
                      {senderBreakdown.length} Sender {senderBreakdown.length > 1 ? "Numbers" : "Number"}
                    </span>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "16px" }}>
                    {senderBreakdown.map((sb, idx) => {
                      const rate = sb.total > 0 ? Math.round((sb.delivered / sb.total) * 100) : 0;
                      return (
                        <div
                          key={idx}
                          style={{
                            border: "1px solid var(--border-color)",
                            borderRadius: "10px",
                            padding: "16px",
                            background: "var(--canvas)",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "12px" }}>
                            <div>
                              <div style={{ fontWeight: "700", fontSize: "15px", color: "var(--ink)" }}>{sb.phone}</div>
                              <div style={{ fontSize: "12.5px", color: "var(--text-muted)", marginTop: "2px" }}>{sb.name}</div>
                            </div>
                            <span
                              style={{
                                fontSize: "12.5px",
                                fontWeight: "700",
                                padding: "3px 8px",
                                borderRadius: "6px",
                                background: rate >= 80 ? "var(--green-soft)" : "var(--gold-soft)",
                                color: rate >= 80 ? "var(--green)" : "var(--gold)",
                              }}
                            >
                              {rate}% delivered
                            </span>
                          </div>

                          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "8px", textAlign: "center", marginBottom: "12px" }}>
                            <div style={{ background: "#fff", padding: "8px", borderRadius: "8px", border: "1px solid var(--sunken)" }}>
                              <div style={{ fontSize: "12px", color: "var(--text-muted)" }}>Total</div>
                              <div style={{ fontSize: "15px", fontWeight: "700", color: "var(--ink)" }}>{sb.total}</div>
                            </div>
                            <div style={{ background: "#fff", padding: "8px", borderRadius: "8px", border: "1px solid var(--sunken)" }}>
                              <div style={{ fontSize: "12px", color: "var(--green)" }}>Delivered</div>
                              <div style={{ fontSize: "15px", fontWeight: "700", color: "var(--green)" }}>{sb.delivered}</div>
                            </div>
                            <div style={{ background: "#fff", padding: "8px", borderRadius: "8px", border: "1px solid var(--sunken)" }}>
                              <div style={{ fontSize: "12px", color: "var(--royal)" }}>Read</div>
                              <div style={{ fontSize: "15px", fontWeight: "700", color: "var(--royal)" }}>{sb.read}</div>
                            </div>
                            <div style={{ background: "#fff", padding: "8px", borderRadius: "8px", border: "1px solid var(--sunken)" }}>
                              <div style={{ fontSize: "12px", color: "var(--red)" }}>Failed</div>
                              <div style={{ fontSize: "15px", fontWeight: "700", color: "var(--red)" }}>{sb.failed}</div>
                            </div>
                          </div>

                          <div style={{ width: "100%", height: "6px", background: "var(--line)", borderRadius: "3px", overflow: "hidden" }}>
                            <div style={{ width: `${rate}%`, height: "100%", background: "var(--green)", borderRadius: "3px" }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: Template Preview */}
            <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
              <div style={{ background: "#fff", padding: "24px", borderRadius: "12px", boxShadow: "var(--shadow-sm)" }}>
                <h3 style={{ fontSize: "16px", fontWeight: "600", marginBottom: "4px" }}>The message</h3>
                <p style={{ fontSize: "13.5px", color: "var(--text-muted)", marginBottom: "16px" }}>What people received.</p>

                <div style={{ backgroundColor: "#efeae2", padding: "16px", borderRadius: "12px", backgroundImage: "radial-gradient(rgba(0,0,0,0.04) 1px, transparent 1px)", backgroundSize: "16px 16px" }}>
                  <div style={{ background: "white", padding: "12px", borderRadius: "8px", borderTopLeftRadius: "0", boxShadow: "var(--shadow-sm)", fontSize: "14.5px" }}>
                    {isLinked ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                        {campaignMediaUrl && (campaign.media_type === "video"
                          ? <video src={campaignMediaUrl} controls style={{ width: "100%", maxHeight: "240px", borderRadius: "8px" }} />
                          : campaign.media_type === "document"
                          ? <span>📄 {campaignMediaUrl.split("/").pop()}</span>
                          : <img src={campaignMediaUrl} alt="" style={{ width: "100%", maxHeight: "320px", objectFit: "contain", borderRadius: "8px" }} />)}
                        <div style={{ whiteSpace: "pre-wrap", color: "var(--text-primary)" }}>{campaign.message_text}</div>
                      </div>
                    ) : template ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                        {header && header.format === "IMAGE" && (
                          campaignMediaUrl ? (
                            <div style={{ width: "100%", background: "var(--sunken)", borderRadius: "8px", overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center" }}>
                              <img src={campaignMediaUrl} alt="Campaign Header" style={{ width: "100%", height: "auto", maxHeight: "320px", objectFit: "contain", display: "block", borderRadius: "8px" }} />
                            </div>
                          ) : (
                            <div style={{ background: "rgba(0,0,0,0.05)", borderRadius: "8px", padding: "12px", display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100px" }}>
                              <span style={{ fontSize: "24px", color: "var(--ink-3)" }}>📷</span>
                            </div>
                          )
                        )}
                        {header && header.format === "VIDEO" && (
                          campaignMediaUrl ? (
                            <video src={campaignMediaUrl} controls style={{ width: "100%", maxHeight: "240px", borderRadius: "8px" }} />
                          ) : (
                            <div style={{ background: "rgba(0,0,0,0.05)", borderRadius: "8px", padding: "12px", display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100px" }}>
                              <span style={{ fontSize: "24px", color: "var(--ink-3)" }}>🎥</span>
                            </div>
                          )
                        )}
                        {header && header.format === "DOCUMENT" && (
                          <div style={{ background: "rgba(0,0,0,0.05)", borderRadius: "8px", padding: "12px", display: "flex", alignItems: "center", gap: "8px" }}>
                            <span style={{ fontSize: "24px" }}>📄</span>
                            <span style={{ fontSize: "13.5px", color: "var(--text-primary)" }}>{campaignMediaUrl ? campaignMediaUrl.split("/").pop() : "Document"}</span>
                          </div>
                        )}
                        {header && header.format === "TEXT" && <div style={{ fontWeight: 600, fontSize: "15px" }}>{header.text}</div>}
                        {body && <div style={{ whiteSpace: "pre-wrap", color: "var(--text-primary)" }}>{body.text.replace(/\{\{\d+\}\}/g, "___")}</div>}
                        {footer && <div style={{ fontSize: "12.5px", color: "var(--text-muted)", marginTop: "4px" }}>{footer.text}</div>}
                        {buttonsComp?.buttons && buttonsComp.buttons.length > 0 && (
                          <div style={{ borderTop: "1px solid var(--sunken)", marginTop: "6px", paddingTop: "6px", display: "flex", flexDirection: "column", gap: "4px" }}>
                            {buttonsComp.buttons.map((btn, idx) => (
                              <div key={idx} style={{ padding: "8px 10px", textAlign: "center", color: "#00a884", fontSize: "13.5px", fontWeight: "500", background: "var(--canvas)", borderRadius: "6px" }}>
                                {btn.type === "URL" ? "" : btn.type === "PHONE_NUMBER" ? "" : "↩"}
                                {btn.text}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <>
                        <div style={{ color: "var(--text-muted)", fontSize: "12.5px", marginBottom: "8px", borderBottom: "1px solid var(--line)", paddingBottom: "8px", display: "flex", gap: "6px", alignItems: "center" }}>
                          <Activity size={12} /> This is a preview. The actual message may appear differently.
                        </div>
                        <div style={{ fontWeight: "600", color: "var(--text-secondary)", marginBottom: "8px" }}>Template: {campaign.template_name}</div>
                        <div style={{ color: "var(--text-primary)" }}>The template content was sent dynamically via the Meta Cloud API.</div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* MESSAGES TAB */}
        {activeTab === "messages" && (
          <div className="ui-card" style={{ padding: 0, overflow: "hidden", border: "none", boxShadow: "var(--shadow-sm)" }}>
            {/* Header with Title and Dropdown */}
            <div style={{ padding: "16px 24px", borderBottom: "1px solid var(--border-color)", display: "flex", justifyContent: "space-between", alignItems: "center", background: "#fff", flexWrap: "wrap", gap: "12px" }}>
              <div>
                <h3 style={{ fontSize: "16px", fontWeight: "600", margin: 0 }}>Recipient Messages</h3>
                <p style={{ fontSize: "13.5px", color: "var(--text-muted)", margin: "4px 0 0 0" }}>
                  Showing {filteredRecipients.length} of {totalContacts} recipients
                </p>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                <Filter size={16} className="text-muted" />
                <select
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  className="ui-input"
                  style={{ minWidth: "220px", padding: "8px 12px", borderRadius: "6px" }}
                >
                  <option value="all">All Statuses ({totalContacts})</option>
                  <option value="sent">Sent ({categoryCounts.sent})</option>
                  <option value="delivered">Delivered ({categoryCounts.delivered})</option>
                  <option value="read">Read ({categoryCounts.read})</option>
                  <option value="replied">Replied ({repliedCount})</option>
                  <option value="failed">All Failures ({failedCount})</option>
                  {categoryCounts["not-on-whatsapp"] > 0 && (
                    <option value="not-on-whatsapp">Not on WhatsApp ({categoryCounts["not-on-whatsapp"]})</option>
                  )}
                  {categoryCounts["spam-filtered"] > 0 && (
                    <option value="spam-filtered">WhatsApp limit ({categoryCounts["spam-filtered"]})</option>
                  )}
                  {categoryCounts["rate-limit"] > 0 && (
                    <option value="rate-limit">Rate Limit / Meta Errors ({categoryCounts["rate-limit"]})</option>
                  )}
                  {categoryCounts["template-mismatch"] > 0 && (
                    <option value="template-mismatch">Template Errors ({categoryCounts["template-mismatch"]})</option>
                  )}
                  {categoryCounts.unconfirmed > 0 && <option value="unconfirmed">Not confirmed ({categoryCounts.unconfirmed})</option>}
                  {categoryCounts["other-failed"] > 0 && (
                    <option value="other-failed">Other Failures ({categoryCounts["other-failed"]})</option>
                  )}
                </select>
              </div>
            </div>

            {/* Quick Filter Status Badges Bar */}
            <div style={{ padding: "12px 24px", background: "var(--canvas)", borderBottom: "1px solid var(--border-color)", display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
              <span style={{ fontSize: "12.5px", fontWeight: "600", color: "var(--ink-3)", marginRight: "4px" }}>Filter by:</span>

              <button
                onClick={() => setFilter("all")}
                style={{
                  padding: "5px 12px",
                  borderRadius: "20px",
                  fontSize: "12.5px",
                  fontWeight: filter === "all" ? "700" : "500",
                  background: filter === "all" ? "var(--ink)" : "#fff",
                  color: filter === "all" ? "#fff" : "var(--ink-2)",
                  border: "1px solid var(--border-color)",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px"
                }}
              >
                All <span>({totalContacts})</span>
              </button>

              <button
                onClick={() => setFilter("read")}
                style={{
                  padding: "5px 12px",
                  borderRadius: "20px",
                  fontSize: "12.5px",
                  fontWeight: filter === "read" ? "700" : "500",
                  background: filter === "read" ? "var(--royal)" : "#fff",
                  color: filter === "read" ? "#fff" : "var(--royal)",
                  border: "1px solid var(--royal-line)",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px"
                }}
              >
                <CheckCircle2 size={13} /> Read <span>({categoryCounts.read})</span>
              </button>

              <button
                onClick={() => setFilter("delivered")}
                style={{
                  padding: "5px 12px",
                  borderRadius: "20px",
                  fontSize: "12.5px",
                  fontWeight: filter === "delivered" ? "700" : "500",
                  background: filter === "delivered" ? "var(--green)" : "#fff",
                  color: filter === "delivered" ? "#fff" : "var(--green)",
                  border: "1px solid var(--green-line)",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px"
                }}
              >
                <CheckCircle2 size={13} /> Delivered <span>({categoryCounts.delivered})</span>
              </button>

              <button
                onClick={() => setFilter("replied")}
                style={{
                  padding: "5px 12px",
                  borderRadius: "20px",
                  fontSize: "12.5px",
                  fontWeight: filter === "replied" ? "700" : "500",
                  background: filter === "replied" ? "var(--gold)" : "#fff",
                  color: filter === "replied" ? "#fff" : "var(--gold)",
                  border: "1px solid var(--gold-line)",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px"
                }}
              >
                <MessageSquare size={13} /> Replied <span>({repliedCount})</span>
              </button>

              {categoryCounts["not-on-whatsapp"] > 0 && (
                <button
                  onClick={() => setFilter("not-on-whatsapp")}
                  style={{
                    padding: "5px 12px",
                    borderRadius: "20px",
                    fontSize: "12.5px",
                    fontWeight: filter === "not-on-whatsapp" ? "700" : "600",
                    background: filter === "not-on-whatsapp" ? "var(--red)" : "var(--red-soft)",
                    color: filter === "not-on-whatsapp" ? "#fff" : "var(--red)",
                    border: "1px solid var(--red-line)",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px"
                  }}
                >
                  <XCircle size={13} /> Not on WA <span>({categoryCounts["not-on-whatsapp"]})</span>
                </button>
              )}

              {categoryCounts["spam-filtered"] > 0 && (
                <button
                  onClick={() => setFilter("spam-filtered")}
                  style={{
                    padding: "5px 12px",
                    borderRadius: "20px",
                    fontSize: "12.5px",
                    fontWeight: filter === "spam-filtered" ? "700" : "600",
                    background: filter === "spam-filtered" ? "var(--red)" : "var(--red-soft)",
                    color: filter === "spam-filtered" ? "#fff" : "var(--red)",
                    border: "1px solid var(--red-line)",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px"
                  }}
                >
                  <ShieldAlert size={13} /> WhatsApp limit <span>({categoryCounts["spam-filtered"]})</span>
                </button>
              )}

              {categoryCounts["rate-limit"] > 0 && (
                <button
                  onClick={() => setFilter("rate-limit")}
                  style={{
                    padding: "5px 12px",
                    borderRadius: "20px",
                    fontSize: "12.5px",
                    fontWeight: filter === "rate-limit" ? "700" : "600",
                    background: filter === "rate-limit" ? "var(--gold)" : "var(--gold-soft)",
                    color: filter === "rate-limit" ? "#fff" : "var(--gold)",
                    border: "1px solid var(--gold-line)",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px"
                  }}
                >
                  <Zap size={13} /> Rate Limit <span>({categoryCounts["rate-limit"]})</span>
                </button>
              )}

              {categoryCounts["template-mismatch"] > 0 && (
                <button
                  onClick={() => setFilter("template-mismatch")}
                  style={{
                    padding: "5px 12px",
                    borderRadius: "20px",
                    fontSize: "12.5px",
                    fontWeight: filter === "template-mismatch" ? "700" : "600",
                    background: filter === "template-mismatch" ? "var(--gold)" : "var(--gold-soft)",
                    color: filter === "template-mismatch" ? "#fff" : "var(--gold)",
                    border: "1px solid var(--gold-line)",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px"
                  }}
                >
                  <AlertTriangle size={13} /> Template Error <span>({categoryCounts["template-mismatch"]})</span>
                </button>
              )}

              {categoryCounts.unconfirmed > 0 && (
                <button
                  onClick={() => setFilter("unconfirmed")}
                  style={{
                    padding: "5px 12px", borderRadius: "20px", fontSize: "12.5px", fontWeight: "600", cursor: "pointer",
                    background: filter === "unconfirmed" ? "var(--ink-2)" : "var(--sunken)",
                    color: filter === "unconfirmed" ? "#fff" : "var(--ink-2)",
                    border: "1px solid var(--line-strong)", display: "inline-flex", alignItems: "center", gap: "6px",
                  }}
                >
                  <HelpCircle size={13} /> Not confirmed <span>({categoryCounts.unconfirmed})</span>
                </button>
              )}

              {categoryCounts["other-failed"] > 0 && (
                <button
                  onClick={() => setFilter("other-failed")}
                  style={{
                    padding: "5px 12px",
                    borderRadius: "20px",
                    fontSize: "12.5px",
                    fontWeight: filter === "other-failed" ? "700" : "600",
                    background: filter === "other-failed" ? "var(--ink-2)" : "var(--sunken)",
                    color: filter === "other-failed" ? "#fff" : "var(--ink-2)",
                    border: "1px solid var(--line-strong)",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px"
                  }}
                >
                  <XCircle size={13} /> Other Failed <span>({categoryCounts["other-failed"]})</span>
                </button>
              )}
            </div>

            {/* Recipients Table */}
            <div className="table-responsive" style={{ maxHeight: "600px", overflowY: "auto", overflowX: "auto", background: "#fff", width: "100%" }}>
              <table style={{ width: "100%", minWidth: "640px", borderCollapse: "collapse", textAlign: "left" }}>
                <thead style={{ background: "var(--bg-tertiary)", position: "sticky", top: 0, zIndex: 1 }}>
                  <tr>
                    <th style={{ padding: "14px 20px", color: "var(--text-secondary)", fontWeight: 600, fontSize: "12.5px" }}>Recipient</th>
                    <th style={{ padding: "14px 20px", color: "var(--text-secondary)", fontWeight: 600, fontSize: "12.5px" }}>Sender Number</th>
                    <th style={{ padding: "14px 20px", color: "var(--text-secondary)", fontWeight: 600, fontSize: "12.5px" }}>Status</th>
                    <th style={{ padding: "14px 20px", color: "var(--text-secondary)", fontWeight: 600, fontSize: "12.5px" }}>Reason / Error</th>
                    <th style={{ padding: "14px 20px", color: "var(--text-secondary)", fontWeight: 600, fontSize: "12.5px" }}>Time</th>
                    <th style={{ padding: "14px 20px", color: "var(--text-secondary)", fontWeight: 600, fontSize: "12.5px", textAlign: "right" }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRecipients.length > 0 ? (
                    filteredRecipients.slice(0, shown).map((r, i) => {
                      const isFailed = r.status === "failed";
                      const isRowRetrying = retryingId === r.id;
                      const derived = getDerivedStatus(r.status, r.error_message);
                      // WhatsApp's marketing limit lifts a day after the failed try
                      const limitEnds = new Date(new Date(r.timestamp).getTime() + 24 * 60 * 60 * 1000);
                      const retryAt = derived === "spam-filtered" && limitEnds > new Date() ? limitEnds : null;

                      return (
                        <tr key={r.id} style={{ borderBottom: i === filteredRecipients.length - 1 ? "none" : "1px solid var(--border-color)" }}>
                          <td style={{ padding: "14px 20px" }}>
                            <div style={{ fontWeight: 600, color: "var(--text-primary)", fontSize: "14.5px" }}>{r.name || "Unknown Contact"}</div>
                            <div style={{ color: "var(--text-muted)", fontSize: "12.5px", marginTop: "2px", whiteSpace: "nowrap" }}>+{r.phone_number}</div>
                          </td>
                          <td style={{ padding: "14px 20px", fontSize: "12.5px" }}>
                            <span style={{ fontWeight: 600, color: "var(--ink-2)", background: "var(--sunken)", padding: "3px 8px", borderRadius: "6px", display: "inline-block" }}>
                              {r.sender_phone_number || campaign.sender_phone_number || "Default"}
                            </span>
                          </td>
                          <td style={{ padding: "14px 20px", fontSize: "13.5px" }}>
                            {getStatusBadge(r.status, r.error_message)}
                            {r.tries > 1 && (
                              <div style={{ marginTop: "4px", fontSize: "12.5px", color: "var(--ink-3)" }}>
                                {isFailed ? `Failed ${r.tries} times` : `Received on a later try (${r.tries} tries)`}
                              </div>
                            )}
                            {r.replied_at && (
                              <div className="one-line" style={{ marginTop: "4px", maxWidth: "220px", color: "var(--gold)", fontWeight: 600 }} title={r.reply_body || ""}>
                                Replied: {r.reply_body || "Sent a file"}
                              </div>
                            )}
                          </td>
                          <td style={{ padding: "14px 20px", color: isFailed ? "var(--red)" : "var(--text-muted)", fontSize: "12.5px", maxWidth: "260px" }}>
                            <span title={r.error_message || undefined}>{isFailed ? deliveryReason(r.error_message) : "—"}</span>
                          </td>
                          <td style={{ padding: "14px 20px", color: "var(--text-muted)", fontSize: "13.5px" }}>
                            {format(new Date(r.timestamp), "MMM d, h:mm a")}
                          </td>
                          <td style={{ padding: "14px 20px", textAlign: "right" }}>
                            {!isFailed && r.contact_id && (
                              <Link
                                href={`/chat?campaign=${campaign.id}${r.replied_at ? "&filter=replied" : ""}&contact=${r.contact_id}`}
                                className="btn-secondary"
                                style={{ padding: "5px 12px", minHeight: "34px", fontSize: "13px", whiteSpace: "nowrap" }}
                              >
                                <MessageSquare size={14} /> Open chat
                              </Link>
                            )}
                            {retryAt && <span style={{ fontSize: "12.5px", color: "var(--ink-3)" }}>Try after {format(retryAt, "d MMM, h:mm a")}</span>}
                            {isFailed && !retryAt && !["not-on-whatsapp", "unconfirmed"].includes(derived) && (
                              <button
                                onClick={() => handleRetry(null, r.id)}
                                disabled={isRowRetrying || retrying}
                                className="btn-secondary"
                                style={{
                                  padding: "5px 10px",
                                  fontSize: "12.5px",
                                  fontWeight: "600",
                                  color: "var(--red)",
                                  borderColor: "var(--red-line)",
                                  background: "var(--red-soft)",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "4px"
                                }}
                                title="Try this person again"
                              >
                                <RotateCw size={12} className={isRowRetrying ? "animate-spin" : ""} />
                                {isRowRetrying ? "Retrying..." : "Retry"}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan="6" style={{ padding: "48px", textAlign: "center", color: "var(--text-muted)" }}>
                        No recipients match this filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              {filteredRecipients.length > shown && (
                <div className="show-more">
                  <button type="button" className="btn-secondary" onClick={() => setShown(shown + 500)}>
                    Show more ({filteredRecipients.length - shown} left)
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ANALYTICS TAB */}
        {activeTab === "analytics" && analyticsData && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "24px" }}>
            {/* Left Column: Key Metrics & Funnel */}
            <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
              <div style={{ background: "#fff", padding: "24px", borderRadius: "12px", boxShadow: "var(--shadow-sm)" }}>
                <h3 style={{ fontSize: "16px", fontWeight: "600", marginBottom: "16px" }}>Performance Insights</h3>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "16px" }}>
                  <div style={{ padding: "16px", background: "var(--canvas)", borderRadius: "8px" }}>
                    <div style={{ color: "var(--text-secondary)", fontSize: "13.5px", fontWeight: "500", marginBottom: "4px" }}>Average Time to Read</div>
                    <div style={{ fontSize: "24px", fontWeight: 700, color: "var(--accent)" }}>{analyticsData.avgReadTimeText}</div>
                    <div style={{ color: "var(--text-muted)", fontSize: "12.5px", marginTop: "4px" }}>Based on {analyticsData.validReadCount} read receipts</div>
                  </div>
                  <div style={{ padding: "16px", background: "var(--canvas)", borderRadius: "8px" }}>
                    <div style={{ color: "var(--text-secondary)", fontSize: "13.5px", fontWeight: "500", marginBottom: "4px" }}>Failure Rate</div>
                    <div style={{ fontSize: "24px", fontWeight: 700, color: "var(--status-failed)" }}>
                      {totalContacts > 0 ? ((failedCount / totalContacts) * 100).toFixed(1) : "0.0"}%
                    </div>
                    <div style={{ color: "var(--text-muted)", fontSize: "12.5px", marginTop: "4px" }}>{failedCount} undelivered of {totalContacts} total</div>
                  </div>
                </div>
              </div>

              <div style={{ background: "#fff", padding: "24px", borderRadius: "12px", boxShadow: "var(--shadow-sm)" }}>
                <h3 style={{ fontSize: "16px", fontWeight: "600", marginBottom: "16px" }}>Engagement Funnel</h3>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", minHeight: "160px", padding: "12px 20px 0" }}>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", width: "60px" }}>
                    <div style={{ color: "var(--text-secondary)", fontSize: "14.5px", fontWeight: 700 }}>{totalContacts}</div>
                    <div style={{ width: "100%", height: "100px", background: "var(--ink-3)", borderRadius: "4px 4px 0 0" }}></div>
                    <div style={{ fontSize: "12.5px", color: "var(--text-muted)" }}>Targeted</div>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", width: "60px" }}>
                    <div style={{ color: "var(--text-secondary)", fontSize: "14.5px", fontWeight: 700 }}>{sentCount}</div>
                    <div style={{ width: "100%", height: `${totalContacts > 0 ? Math.max((sentCount / totalContacts) * 100, sentCount > 0 ? 4 : 0) : 0}px`, background: "var(--plum)", borderRadius: "4px 4px 0 0" }}></div>
                    <div style={{ fontSize: "12.5px", color: "var(--text-muted)" }}>Sent</div>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", width: "60px" }}>
                    <div style={{ color: "var(--text-secondary)", fontSize: "14.5px", fontWeight: 700 }}>{deliveredCount}</div>
                    <div style={{ width: "100%", height: `${totalContacts > 0 ? Math.max((deliveredCount / totalContacts) * 100, deliveredCount > 0 ? 4 : 0) : 0}px`, background: "var(--green)", borderRadius: "4px 4px 0 0" }}></div>
                    <div style={{ fontSize: "12.5px", color: "var(--text-muted)" }}>Delivered</div>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", width: "60px" }}>
                    <div style={{ color: "var(--text-secondary)", fontSize: "14.5px", fontWeight: 700 }}>{readCount}</div>
                    <div style={{ width: "100%", height: `${totalContacts > 0 ? Math.max((readCount / totalContacts) * 100, readCount > 0 ? 4 : 0) : 0}px`, background: "var(--royal)", borderRadius: "4px 4px 0 0" }}></div>
                    <div style={{ fontSize: "12.5px", color: "var(--text-muted)" }}>Read</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Error Breakdown by Category with Quick Resend */}
            <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
              <div style={{ background: "#fff", padding: "24px", borderRadius: "12px", boxShadow: "var(--shadow-sm)", height: "100%" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                  <h3 style={{ fontSize: "16px", fontWeight: "600", margin: 0 }}>Why messages failed</h3>
                        {failedCount > 0 && (
                    <span style={{ background: "var(--red-soft)", color: "var(--red)", fontSize: "12.5px", fontWeight: "700", padding: "2px 8px", borderRadius: "10px" }}>
                      {failedCount} people
                    </span>
                  )}
                </div>
                <p style={{ fontSize: "13.5px", color: "var(--text-muted)", marginBottom: "16px" }}>
                  People who have not received it, by reason
                </p>

                {analyticsData.activeErrorCategories.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                    {analyticsData.activeErrorCategories.map((item) => (
                      <div key={item.key} style={{ padding: "14px", border: "1px solid var(--border-color)", borderRadius: "8px", background: "var(--canvas)" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "6px" }}>
                          <span style={{ fontWeight: "700", color: item.color, fontSize: "14.5px" }}>
                            {item.label} ({item.count})
                          </span>
                          <span style={{ fontSize: "12.5px", color: "var(--text-muted)", background: "#fff", padding: "2px 8px", borderRadius: "12px", border: "1px solid var(--border-color)", fontWeight: "600" }}>
                            {Math.round((item.count / failedCount) * 100)}% of failures
                          </span>
                        </div>
                        <div style={{ color: "var(--text-secondary)", fontSize: "13.5px", lineHeight: "1.4", marginBottom: "10px" }}>
                          {item.sample}
                        </div>
                        <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
                          <button
                            onClick={() => {
                              setFilter(item.key);
                              setActiveTab("messages");
                            }}
                            className="btn-secondary"
                            style={{ padding: "4px 10px", fontSize: "12.5px", background: "#fff" }}
                          >
                            View Recipients ({item.count})
                          </button>
                          {!["not-on-whatsapp", "unconfirmed"].includes(item.key) && <button
                            onClick={() => handleRetry(item.key)}
                            disabled={retrying}
                            className="btn-primary"
                            style={{ padding: "4px 10px", fontSize: "12.5px", background: item.color, borderColor: item.color }}
                          >
                            <RotateCw size={12} className={retrying ? "animate-spin" : ""} style={{ marginRight: "4px" }} />
                            Try again
                          </button>}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "40px 0", color: "var(--text-muted)" }}>
                    <CheckCircle2 size={32} color="var(--green)" style={{ opacity: 0.5, marginBottom: "12px" }} />
                    <p style={{ fontSize: "14.5px", fontWeight: "500" }}>No delivery failures</p>
                    <p style={{ fontSize: "13.5px" }}>All messages were processed successfully via the Meta API.</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
      {showResumeModal && campaign && (
        <ResumeModal
          campaign={campaign}
          remainingCount={Number(campaign.unsent_count) || 0}
          defaultBatchSize={resumeBatchSize}
          defaultSendNow={campaign.status === "scheduled"}
          onSubmit={handleResumeCampaign}
          onClose={() => setShowResumeModal(false)}
        />
      )}
    </div>
  );
}
