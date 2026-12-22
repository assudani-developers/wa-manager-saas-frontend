"use client";

import Link from "next/link";
import { ArrowLeft, ShieldCheck, Lock, Eye, FileText, CheckCircle2 } from "lucide-react";
import BrandLogo from "../components/BrandLogo";

export default function PrivacyPage() {
  return (
    <div style={{ minHeight: "100vh", background: "var(--canvas)", color: "var(--ink-2)", overflowY: "auto", fontFamily: "var(--font-sans)" }}>
      {/* Header */}
      <header
        style={{
          background: "var(--royal)",
          color: "#ffffff",
          padding: "48px 24px",
          textAlign: "center",
          borderBottom: "1px solid rgba(255, 255, 255, 0.1)",
        }}
      >
        <div style={{ maxWidth: "860px", margin: "0 auto" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "24px" }}>
            <Link
              href="/login"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                color: "var(--ink-3)",
                textDecoration: "none",
                fontSize: "14.5px",
                fontWeight: "500",
                transition: "color 0.15s ease",
              }}
            >
              <ArrowLeft size={16} /> Back
            </Link>
            <BrandLogo size={32} iconOnly />
          </div>

          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "6px 14px",
              background: "var(--green-soft)",
              border: "1px solid var(--green-line)",
              color: "var(--green)",
              fontSize: "12.5px",
              fontWeight: "600",
              borderRadius: "999px",
              marginBottom: "16px",
            }}
          >
            <ShieldCheck size={14} /> Official Meta Cloud API Compliance
          </div>

          <h1 style={{ fontSize: "32px", fontWeight: 700, margin: "0 0 12px 0", letterSpacing: "-0.02em" }}>
            Privacy Policy
          </h1>
          <p style={{ fontSize: "15px", color: "var(--ink-3)", maxWidth: "600px", margin: "0 auto", lineHeight: 1.6 }}>
            How Assudani Connect protects, manages, and safeguards client credentials and WhatsApp messaging communications.
          </p>
          <div style={{ marginTop: "16px", fontSize: "12.5px", color: "var(--ink-3)" }}>
            Last Updated: November 2026 &bull; Effective Immediately
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main style={{ maxWidth: "860px", margin: "-20px auto 60px", padding: "0 20px", position: "relative", zIndex: 10 }}>
        <div
          style={{
            background: "#ffffff",
            borderRadius: "16px",
            padding: "36px 32px",
            boxShadow: "var(--shadow-sm)",
            border: "1px solid var(--line)",
            lineHeight: 1.7,
          }}
        >
          <section style={{ marginBottom: "32px" }}>
            <h2 style={{ fontSize: "20px", fontWeight: "700", color: "var(--ink)", marginBottom: "12px", display: "flex", alignItems: "center", gap: "8px" }}>
              <Lock size={20} color="var(--green)" /> 1. Overview &amp; Commitment
            </h2>
            <p style={{ margin: 0, fontSize: "14.5px" }}>
              Assudani Connect provides enterprise-grade WhatsApp Cloud API marketing, CRM synchronization, and automated communication solutions. We respect the privacy of our business clients and their customers, complying with applicable data protection laws and Meta Platform Terms.
            </p>
          </section>

          <section style={{ marginBottom: "32px" }}>
            <h2 style={{ fontSize: "20px", fontWeight: "700", color: "var(--ink)", marginBottom: "12px", display: "flex", alignItems: "center", gap: "8px" }}>
              <FileText size={20} color="var(--green)" /> 2. Information We Process
            </h2>
            <ul style={{ margin: "0 0 0 20px", padding: 0, fontSize: "14.5px" }}>
              <li><strong>Contact Information:</strong> Phone numbers, customer names, and optional location/city tags imported into broadcast lists.</li>
              <li><strong>Message Metadata:</strong> Delivery statuses (sent, delivered, read, failed), timestamps, and template identifiers.</li>
              <li><strong>Inbound Communications:</strong> Text and media messages sent by end-users to the official WhatsApp business phone number for live-agent support.</li>
            </ul>
          </section>

          <section style={{ marginBottom: "32px" }}>
            <h2 style={{ fontSize: "20px", fontWeight: "700", color: "var(--ink)", marginBottom: "12px", display: "flex", alignItems: "center", gap: "8px" }}>
              <CheckCircle2 size={20} color="var(--green)" /> 3. Data Protection &amp; Security
            </h2>
            <p style={{ margin: 0, fontSize: "14.5px" }}>
              All API communications are encrypted via HTTPS/TLS 1.3 in transit. Passwords are cryptographically hashed using standard bcrypt hashing algorithms. Access tokens and Meta Cloud credentials are encrypted and stored within isolated server environments.
            </p>
          </section>

          <section style={{ marginBottom: "32px" }}>
            <h2 style={{ fontSize: "20px", fontWeight: "700", color: "var(--ink)", marginBottom: "12px", display: "flex", alignItems: "center", gap: "8px" }}>
              <Eye size={20} color="var(--green)" /> 4. No Third-Party Selling
            </h2>
            <p style={{ margin: 0, fontSize: "14.5px" }}>
              Assudani Connect does not sell, rent, or monetize client contact lists or customer communications. Data is solely processed to facilitate verified WhatsApp Cloud API broadcasts and live chat operations.
            </p>
          </section>

          <section>
            <h2 style={{ fontSize: "20px", fontWeight: "700", color: "var(--ink)", marginBottom: "12px" }}>
              5. Contact Us
            </h2>
            <p style={{ margin: 0, fontSize: "14.5px" }}>
              For questions regarding this privacy policy or data inquiries, reach out to our team at <strong>support@assudani.com</strong>.
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
