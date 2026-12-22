"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { deleteTemplate, lastSeen, load } from "../lib/api";
import LoadError from "../components/LoadError";
import { LayoutTemplate, CheckCircle2, XCircle, Clock, Trash2, AlertTriangle, X } from "lucide-react";
import { useToast } from "../components/ToastProvider";

export default function TemplateLibraryPage() {
  const { showSuccess, showError } = useToast();
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [templateToDelete, setTemplateToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    fetchTemplates();
  }, []);

  async function fetchTemplates() {
    try {
      const saved = lastSeen("/api/templates", { refresh: "true" });
      if (saved) setTemplates(saved);
      setLoading(!saved);
      setError("");
      const res = await load("/api/templates", { refresh: "true" });
      setTemplates(res.data || []);
    } catch (err) {
      setError(err.response?.data?.error || "Templates did not load.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  const handleDeleteConfirm = async () => {
    if (!templateToDelete) return;
    setIsDeleting(true);
    try {
      await deleteTemplate(templateToDelete.name, templateToDelete.id);
      setTemplates((prev) => prev.filter((t) => t.name !== templateToDelete.name));
      showSuccess(`Template "${templateToDelete.name}" deleted from WhatsApp Meta Cloud successfully.`);
      setTemplateToDelete(null);
    } catch (err) {
      console.error("Template deletion error:", err);
      const errMsg = err.response?.data?.error || err.message || "Failed to delete template from Meta.";
      showError(errMsg);
    } finally {
      setIsDeleting(false);
    }
  };

  const renderStatus = (status) => {
    switch (status) {
      case "APPROVED":
        return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800"><CheckCircle2 size={12} /> Approved</span>;
      case "PENDING":
        return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800"><Clock size={12} /> Pending</span>;
      case "REJECTED":
        return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800"><XCircle size={12} /> Rejected</span>;
      default:
        return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-800">{status}</span>;
    }
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Templates</h1>
          <p style={{ fontSize: "13.5px", color: "var(--text-muted)", marginTop: "4px" }}>
            Messages approved by WhatsApp, and the numbers that can send them.
          </p>
        </div>
        <div style={{ display: "flex", gap: "12px" }}>
          <button onClick={fetchTemplates} disabled={loading} className="btn-secondary">
            Refresh
          </button>
          <Link href="/templates/new" className="btn-primary">
            + Create Template
          </Link>
        </div>
      </div>

      <div className="page-content">
        {error && <LoadError text={error} onRetry={fetchTemplates} />}

        {error && templates.length === 0 ? null : loading ? (
          <div className="loading-container">
            <div className="loading-spinner" />
          </div>
        ) : templates.length === 0 ? (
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
              <LayoutTemplate size={32} />
            </div>
            <h2
              style={{
                fontSize: "20px",
                fontWeight: "600",
                color: "var(--text-primary)",
                marginBottom: "8px",
              }}
            >
              No templates found
            </h2>
            <p style={{ fontSize: "14.5px", maxWidth: "400px", lineHeight: 1.6, marginBottom: "20px" }}>
              Create your first custom template to start sending messages.
            </p>
            <Link href="/templates/new" className="btn-primary">
              Create Template
            </Link>
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(320px, 100%), 1fr))", gap: "24px" }}>
            {templates.map((template) => {
              const createdForPhone = template.created_for?.phone_number || "Active Sender";
              const createdForName = template.created_for?.name || "WhatsApp Business";
              const usableList = template.usable_on && template.usable_on.length > 0
                ? template.usable_on
                : [{ phone_number: createdForPhone, name: createdForName }];

              return (
                <div
                  key={template.id || template.name}
                  className="ui-card animate-fade-in"
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    padding: "0",
                    border: "1px solid var(--border-color)",
                    borderRadius: "14px",
                    overflow: "hidden",
                    boxShadow: "var(--shadow-sm)",
                  }}
                >
                  {/* Card Header */}
                  <div
                    className="ui-card-header"
                    style={{
                      padding: "16px 20px",
                      borderBottom: "1px solid var(--border-color)",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: "12px",
                      background: "var(--bg-secondary)",
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <h3 className="ui-card-title" style={{ wordBreak: "break-word", fontSize: "16px", fontWeight: "700" }}>
                        {template.name}
                      </h3>
                      <div style={{ fontSize: "12.5px", color: "var(--text-muted)", marginTop: "4px" }}>
                        {template.category ? template.category.charAt(0) + template.category.slice(1).toLowerCase() : ""}, {template.language}
                      </div>
                    </div>
                    <div style={{ flexShrink: 0 }}>
                      {renderStatus(template.status)}
                    </div>
                  </div>

                  {/* Template Body / Components Preview */}
                  <div style={{ padding: "16px 20px", flex: "1", borderBottom: "1px solid var(--border-color)" }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                      {template.components.map((comp, idx) => (
                        <div key={idx} style={{ fontSize: "13.5px", lineHeight: "1.5" }}>
                          {comp.type === "BUTTONS" ? (
                            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "6px" }}>
                              {comp.buttons?.map((btn, bIdx) => (
                                <div
                                  key={bIdx}
                                  style={{
                                    padding: "4px 10px",
                                    background: "white",
                                    border: "1px solid var(--border-color)",
                                    borderRadius: "14px",
                                    fontSize: "12px",
                                    color: "var(--accent)",
                                    fontWeight: "600",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "4px",
                                  }}
                                >
                                  {btn.text}
                                </div>
                              ))}
                            </div>
                          ) : comp.format === "IMAGE" || comp.format === "VIDEO" || comp.format === "DOCUMENT" ? (
                            <span style={{ color: "var(--accent)", fontWeight: "600", background: "var(--green-soft)", padding: "2px 8px", borderRadius: "6px" }}>
                              {{ IMAGE: "Image", VIDEO: "Video", DOCUMENT: "Document" }[comp.format]} at the top
                            </span>
                          ) : (
                            <span
                              style={{
                                whiteSpace: "pre-wrap",
                                color: comp.type === "FOOTER" ? "var(--text-muted)" : "var(--text-primary)",
                                fontWeight: comp.type === "HEADER" ? 600 : 400,
                              }}
                            >
                              {comp.text}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div style={{ padding: "12px 20px 0", fontSize: "13px", color: "var(--text-secondary)" }}>
                    Can be sent from {usableList.map((u) => u.name || u.phone_number).join(", ")}
                  </div>

                  {/* Card Actions & Footer */}
                  <div
                    style={{
                      padding: "12px 20px",
                      fontSize: "12.5px",
                      color: "var(--text-muted)",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      background: "var(--bg-secondary)",
                    }}
                  >
                    <span>
                      {template.last_updated_time
                        ? `Updated: ${new Date(template.last_updated_time).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`
                        : "Meta Cloud Template"}
                    </span>

                    {/* Delete Template Button */}
                    <button
                      type="button"
                      onClick={() => setTemplateToDelete(template)}
                      title={`Delete template "${template.name}" from Meta Cloud`}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        padding: "6px 12px",
                        fontSize: "12.5px",
                        fontWeight: "600",
                        color: "var(--red)",
                        background: "var(--red-soft)",
                        border: "1px solid var(--red-line)",
                        borderRadius: "6px",
                        cursor: "pointer",
                        transition: "all 0.15s ease",
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = "var(--red)";
                        e.currentTarget.style.color = "#ffffff";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = "var(--red-soft)";
                        e.currentTarget.style.color = "var(--red)";
                      }}
                    >
                      <Trash2 size={13} />
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {templateToDelete && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.6)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: "20px",
          }}
          onClick={() => !isDeleting && setTemplateToDelete(null)}
        >
          <div
            style={{
              background: "white",
              borderRadius: "16px",
              maxWidth: "480px",
              width: "100%",
              padding: "28px",
              boxShadow: "var(--shadow-lg)",
              border: "1px solid var(--border-color)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "16px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <div
                  style={{
                    width: "42px",
                    height: "42px",
                    borderRadius: "50%",
                    background: "var(--red-soft)",
                    color: "var(--red)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <AlertTriangle size={22} />
                </div>
                <h3 style={{ fontSize: "18px", fontWeight: "700", color: "var(--text-primary)", margin: 0 }}>
                  Delete this template?
                </h3>
              </div>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setTemplateToDelete(null)}
                style={{ background: "none", border: "none", color: "var(--text-muted)", cursor: "pointer" }}
              >
                <X size={20} />
              </button>
            </div>

            <p style={{ fontSize: "14.5px", color: "var(--text-secondary)", lineHeight: "1.6", marginBottom: "16px" }}>
              Are you sure you want to permanently delete template <strong style={{ color: "var(--text-primary)" }}>&ldquo;{templateToDelete.name}&rdquo;</strong> from Meta WhatsApp Cloud?
            </p>

            <div style={{ padding: "12px 14px", background: "var(--bg-tertiary)", borderRadius: "8px", fontSize: "13.5px", color: "var(--text-muted)", marginBottom: "20px" }}>
              <div><strong>Created for:</strong> {templateToDelete.created_for?.name || "WhatsApp Sender"} ({templateToDelete.created_for?.phone_number || "Active"})</div>
              <div style={{ marginTop: "4px" }}>This action will permanently remove this template from your WhatsApp Business Account. Active campaigns using this template will no longer be deliverable.</div>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "12px" }}>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setTemplateToDelete(null)}
                className="btn-secondary"
                style={{ padding: "10px 18px", fontSize: "14.5px" }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleDeleteConfirm}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  padding: "10px 20px",
                  fontSize: "14.5px",
                  fontWeight: "600",
                  color: "#ffffff",
                  background: "var(--red)",
                  border: "none",
                  borderRadius: "8px",
                  cursor: isDeleting ? "not-allowed" : "pointer",
                  opacity: isDeleting ? 0.7 : 1,
                }}
              >
                {isDeleting ? (
                  <>Deleting...</>
                ) : (
                  <>
                    <Trash2 size={16} />
                    Delete template
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
