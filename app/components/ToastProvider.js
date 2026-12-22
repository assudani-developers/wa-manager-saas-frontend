"use client";

import React, { createContext, useContext, useState, useCallback } from "react";
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from "lucide-react";

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback((type, message, title = null) => {
    const id = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    const newToast = {
      id,
      type,
      message: typeof message === "string" ? message : JSON.stringify(message),
      title: title || (type === "success" ? "Success" : type === "error" ? "Error" : type === "warning" ? "Notice" : "Information"),
    };

    // The same message is shown once, however many requests failed for the same reason
    setToasts((prev) => [...prev.filter((t) => t.type !== type || t.message !== newToast.message), newToast].slice(-4));

    // Errors stay longer: there is more to read
    setTimeout(() => {
      removeToast(id);
    }, type === "error" ? 8000 : 4500);
  }, [removeToast]);

  const showSuccess = useCallback((message, title) => addToast("success", message, title), [addToast]);
  const showError = useCallback((message, title) => addToast("error", message, title), [addToast]);
  const showWarning = useCallback((message, title) => addToast("warning", message, title), [addToast]);
  const showInfo = useCallback((message, title) => addToast("info", message, title), [addToast]);

  return (
    <ToastContext.Provider value={{ showSuccess, showError, showWarning, showInfo, removeToast }}>
      {children}
      {/* Toast Notification Container */}
      <aside
        aria-label="Notifications"
        style={{
          position: "fixed",
          top: "20px",
          right: "20px",
          zIndex: 99999,
          display: "flex",
          flexDirection: "column",
          gap: "10px",
          maxWidth: "420px",
          width: "calc(100% - 40px)",
          pointerEvents: "none",
        }}
      >
        {toasts.map((toast) => {
          const isSuccess = toast.type === "success";
          const isError = toast.type === "error";
          const isWarning = toast.type === "warning";

          const bg = isSuccess
            ? "var(--green-soft)"
            : isError
            ? "var(--red-soft)"
            : isWarning
            ? "var(--gold-soft)"
            : "var(--royal-soft)";

          const border = isSuccess
            ? "var(--green-line)"
            : isError
            ? "var(--red-line)"
            : isWarning
            ? "var(--gold-line)"
            : "var(--royal-line)";

          const titleColor = isSuccess
            ? "var(--green)"
            : isError
            ? "var(--red)"
            : isWarning
            ? "var(--gold)"
            : "var(--royal)";

          const textColor = isSuccess
            ? "var(--green)"
            : isError
            ? "var(--red)"
            : isWarning
            ? "var(--gold)"
            : "var(--royal)";

          const IconComponent = isSuccess
            ? CheckCircle2
            : isError
            ? AlertCircle
            : isWarning
            ? AlertTriangle
            : Info;

          return (
            <div
              key={toast.id}
              role="alert"
              style={{
                pointerEvents: "auto",
                background: bg,
                border: `1px solid ${border}`,
                borderRadius: "12px",
                padding: "14px 16px",
                display: "flex",
                alignItems: "flex-start",
                gap: "12px",
                boxShadow: "var(--shadow-lg)",
                animation: "toastSlideIn 0.25s cubic-bezier(0.16, 1, 0.3, 1)",
                transition: "all 0.2s ease",
              }}
            >
              <div style={{ flexShrink: 0, marginTop: "2px" }}>
                <IconComponent size={20} color={titleColor} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                {toast.title && (
                  <div style={{ fontSize: "13.5px", fontWeight: "700", color: titleColor, marginBottom: "2px" }}>
                    {toast.title}
                  </div>
                )}
                <div style={{ fontSize: "13.5px", color: textColor, lineHeight: "1.45", wordBreak: "break-word" }}>
                  {toast.message}
                </div>
              </div>
              <button
                type="button"
                onClick={() => removeToast(toast.id)}
                aria-label="Close notification"
                style={{
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  color: titleColor,
                  opacity: 0.6,
                  padding: "2px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
                onMouseEnter={(e) => (e.currentTarget.style.opacity = "1")}
                onMouseLeave={(e) => (e.currentTarget.style.opacity = "0.6")}
              >
                <X size={16} />
              </button>
            </div>
          );
        })}
      </aside>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    // Graceful fallback if invoked outside ToastProvider
    return {
      showSuccess: (msg) => console.log("Success:", msg),
      showError: (msg) => console.error("Error:", msg),
      showWarning: (msg) => console.warn("Warning:", msg),
      showInfo: (msg) => console.info("Info:", msg),
    };
  }
  return context;
}

