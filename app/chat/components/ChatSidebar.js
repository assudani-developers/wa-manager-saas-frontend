"use client";

import { Search, UserPlus } from "lucide-react";
import ContactItem from "./ContactItem";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
  { key: "read", label: "Read" },
  { key: "window_open", label: "Window Open" },
];

export default function ChatSidebar({
  contacts,
  selectedContact,
  onSelectContact,
  searchQuery,
  onSearchChange,
  activeFilter,
  onFilterChange,
  loading,
  isMasterAdmin = false,
  adminScope = "all",
  onScopeChange,
  clientsList = [],
  adminClientFilter = "all",
  onClientFilterChange,
  onOpenNewChat,
}) {
  return (
    <aside className="chat-sidebar">
      <div className="chat-sidebar-header">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
          <h1 className="chat-sidebar-title" style={{ margin: 0 }}>Chats</h1>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <button
              type="button"
              onClick={() => onOpenNewChat?.()}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                padding: "5px 10px",
                borderRadius: "8px",
                background: "var(--accent, var(--royal))",
                color: "#ffffff",
                border: "none",
                fontSize: "12.5px",
                fontWeight: "600",
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
              title="Start a new 1-to-1 WhatsApp conversation"
            >
              <UserPlus size={14} />
              <span>New Chat</span>
            </button>
            {isMasterAdmin && (
              <span
                style={{
                  fontSize: "12px",
                  fontWeight: "600",
                  padding: "2px 8px",
                  borderRadius: "12px",
                  background: "var(--royal-soft)",
                  color: "var(--royal)",
                }}
              >
                Master View
              </span>
            )}
          </div>
        </div>

        {/* Master Admin Scope Tabs: All Chats, Client Chats, Direct Inbound */}
        {isMasterAdmin && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr 1fr",
              gap: "4px",
              background: "var(--bg-secondary, var(--sunken))",
              padding: "3px",
              borderRadius: "8px",
              marginBottom: "10px",
              fontSize: "12px",
              fontWeight: "600",
            }}
          >
            <button
              type="button"
              onClick={() => onScopeChange?.("all")}
              style={{
                padding: "5px 2px",
                borderRadius: "6px",
                border: "none",
                cursor: "pointer",
                background: adminScope === "all" ? "#fff" : "transparent",
                color: adminScope === "all" ? "var(--accent, var(--royal))" : "var(--text-secondary)",
                boxShadow: adminScope === "all" ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
                transition: "all 0.15s ease",
              }}
            >
              All Chats
            </button>
            <button
              type="button"
              onClick={() => onScopeChange?.("assigned")}
              style={{
                padding: "5px 2px",
                borderRadius: "6px",
                border: "none",
                cursor: "pointer",
                background: adminScope === "assigned" ? "#fff" : "transparent",
                color: adminScope === "assigned" ? "var(--accent, var(--royal))" : "var(--text-secondary)",
                boxShadow: adminScope === "assigned" ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
                transition: "all 0.15s ease",
              }}
            >
              Client Chats
            </button>
            <button
              type="button"
              onClick={() => onScopeChange?.("unassigned")}
              style={{
                padding: "5px 2px",
                borderRadius: "6px",
                border: "none",
                cursor: "pointer",
                background: adminScope === "unassigned" ? "#fff" : "transparent",
                color: adminScope === "unassigned" ? "var(--gold)" : "var(--text-secondary)",
                boxShadow: adminScope === "unassigned" ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
                transition: "all 0.15s ease",
              }}
            >
              Direct Inbound
            </button>
          </div>
        )}

        {isMasterAdmin && clientsList && clientsList.length > 0 && (
          <div style={{ marginBottom: "10px" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                background: "var(--bg-secondary, var(--sunken))",
                padding: "5px 8px",
                borderRadius: "6px",
                fontSize: "12px",
                fontWeight: 600,
              }}
            >
              <span style={{ color: "var(--ink-3)" }}>Client:</span>
              <select
                value={adminClientFilter}
                onChange={(e) => onClientFilterChange?.(e.target.value)}
                style={{
                  border: "none",
                  outline: "none",
                  fontSize: "12px",
                  fontWeight: 600,
                  color: "var(--ink)",
                  background: "transparent",
                  cursor: "pointer",
                  flex: 1,
                }}
              >
                <option value="all">All Clients</option>
                {clientsList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.username}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        <div className="search-box">
          <Search size={16} className="search-icon" />
          <input
            type="text"
            placeholder="Search contacts..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
          />
        </div>
        <div className="chat-filters">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              className={`chat-filter-btn ${activeFilter === f.key ? "active" : ""}`}
              onClick={() => onFilterChange(f.key)}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="contact-list">
        {loading ? (
          <div className="loading-container">
            <div className="loading-spinner" />
          </div>
        ) : contacts.length === 0 ? (
          <div
            style={{
              padding: "40px 20px",
              textAlign: "center",
              color: "var(--text-secondary)",
            }}
          >
            <p style={{ fontSize: "14.5px" }}>
              {searchQuery
                ? "No contacts match your search"
                : activeFilter !== "all"
                ? `No ${activeFilter} contacts`
                : adminScope === "unassigned"
                ? "No direct inbound / unassigned messages."
                : "No contacts yet. Incoming messages will appear here."}
            </p>
          </div>
        ) : (
          contacts.map((contact) => (
            <ContactItem
              key={contact.id}
              contact={contact}
              isActive={selectedContact?.id === contact.id}
              onClick={() => onSelectContact(contact)}
              showOwnerBadge={isMasterAdmin}
            />
          ))
        )}
      </div>
    </aside>
  );
}
