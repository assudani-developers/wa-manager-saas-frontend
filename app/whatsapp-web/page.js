"use client";

import { useEffect, useState } from "react";
import LinkedNumbers from "../settings/LinkedNumbers";
import { getWorkspaceId } from "../lib/session";

export default function WhatsAppWebPage() {
  const [ready, setReady] = useState(null);
  useEffect(() => setReady({ everyone: !getWorkspaceId() }), []);
  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">WhatsApp Web</h1>
          <p style={{ fontSize: "14px", color: "var(--text-muted)", margin: "4px 0 0" }}>Link a phone by QR or code, then chat and send campaigns from its number.</p>
        </div>
      </div>
      <div className="page-content" style={{ maxWidth: "960px" }}>{ready && <LinkedNumbers showAll={ready.everyone} />}</div>
    </div>
  );
}
