"use client";

import { useState, useEffect } from "react";
import { X } from "lucide-react";
import { getAccountHealth } from "../lib/api";

const QUALITY = {
  GREEN: { label: "High", color: "var(--green)" },
  YELLOW: { label: "Medium", color: "var(--gold)" },
  RED: { label: "Low", color: "var(--red)" },
};

// TIER_1K, TIER_100K, TIER_UNLIMITED
const describeLimit = (tier) => {
  const value = String(tier || "").replace("TIER_", "");
  if (!value) return "Not reported by Meta";
  return value === "UNLIMITED" ? "Unlimited" : `${value} customers per day`;
};

function HealthDetails() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    getAccountHealth()
      .then((res) => active && setData(res.data))
      .catch((err) => active && setError(err.response?.data?.error || "Could not reach the server. Check your connection and try again."));
    return () => {
      active = false;
    };
  }, []);

  if (error) return <p className="window-warning-text" role="alert">{error}</p>;
  if (!data) {
    return (
      <div style={{ display: "flex", justifyContent: "center", padding: "32px" }}>
        <div className="loading-spinner" />
      </div>
    );
  }

  const quality = QUALITY[data.quality_rating?.toUpperCase()];
  const connected = data.status === "CONNECTED";
  const rows = [
    ["Business name", data.verified_name || "Not verified yet"],
    ["Number", data.display_phone_number || "Not available"],
    ["Connection", data.status ? (connected ? "Connected" : data.status.toLowerCase().replace(/_/g, " ")) : "Not reported by Meta", data.status ? (connected ? "var(--green)" : "var(--red)") : undefined],
    ["Message quality", quality?.label || "Not rated yet", quality?.color],
    ["Sending limit", describeLimit(data.messaging_limit_tier)],
  ];

  return (
    <div>
      {rows.map(([label, value, color]) => (
        <div className="fact-row" key={label}>
          <span>{label}</span>
          <b style={{ fontSize: "15px", color, textAlign: "right" }}>{value}</b>
        </div>
      ))}
    </div>
  );
}

export default function AccountHealthModal({ isOpen, onClose }) {
  if (!isOpen) return null;
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="WhatsApp number status" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "16px" }}>
          <h2 className="modal-title" style={{ margin: "0 0 14px" }}>WhatsApp number status</h2>
          <button type="button" onClick={onClose} aria-label="Close" style={{ background: "none", border: 0, cursor: "pointer", color: "var(--ink-3)", padding: "4px" }}>
            <X size={20} />
          </button>
        </div>
        <HealthDetails />
      </div>
    </div>
  );
}
