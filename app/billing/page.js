"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  Wallet,
  TrendingDown,
  TrendingUp,
  RefreshCw,
  PlusCircle,
  Search,
  Filter,
  ArrowUpRight,
  ArrowDownLeft,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Phone,
  User,
  Calendar,
  X,
  CreditCard,
  Zap,
} from "lucide-react";
import {
  getBillingSummary,
  getBillingTransactions,
  rechargeClientWallet,
  getClientsDropdown,
  getAdminBillingClients,
  getMe,
  newRequestKey,
} from "../lib/api";
import { getSocket } from "../lib/socket";
import LoadError from "../components/LoadError";
import { useToast } from "../components/ToastProvider";

// Message rates can be fractions of a paisa, so show up to four decimals when they matter
const formatCurrency = (val) =>
  (parseFloat(val) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 4 });

export default function BillingPage() {
  const router = useRouter();
  const { showSuccess, showError } = useToast();

  const [isBlocked, setIsBlocked] = useState(false);
  const [summary, setSummary] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  // Filters
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [selectedType, setSelectedType] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Master Admin State & Money Management
  const [isMasterAdmin, setIsMasterAdmin] = useState(false);
  const [isRechargeModalOpen, setIsRechargeModalOpen] = useState(false);
  const [clients, setClients] = useState([]);
  const [selectedAdminClientId, setSelectedAdminClientId] = useState("all");
  const [adminClientsList, setAdminClientsList] = useState([]);
  const [rechargeClientId, setRechargeClientId] = useState("");
  const [rechargeAmount, setRechargeAmount] = useState("500");
  const [rechargeAction, setRechargeAction] = useState("add"); // "add" | "deduct"
  const [rechargeDescription, setRechargeDescription] = useState("");
  const [submittingRecharge, setSubmittingRecharge] = useState(false);
  const rechargeKey = useRef(null);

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

      if (!isMaster) {
        if (user && user.show_billing === false) {
          setIsBlocked(true);
          window.location.replace("/dashboard");
          return;
        }

        getMe()
          .then((res) => {
            if (res.data?.user) {
              const u = res.data.user;
              const isUserMaster = u.role === "master_admin" || u.username?.toLowerCase() === "piyushassudani";
              if (!isUserMaster && u.show_billing === false) {
                setIsBlocked(true);
                const updated = { ...user, show_billing: false };
                localStorage.setItem("user", JSON.stringify(updated));
                window.dispatchEvent(new Event("storage"));
                window.dispatchEvent(new Event("billing_visibility_update"));
                window.location.replace("/dashboard");
              }
            }
          })
          .catch(() => {});
      }

      if (isMaster) {
        getClientsDropdown()
          .then((res) => {
            const rawList = res.data?.clients || (Array.isArray(res.data) ? res.data : []);
            const list = rawList.filter(
              (c) => c.role !== "master_admin" && c.username?.toLowerCase() !== "piyushassudani"
            );
            setClients(list);
            const activeId = localStorage.getItem("active_client_id");
            if (activeId) {
              setRechargeClientId(activeId);
            } else if (list.length > 0) {
              setRechargeClientId(list[0].id);
            }
          })
          .catch(() => {});

        getAdminBillingClients()
          .then((res) => setAdminClientsList(res.data?.clients || []))
          .catch(() => {});
      }
    } catch (e) {}
  }, []);

  const loadBillingData = useCallback(async (isRefresh = false, isSilent = false) => {
    if (isRefresh) setRefreshing(true);
    else if (!isSilent) setLoading(true);

    try {
      const sumParams = {};
      const txParams = {
        category: selectedCategory,
        type: selectedType,
        search: searchQuery,
        limit: 100,
      };

      if (selectedAdminClientId !== "all") {
        sumParams.client_id = selectedAdminClientId;
        txParams.client_id = selectedAdminClientId;
      }

      const [sumRes, txRes] = await Promise.all([
        getBillingSummary(sumParams),
        getBillingTransactions(txParams),
      ]);

      setLoadError("");
      setSummary(sumRes.data);
      setTransactions(txRes.data.transactions || []);
      setTotalCount(txRes.data.total || 0);

      if (isRefresh) {
        showSuccess("Wallet is up to date.");
      }
    } catch (err) {
      console.error("Failed to load billing:", err);
      if (err.response?.status === 403) {
        setIsBlocked(true);
        try {
          const userStr = localStorage.getItem("user");
          if (userStr) {
            const user = JSON.parse(userStr);
            user.show_billing = false;
            localStorage.setItem("user", JSON.stringify(user));
            window.dispatchEvent(new Event("storage"));
            window.dispatchEvent(new Event("billing_visibility_update"));
          }
        } catch (e) {}
        window.location.replace("/dashboard");
        return;
      }
      if (!isSilent) setLoadError(err.response?.data?.error || "The wallet did not load.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedCategory, selectedType, searchQuery, selectedAdminClientId, showSuccess, showError]);

  useEffect(() => {
    loadBillingData();
  }, [loadBillingData]);

  // Real-time Socket.io Updates for wallet changes & new messages
  useEffect(() => {
    const socket = getSocket();

    // A running campaign sends many events a second: refresh quietly, at most every 5 seconds
    let timer = null;
    const handleUpdate = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        refreshQuietly();
      }, 5000);
    };
    const refreshQuietly = () => {
      loadBillingData(false, true);
      if (isMasterAdmin) {
        getAdminBillingClients()
          .then((res) => setAdminClientsList(res.data?.clients || []))
          .catch(() => {});
      }
    };

    const handleVisibility = (data) => {
      try {
        const userStr = typeof window !== "undefined" ? localStorage.getItem("user") : null;
        const user = userStr ? JSON.parse(userStr) : null;
        if (user && [user.id, user.parent_client_id].includes(data.user_id) && !data.show_billing) {
          showError("Billing dashboard access has been disabled by administrator.");
          router.push("/dashboard");
        }
      } catch (e) {}
    };

    socket.on("wallet_updated", handleUpdate);
    socket.on("new_message", handleUpdate);
    socket.on("campaign_progress", handleUpdate);
    socket.on("billing_visibility_changed", handleVisibility);

    return () => {
      clearTimeout(timer);
      socket.off("wallet_updated", handleUpdate);
      socket.off("new_message", handleUpdate);
      socket.off("campaign_progress", handleUpdate);
      socket.off("billing_visibility_changed", handleVisibility);
    };
  }, [loadBillingData, isMasterAdmin, router, showError]);

  const handleRechargeSubmit = async (e) => {
    e.preventDefault();
    if (!rechargeClientId) {
      showError("Please select a client account.");
      return;
    }

    const amt = parseFloat(rechargeAmount);
    if (isNaN(amt) || amt <= 0) {
      showError("Please enter a valid positive amount.");
      return;
    }

    setSubmittingRecharge(true);
    // Retrying the same recharge after a network error must not add the money twice
    const details = [rechargeClientId, amt, rechargeAction, rechargeDescription.trim()].join("|");
    if (rechargeKey.current?.details !== details) rechargeKey.current = { details, key: newRequestKey() };
    try {
      const isDeduct = rechargeAction === "deduct";
      const res = await rechargeClientWallet({
        user_id: rechargeClientId,
        amount: amt,
        description:
          rechargeDescription.trim() ||
          (isDeduct
            ? `Admin Fund Deduction (-₹${amt.toFixed(2)})`
            : `Wallet recharge (+₹${amt.toFixed(2)})`),
        action: rechargeAction,
      }, rechargeKey.current.key);
      rechargeKey.current = null;

      showSuccess(res.data?.message || (isDeduct ? "Funds deducted successfully!" : "Wallet credited successfully!"));
      setIsRechargeModalOpen(false);
      setRechargeDescription("");
      loadBillingData(true);
    } catch (err) {
      showError(err.response?.data?.error || "Failed to process fund adjustment.");
    } finally {
      setSubmittingRecharge(false);
    }
  };

  const getCategoryBadge = (cat) => {
    const c = (cat || "").toLowerCase();
    switch (c) {
      case "marketing":
        return { label: "Marketing", bg: "var(--plum-soft)", color: "var(--plum)", border: "var(--plum-line)" };
      case "utility":
        return { label: "Utility", bg: "var(--royal-soft)", color: "var(--royal)", border: "var(--royal-line)" };
      case "authentication":
        return { label: "Auth / OTP", bg: "var(--gold-soft)", color: "var(--gold)", border: "var(--gold-line)" };
      case "service":
      default:
        return { label: "Service / Chat", bg: "var(--green-soft)", color: "var(--green)", border: "var(--green-line)" };
    }
  };

  if (isBlocked) {
    return null;
  }

  return (
    <div className="page-container overview">
      {loadError && <LoadError text={loadError} onRetry={() => loadBillingData()} />}
      {/* Header Bar */}
      <div
        className="page-header"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: "14px",
          marginBottom: "22px",
          padding: 0,
        }}
      >
        <div>
          <h1 className="page-title" style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            Wallet
          </h1>
          <p style={{ fontSize: "14px", color: "var(--text-muted)", margin: "4px 0 0" }}>
            Your balance, what each message cost, and every recharge.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          {isMasterAdmin && (
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <label style={{ fontSize: "12.5px", fontWeight: "600", color: "var(--text-secondary)" }}>Client</label>
              <select
                value={selectedAdminClientId}
                onChange={(e) => setSelectedAdminClientId(e.target.value)}
                style={{
                  padding: "8px 12px",
                  borderRadius: "10px",
                  border: "1px solid var(--border-color, var(--line-strong))",
                  background: "#ffffff",
                  fontSize: "13.5px",
                  fontWeight: "600",
                  color: "var(--text-primary)",
                  cursor: "pointer",
                }}
              >
                <option value="all">All clients</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.username}
                  </option>
                ))}
              </select>
            </div>
          )}

          {isMasterAdmin && (
            <button
              type="button"
              onClick={() => setIsRechargeModalOpen(true)}
              className="btn-primary"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                fontSize: "13.5px",
                padding: "9px 16px",
                borderRadius: "10px",
                background: "var(--royal)",
                boxShadow: "var(--shadow-sm)",
              }}
            >
              <PlusCircle size={16} />
              <span>Add money</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => loadBillingData(true)}
            disabled={refreshing || loading}
            className="btn-secondary"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              fontSize: "13.5px",
              padding: "9px 14px",
              borderRadius: "10px",
            }}
          >
            <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Top 3 Summary Metric Cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
          gap: "16px",
          marginBottom: "24px",
        }}
      >
        {/* Card 1: Balance Balance */}
        <div
          style={{
            background: "var(--royal)",
            borderRadius: "16px",
            padding: "20px 24px",
            color: "#ffffff",
            boxShadow: "var(--shadow-sm)",
            position: "relative",
            overflow: "hidden",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "8px" }}>
            <span style={{ fontSize: "12.5px", fontWeight: 700, opacity: 0.85 }}>
              Balance
            </span>
            <span
              style={{
                fontSize: "12px",
                fontWeight: 700,
                padding: "3px 8px",
                borderRadius: "20px",
                background: "#ffffff",
                color: (summary?.wallet_balance || 0) > 10 ? "var(--green)" : "var(--red)",
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
              }}
            >
              <span style={{ width: "6px", height: "6px", borderRadius: "50%", background: (summary?.wallet_balance || 0) > 10 ? "var(--green)" : "var(--red)" }} />
              {(summary?.wallet_balance || 0) > 10 ? "Enough to send" : "Running low"}
            </span>
          </div>

          <div style={{ fontSize: "32px", fontWeight: 700, margin: "6px 0", letterSpacing: "-0.5px" }}>
            ₹{formatCurrency(summary?.wallet_balance)}
          </div>

          <p style={{ margin: 0, fontSize: "12.5px", opacity: 0.8, lineHeight: 1.4 }}>
            Messages are paid from this balance. If one is not delivered, the money comes back.
          </p>
        </div>

        {/* Card 2: Total Spent */}
        <div
          style={{
            background: "#ffffff",
            border: "1px solid var(--line)",
            borderRadius: "16px",
            padding: "20px 24px",
            boxShadow: "var(--shadow-sm)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px", color: "var(--ink-3)" }}>
            <TrendingDown size={16} color="var(--red)" />
            <span style={{ fontSize: "12.5px", fontWeight: 700 }}>
              Spent on messages
            </span>
          </div>
          <div style={{ fontSize: "28px", fontWeight: 700, color: "var(--ink)", margin: "6px 0" }}>
            ₹{formatCurrency(summary?.total_spent)}
          </div>
          <p style={{ margin: 0, fontSize: "12.5px", color: "var(--ink-3)" }}>
            Refunds for undelivered messages are not counted.
          </p>
        </div>

        {/* Card 3: Total Messages Sent */}
        <div
          style={{
            background: "#ffffff",
            border: "1px solid var(--line)",
            borderRadius: "16px",
            padding: "20px 24px",
            boxShadow: "var(--shadow-sm)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px", color: "var(--ink-3)" }}>
            <Zap size={16} color="var(--royal)" />
            <span style={{ fontSize: "12.5px", fontWeight: 700 }}>
              Messages sent
            </span>
          </div>
          <div style={{ fontSize: "28px", fontWeight: 700, color: "var(--ink)", margin: "6px 0" }}>
            {(summary?.total_messages_sent || 0).toLocaleString("en-IN")}
          </div>
          <p style={{ margin: 0, fontSize: "12.5px", color: "var(--ink-3)" }}>
            Campaigns, templates and chat replies.
          </p>
        </div>
      </div>

      {/* Master Admin Client Wallets & Money Management Overview */}
      {isMasterAdmin && adminClientsList.length > 0 && (
        <div
          style={{
            background: "#ffffff",
            borderRadius: "16px",
            border: "1px solid var(--border-color, var(--line))",
            padding: "20px 24px",
            marginBottom: "24px",
            boxShadow: "var(--shadow-sm)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
            <div>
              <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: "var(--text-primary)" }}>
                Client wallets
              </h3>
              <p style={{ margin: "2px 0 0", fontSize: "13px", color: "var(--text-muted)" }}>
                Balance and spend for each client.
              </p>
            </div>
          </div>

          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13.5px" }}>
              <thead>
                <tr style={{ borderBottom: "2px solid var(--sunken)", background: "var(--canvas)" }}>
                  <th style={{ padding: "8px 12px", textAlign: "left", color: "var(--ink-3)", fontWeight: 700, fontSize: "12px" }}>Client</th>
                  <th style={{ padding: "8px 12px", textAlign: "right", color: "var(--ink-3)", fontWeight: 700, fontSize: "12px" }}>Balance</th>
                  <th style={{ padding: "8px 12px", textAlign: "right", color: "var(--ink-3)", fontWeight: 700, fontSize: "12px" }}>Spent</th>
                  <th style={{ padding: "8px 12px", textAlign: "center", color: "var(--ink-3)", fontWeight: 700, fontSize: "12px" }}>Messages</th>
                  <th style={{ padding: "8px 12px", textAlign: "right", color: "var(--ink-3)", fontWeight: 700, fontSize: "12px" }}>Change balance</th>
                </tr>
              </thead>
              <tbody>
                {adminClientsList.map((cl) => (
                  <tr key={cl.id} style={{ borderBottom: "1px solid var(--sunken)" }}>
                    <td style={{ padding: "12px", fontWeight: 700, color: "var(--ink)" }}>
                      {cl.username}
                    </td>
                    <td style={{ padding: "12px", textAlign: "right", fontWeight: 700, color: "var(--green)", fontSize: "14.5px" }}>
                      ₹{formatCurrency(cl.wallet_balance)}
                    </td>
                    <td style={{ padding: "12px", textAlign: "right", fontWeight: 600, color: "var(--ink-3)" }}>
                      ₹{formatCurrency(cl.total_spent)}
                    </td>
                    <td style={{ padding: "12px", textAlign: "center", fontWeight: 600, color: "var(--ink)" }}>
                      {cl.total_messages || 0}
                    </td>
                    <td style={{ padding: "12px", textAlign: "right" }}>
                      <div style={{ display: "inline-flex", gap: "6px" }}>
                        <button
                          type="button"
                          onClick={() => {
                            setRechargeClientId(cl.id);
                            setRechargeAction("add");
                            setIsRechargeModalOpen(true);
                          }}
                          style={{
                            padding: "6px 12px",
                            borderRadius: "8px",
                            border: "none",
                            background: "var(--royal)",
                            color: "#ffffff",
                            fontSize: "12.5px",
                            fontWeight: 600,
                            cursor: "pointer",
                          }}
                        >
                          Add
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRechargeClientId(cl.id);
                            setRechargeAction("deduct");
                            setIsRechargeModalOpen(true);
                          }}
                          style={{
                            padding: "6px 12px",
                            borderRadius: "8px",
                            border: "1px solid var(--red-line)",
                            background: "var(--red-soft)",
                            color: "var(--red)",
                            fontSize: "12.5px",
                            fontWeight: 600,
                            cursor: "pointer",
                          }}
                        >
                          Deduct
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Transactions Ledger Card */}
      <div
        style={{
          background: "#ffffff",
          border: "1px solid var(--line)",
          borderRadius: "16px",
          padding: "20px",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        {/* Ledger Header & Filters */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "14px",
            marginBottom: "18px",
          }}
        >
          <div>
            <h2 style={{ fontSize: "16px", fontWeight: 700, color: "var(--ink)", margin: 0 }}>
              Statement
            </h2>
            <p style={{ fontSize: "12.5px", color: "var(--ink-3)", margin: "2px 0 0" }}>
              {totalCount.toLocaleString("en-IN")} entries: messages, refunds and recharges
            </p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            {/* Search Input */}
            <div style={{ position: "relative" }}>
              <Search
                size={14}
                style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", color: "var(--ink-3)" }}
              />
              <input
                type="text"
                placeholder="Search phone or name..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  padding: "7px 12px 7px 32px",
                  borderRadius: "8px",
                  border: "1px solid var(--line-strong)",
                  fontSize: "13px",
                  width: "210px",
                }}
              />
            </div>

            {/* Category Filter */}
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              style={{
                padding: "7px 12px",
                borderRadius: "8px",
                border: "1px solid var(--line-strong)",
                fontSize: "13px",
                fontWeight: 600,
                color: "var(--ink-2)",
                background: "var(--canvas)",
              }}
            >
              <option value="all">All categories</option>
              <option value="marketing">Marketing Messages</option>
              <option value="utility">Utility Updates</option>
              <option value="service">Live Chat / Service</option>
              <option value="authentication">Authentication / OTP</option>
            </select>

            {/* Type Filter */}
            <select
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value)}
              style={{
                padding: "7px 12px",
                borderRadius: "8px",
                border: "1px solid var(--line-strong)",
                fontSize: "13px",
                fontWeight: 600,
                color: "var(--ink-2)",
                background: "var(--canvas)",
              }}
            >
              <option value="all">All types</option>
              <option value="debit">Deductions Only</option>
              <option value="credit">Wallet Recharges</option>
              <option value="refund">Refunds</option>
            </select>
          </div>
        </div>

        {/* Ledger Table */}
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13.5px" }}>
            <thead>
              <tr style={{ borderBottom: "2px solid var(--sunken)", background: "var(--canvas)" }}>
                <th style={{ padding: "10px 12px", textAlign: "left", color: "var(--ink-3)", fontWeight: 700, fontSize: "12.5px" }}>Date</th>
                {isMasterAdmin && (
                  <th style={{ padding: "10px 12px", textAlign: "left", color: "var(--ink-3)", fontWeight: 700, fontSize: "12.5px" }}>Client</th>
                )}
                <th style={{ padding: "10px 12px", textAlign: "left", color: "var(--ink-3)", fontWeight: 700, fontSize: "12.5px" }}>Sent to</th>
                <th style={{ padding: "10px 12px", textAlign: "left", color: "var(--ink-3)", fontWeight: 700, fontSize: "12.5px" }}>Category</th>
                <th style={{ padding: "10px 12px", textAlign: "left", color: "var(--ink-3)", fontWeight: 700, fontSize: "12.5px" }}>Description</th>
                <th style={{ padding: "10px 12px", textAlign: "right", color: "var(--ink-3)", fontWeight: 700, fontSize: "12.5px" }}>Amount</th>
                <th style={{ padding: "10px 12px", textAlign: "right", color: "var(--ink-3)", fontWeight: 700, fontSize: "12.5px" }}>Balance</th>
                <th style={{ padding: "10px 12px", textAlign: "center", color: "var(--ink-3)", fontWeight: 700, fontSize: "12.5px" }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={isMasterAdmin ? 8 : 7} style={{ padding: "40px", textAlign: "center", color: "var(--ink-3)" }}>
                    Loading statement...
                  </td>
                </tr>
              ) : transactions.length === 0 ? (
                <tr>
                  <td colSpan={isMasterAdmin ? 8 : 7} style={{ padding: "40px", textAlign: "center", color: "var(--ink-3)" }}>
                    No entries match these filters.
                  </td>
                </tr>
              ) : (
                transactions.map((tx) => {
                  const isDebit = tx.type === "debit";
                  const isCredit = tx.type === "credit";
                  const isRefund = tx.type === "refund";
                  const catBadge = getCategoryBadge(tx.category);

                  const formattedDate = new Date(tx.created_at).toLocaleString("en-IN", {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  });

                  return (
                    <tr key={tx.id} style={{ borderBottom: "1px solid var(--sunken)" }}>
                      {/* Date */}
                      <td style={{ padding: "12px", color: "var(--ink-3)", whiteSpace: "nowrap", fontSize: "12.5px" }}>
                        {formattedDate}
                      </td>

                      {/* Client (Master Admin View) */}
                      {isMasterAdmin && (
                        <td style={{ padding: "12px", whiteSpace: "nowrap" }}>
                          <span
                            style={{
                              fontSize: "12px",
                              fontWeight: 700,
                              padding: "2px 8px",
                              borderRadius: "6px",
                              background: "var(--royal-soft)",
                              color: "var(--royal)",
                            }}
                          >
                            {tx.client_username || "No client"}
                          </span>
                        </td>
                      )}

                      {/* Recipient */}
                      <td style={{ padding: "12px", whiteSpace: "nowrap" }}>
                        {tx.recipient_phone ? (
                          <div>
                            <div style={{ fontWeight: 700, color: "var(--ink)" }}>
                              {tx.recipient_name || tx.recipient_phone}
                            </div>
                            {tx.recipient_name && (
                              <div style={{ fontSize: "12px", color: "var(--ink-3)" }}>{tx.recipient_phone}</div>
                            )}
                          </div>
                        ) : (
                          <span style={{ color: "var(--ink-3)", fontSize: "12.5px" }}>Recharge by admin</span>
                        )}
                      </td>

                      {/* Category Badge */}
                      <td style={{ padding: "12px", whiteSpace: "nowrap" }}>
                        <span
                          style={{
                            fontSize: "12px",
                            fontWeight: 700,
                            padding: "3px 8px",
                            borderRadius: "12px",
                            background: catBadge.bg,
                            color: catBadge.color,
                            border: `1px solid ${catBadge.border}`,
                          }}
                        >
                          {catBadge.label}
                        </span>
                      </td>

                      {/* Description */}
                      <td style={{ padding: "12px", color: "var(--ink-2)", maxWidth: "260px" }}>
                        <div style={{ fontSize: "13px", fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {tx.description || "Message dispatch"}
                        </div>
                      </td>

                      {/* Amount */}
                      <td style={{ padding: "12px", textAlign: "right", whiteSpace: "nowrap" }}>
                        <span
                          style={{
                            fontWeight: 700,
                            fontSize: "14px",
                            color: isDebit ? "var(--red)" : "var(--green)",
                          }}
                        >
                          {isDebit ? `-₹${formatCurrency(tx.amount)}` : `+₹${formatCurrency(tx.amount)}`}
                        </span>
                      </td>

                      {/* Balance */}
                      <td style={{ padding: "12px", textAlign: "right", whiteSpace: "nowrap", fontWeight: 600, color: "var(--ink)" }}>
                        ₹{formatCurrency(tx.balance_after)}
                      </td>

                      {/* Status */}
                      <td style={{ padding: "12px", textAlign: "center", whiteSpace: "nowrap" }}>
                        <span
                          style={{
                            fontSize: "12px",
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: "10px",
                            background: tx.status === "refunded" ? "var(--red-soft)" : "var(--green-soft)",
                            color: tx.status === "refunded" ? "var(--red)" : "var(--green)",
                          }}
                        >
                          {tx.status === "refunded" ? "Refunded" : "Completed"}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Master Admin Recharge Modal */}
      {isRechargeModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.5)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "20px",
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "16px",
              maxWidth: "460px",
              width: "100%",
              padding: "24px",
              boxShadow: "var(--shadow-lg)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "18px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <div style={{ width: "36px", height: "36px", borderRadius: "10px", background: rechargeAction === "deduct" ? "var(--red-soft)" : "var(--royal-soft)", display: "flex", alignItems: "center", justifyContent: "center", color: rechargeAction === "deduct" ? "var(--red)" : "var(--royal)" }}>
                  <PlusCircle size={20} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: "var(--ink)" }}>
                    {rechargeAction === "deduct" ? "Deduct money" : "Add money"}
                  </h3>
                  <p style={{ margin: 0, fontSize: "12.5px", color: "var(--ink-3)" }}>
                    {rechargeAction === "deduct" ? "Reduces this client's balance." : "Adds to this client's balance."}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsRechargeModalOpen(false)}
                style={{ background: "none", border: "none", cursor: "pointer", color: "var(--ink-3)" }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Action Mode Toggle */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px", background: "var(--sunken)", padding: "4px", borderRadius: "10px", marginBottom: "16px" }}>
              <button
                type="button"
                onClick={() => setRechargeAction("add")}
                style={{
                  padding: "8px 12px",
                  borderRadius: "8px",
                  border: "none",
                  fontSize: "13px",
                  fontWeight: 700,
                  cursor: "pointer",
                  background: rechargeAction === "add" ? "var(--royal)" : "transparent",
                  color: rechargeAction === "add" ? "#ffffff" : "var(--ink-3)",
                  transition: "all 0.15s ease",
                }}
              >
                Add money
              </button>
              <button
                type="button"
                onClick={() => setRechargeAction("deduct")}
                style={{
                  padding: "8px 12px",
                  borderRadius: "8px",
                  border: "none",
                  fontSize: "13px",
                  fontWeight: 700,
                  cursor: "pointer",
                  background: rechargeAction === "deduct" ? "var(--red)" : "transparent",
                  color: rechargeAction === "deduct" ? "#ffffff" : "var(--ink-3)",
                  transition: "all 0.15s ease",
                }}
              >
                Deduct money
              </button>
            </div>

            <form onSubmit={handleRechargeSubmit}>
              {/* Select Client */}
              <div style={{ marginBottom: "16px" }}>
                <label style={{ display: "block", fontSize: "13px", fontWeight: 700, marginBottom: "6px", color: "var(--ink)" }}>
                  Client
                </label>
                <select
                  value={rechargeClientId}
                  onChange={(e) => setRechargeClientId(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "10px 12px",
                    borderRadius: "10px",
                    border: "1px solid var(--line-strong)",
                    fontSize: "14px",
                    fontWeight: 600,
                    color: "var(--ink)",
                    background: "var(--canvas)",
                  }}
                  required
                >
                  <option value="">Choose a client</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.username}
                    </option>
                  ))}
                </select>
              </div>

              {/* Amount Input */}
              <div style={{ marginBottom: "16px" }}>
                <label style={{ display: "block", fontSize: "13px", fontWeight: 700, marginBottom: "6px", color: "var(--ink)" }}>
                  {rechargeAction === "deduct" ? "Amount in ₹" : "Amount in ₹"}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={rechargeAmount}
                  onChange={(e) => setRechargeAmount(e.target.value)}
                  placeholder="e.g. 500"
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    borderRadius: "10px",
                    border: "1px solid var(--line-strong)",
                    fontSize: "16px",
                    fontWeight: 700,
                    color: rechargeAction === "deduct" ? "var(--red)" : "var(--royal)",
                  }}
                  required
                />
                {/* Quick Chips */}
                <div style={{ display: "flex", gap: "8px", marginTop: "8px" }}>
                  {[100, 200, 500, 1000, 2000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setRechargeAmount(String(amt))}
                      style={{
                        padding: "4px 10px",
                        borderRadius: "8px",
                        fontSize: "12.5px",
                        fontWeight: 700,
                        background: rechargeAmount === String(amt) ? (rechargeAction === "deduct" ? "var(--red)" : "var(--royal)") : "var(--sunken)",
                        color: rechargeAmount === String(amt) ? "#ffffff" : "var(--ink-2)",
                        border: "1px solid var(--line)",
                        cursor: "pointer",
                      }}
                    >
                      {rechargeAction === "deduct" ? `-₹${amt}` : `+₹${amt}`}
                    </button>
                  ))}
                </div>
              </div>

              {/* Note / Description */}
              <div style={{ marginBottom: "20px" }}>
                <label style={{ display: "block", fontSize: "13px", fontWeight: 700, marginBottom: "6px", color: "var(--ink)" }}>
                  {rechargeAction === "deduct" ? "Reason (optional)" : "Note (optional)"}
                </label>
                <input
                  type="text"
                  value={rechargeDescription}
                  onChange={(e) => setRechargeDescription(e.target.value)}
                  placeholder={rechargeAction === "deduct" ? "e.g. Balance correction or refund adjustment" : "e.g. Diwali Marketing Campaign Recharge"}
                  style={{
                    width: "100%",
                    padding: "9px 12px",
                    borderRadius: "10px",
                    border: "1px solid var(--line-strong)",
                    fontSize: "13.5px",
                  }}
                />
              </div>

              {/* Action Buttons */}
              <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={() => setIsRechargeModalOpen(false)}
                  className="btn-secondary"
                  style={{ padding: "9px 16px", fontSize: "13.5px" }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingRecharge}
                  className="btn-primary"
                  style={{
                    padding: "9px 20px",
                    fontSize: "13.5px",
                    fontWeight: 700,
                    background: rechargeAction === "deduct"
                      ? "var(--red)"
                      : "var(--royal)",
                  }}
                >
                  {submittingRecharge
                    ? "Processing..."
                    : rechargeAction === "deduct"
                    ? "Deduct money"
                    : "Add money"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

