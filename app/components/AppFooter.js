"use client";

import { usePathname } from "next/navigation";
import brand from "../lib/brand";

export default function AppFooter() {
  const pathname = usePathname();
  if (pathname === "/login" || pathname === "/chat") return null;

  return (
    <footer
      className="app-footer"
      style={{
        display: "flex",
        justifyContent: "space-between",
        gap: "16px",
        padding: "10px 32px",
        fontSize: "13px",
        color: "var(--ink-3)",
        borderTop: "1px solid var(--line)",
        background: "var(--surface)",
        flexShrink: 0,
      }}
    >
      <span>
        &copy; {new Date().getFullYear()} {brand.name}. Designed and developed by {brand.company} and{" "}
        <a href={brand.site} target="_blank" rel="noopener noreferrer" className="footer-link">
          {brand.siteLabel}
        </a>
      </span>
      <a href="/privacy" target="_blank" rel="noreferrer" className="footer-link">
        Privacy policy
      </a>
    </footer>
  );
}
