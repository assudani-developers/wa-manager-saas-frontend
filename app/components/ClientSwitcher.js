"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { ChevronDown, Check, Eye, X } from "lucide-react";
import { getClientsDropdown } from "../lib/api";
import { isMasterUser } from "../lib/session";

/** Master admin only: choose which client's workspace is on screen. */
export default function ClientSwitcher() {
  const pathname = usePathname();
  const [isMaster, setIsMaster] = useState(false);
  const [clients, setClients] = useState([]);
  const [active, setActive] = useState(null);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (pathname === "/login") return;
    const master = isMasterUser();
    setIsMaster(master);
    setIsOpen(false);
    const id = localStorage.getItem("active_client_id");
    setActive(id ? { id, name: localStorage.getItem("active_client_name") } : null);
  }, [pathname]);

  // Loaded when the menu opens, so new clients appear straight away
  useEffect(() => {
    if (!isMaster || !isOpen) return;
    getClientsDropdown()
      .then((res) => setClients((res.data?.clients || []).filter((c) => !isMasterUser(c))))
      .catch((err) => console.warn("Could not load clients:", err.message));
  }, [isMaster, isOpen]);

  if (!isMaster || pathname === "/login" || pathname === "/privacy" || (pathname === "/users" && !active)) return null;

  const select = (client) => {
    if (client) {
      localStorage.setItem("active_client_id", client.id);
      localStorage.setItem("active_client_name", client.username);
      localStorage.setItem("active_client_mode", client.whatsapp_mode || "company");
    } else {
      ["active_client_id", "active_client_name", "active_client_mode"].forEach((k) => localStorage.removeItem(k));
    }
    window.location.reload();
  };

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "12px",
        padding: "8px 32px",
        flexShrink: 0,
        fontSize: "14px",
        color: active ? "var(--ink)" : "var(--ink-2)",
        background: active ? "var(--gold-soft)" : "var(--surface)",
        borderBottom: `1px solid ${active ? "var(--gold-line)" : "var(--line)"}`,
      }}
      className="client-bar"
    >
      <span style={{ display: "inline-flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
        {active && <Eye size={16} color="var(--gold)" />}
        <span className="one-line">
          {active ? (
            <>
              You are inside <strong style={{ fontWeight: 600 }}>{active.name}</strong>
            </>
          ) : (
            "Showing all clients"
          )}
        </span>
      </span>

      <div style={{ display: "flex", gap: "8px", position: "relative", flexShrink: 0 }}>
        <button
          type="button"
          className="btn-secondary"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
          style={{ minHeight: "34px", padding: "5px 12px", fontSize: "13.5px" }}
        >
          {active ? "Switch client" : "Open a client"}
          <ChevronDown size={15} />
        </button>
        {active && (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => select(null)}
            style={{ minHeight: "34px", padding: "5px 12px", fontSize: "13.5px" }}
          >
            <X size={15} /> Leave
          </button>
        )}

        {isOpen && (
          <>
            <div onClick={() => setIsOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 999 }} />
            <div className="menu">
              <button type="button" className="menu-item" aria-current={!active} onClick={() => select(null)}>
                All clients
                {!active && <Check size={16} />}
              </button>
              <div style={{ maxHeight: "300px", overflowY: "auto", borderTop: "1px solid var(--line)", borderBottom: "1px solid var(--line)", margin: "4px 0", padding: "4px 0" }}>
                {clients.map((client) => (
                  <button
                    key={client.id}
                    type="button"
                    className="menu-item"
                    aria-current={active?.id === client.id}
                    onClick={() => select(client)}
                  >
                    <span>
                      {client.username}
                      <span style={{ display: "block", fontSize: "13px", fontWeight: 400, color: "var(--ink-3)" }}>
                        {client.whatsapp_mode === "personal"
                          ? client.meta_display_phone_number || "Own WhatsApp number"
                          : "Company number"}
                      </span>
                    </span>
                    {active?.id === client.id && <Check size={16} />}
                  </button>
                ))}
              </div>
              <Link href="/users" className="menu-item" style={{ textDecoration: "none", color: "var(--royal)" }}>
                Manage client accounts
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
