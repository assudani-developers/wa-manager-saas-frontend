"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  MessageCircle,
  Megaphone,
  Activity,
  Users,
  Settings,
  Image as ImageIcon,
  LayoutTemplate,
  LogOut,
  LayoutDashboard,
  ShieldCheck,
  Wallet,
  Menu,
  KeyRound,
  PanelLeftClose,
  PanelLeftOpen,
  QrCode,
} from "lucide-react";
import AccountHealthModal from "./AccountHealthModal";
import BrandLogo from "./BrandLogo";
import { getSocket } from "../lib/socket";
import { alertNewMessage } from "../lib/alerts";
import { displayName, previewText } from "../chat/lib";
import { getMe } from "../lib/api";
import { clearSession, isMessageForWorkspace } from "../lib/session";

const ME_EVERY = 60 * 1000;
let meCheckedAt = 0;

export default function SidebarNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [closed, setClosed] = useState(false);
  useEffect(() => setClosed(document.documentElement.dataset.menu === "closed"), []);
  const toggleClosed = () => {
    const next = !closed;
    setClosed(next);
    if (next) document.documentElement.dataset.menu = "closed";
    else delete document.documentElement.dataset.menu;
    try {
      localStorage.setItem("menu_closed", next ? "1" : "0");
    } catch {}
  };
  const [isHealthModalOpen, setIsHealthModalOpen] = useState(false);
  const [isMasterAdmin, setIsMasterAdmin] = useState(false);
  const [hasNewChat, setHasNewChat] = useState(false);
  const [isCampaignActive, setIsCampaignActive] = useState(false);
  const [hasWalletUpdate, setHasWalletUpdate] = useState(false);
  const [account, setAccount] = useState(null);
  const [webAllowed, setWebAllowed] = useState(false);
  const [showBilling, setShowBilling] = useState(() => {
    if (typeof window !== "undefined") {
      try {
        const userStr = localStorage.getItem("user");
        const user = userStr ? JSON.parse(userStr) : null;
        if (user && user.show_billing === false) return false;
      } catch (e) {}
    }
    return true;
  });

  useEffect(() => {
    if (pathname === "/chat") setHasNewChat(false);
    if (pathname === "/campaigns") setIsCampaignActive(false);
    if (pathname === "/billing") setHasWalletUpdate(false);
  }, [pathname]);

  useEffect(() => {
    const socket = getSocket();

    const handleNewMessage = (msg) => {
      if (!isMessageForWorkspace(msg)) return;
      if (msg.direction !== "inbound") return;
      if (pathname !== "/chat") setHasNewChat(true);
      alertNewMessage({
        name: displayName({ name: msg.contact_name, phone_number: msg.contact_phone }),
        text: previewText(msg.message_body),
        contactId: msg.contact_id,
      });
    };

    const handleCampaign = () => {
      setIsCampaignActive(true);
      setTimeout(() => setIsCampaignActive(false), 8000);
    };

    const handleWallet = () => {
      setHasWalletUpdate(true);
      setTimeout(() => setHasWalletUpdate(false), 5000);
    };

    const handleBillingVisibility = (data) => {
      try {
        const userStr = typeof window !== "undefined" ? localStorage.getItem("user") : null;
        const user = userStr ? JSON.parse(userStr) : null;
        if (user && [user.id, user.parent_client_id].includes(data.user_id)) {
          user.show_billing = data.show_billing;
          localStorage.setItem("user", JSON.stringify(user));
          setShowBilling(data.show_billing);
          if (!data.show_billing && pathname === "/billing") {
            window.location.replace("/dashboard");
          }
        }
      } catch (e) {}
    };

    socket.on("new_message", handleNewMessage);
    socket.on("campaign_progress", handleCampaign);
    socket.on("wallet_updated", handleWallet);
    socket.on("billing_visibility_changed", handleBillingVisibility);

    return () => {
      socket.off("new_message", handleNewMessage);
      socket.off("campaign_progress", handleCampaign);
      socket.off("wallet_updated", handleWallet);
      socket.off("billing_visibility_changed", handleBillingVisibility);
    };
  }, [pathname, router]);

  useEffect(() => {
    const syncUser = async () => {
      try {
        const role = localStorage.getItem("user_role");
        const userStr = localStorage.getItem("user");
        const user = userStr ? JSON.parse(userStr) : null;
        const isMaster = role === "master_admin" || user?.role === "master_admin" || user?.username?.toLowerCase() === "piyushassudani";
        setIsMasterAdmin(isMaster);
        setAccount(user);

        if (!isMaster) {
          if (user && user.show_billing === false) {
            setShowBilling(false);
            if (pathname === "/billing") {
              window.location.replace("/dashboard");
            }
          }
        } else {
          setShowBilling(true);
        }

        // Live sync with backend
        const token = localStorage.getItem("token");
        // Changes also arrive live, so once a minute is enough
        if (token && (meCheckedAt === 0 || Date.now() - meCheckedAt > ME_EVERY)) {
          meCheckedAt = Date.now();
          const res = await getMe();
          if (res.data?.user) {
            const freshUser = res.data.user;
            setWebAllowed(freshUser.web_whatsapp === true);
            const freshIsMaster = freshUser.role === "master_admin" || freshUser.username?.toLowerCase() === "piyushassudani";
            setIsMasterAdmin(freshIsMaster);
            if (!freshIsMaster) {
              const isVisible = freshUser.show_billing !== false;
              setShowBilling(isVisible);
              if (userStr) {
                const updated = { ...user, show_billing: isVisible };
                localStorage.setItem("user", JSON.stringify(updated));
              }
              if (!isVisible && pathname === "/billing") {
                window.location.replace("/dashboard");
              }
            } else {
              setShowBilling(true);
            }
          }
        }
      } catch (e) {}
    };

    syncUser();

    const handleStorage = () => {
      try {
        const userStr = localStorage.getItem("user");
        const user = userStr ? JSON.parse(userStr) : null;
        const role = localStorage.getItem("user_role");
        const isMaster = role === "master_admin" || user?.role === "master_admin" || user?.username?.toLowerCase() === "piyushassudani";
        if (!isMaster && user && user.show_billing === false) {
          setShowBilling(false);
          if (pathname === "/billing") {
            window.location.replace("/dashboard");
          }
        }
      } catch (e) {}
    };

    window.addEventListener("storage", handleStorage);
    window.addEventListener("billing_visibility_update", handleStorage);
    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("billing_visibility_update", handleStorage);
    };
  }, [pathname]);

  if (pathname === "/login" || pathname === "/privacy") {
    return null;
  }

  const isMasterItem = isMasterAdmin ? [{ href: "/users", icon: ShieldCheck, label: "Clients" }, { href: "/api-access", icon: KeyRound, label: "API" }] : [];
  const billingItem = isMasterAdmin || showBilling ? [{ href: "/billing", icon: Wallet, label: "Wallet", dot: hasWalletUpdate }] : [];
  const chatItem = { href: "/chat", icon: MessageCircle, label: "Chats", dot: hasNewChat };
  const campaignItem = { href: "/campaigns", icon: Megaphone, label: "Campaigns", dot: isCampaignActive };

  const navItems = [
    { href: "/dashboard", icon: LayoutDashboard, label: "Overview" },
    chatItem,
    campaignItem,
    { href: "/contacts", icon: Users, label: "Contacts" },
    { href: "/templates", icon: LayoutTemplate, label: "Templates" },
    { href: "/media", icon: ImageIcon, label: "Media" },
    ...(isMasterAdmin || webAllowed ? [{ href: "/whatsapp-web", icon: QrCode, label: "WhatsApp Web" }] : []),
    ...billingItem,
    ...isMasterItem,
    { href: "/settings", icon: Settings, label: "Settings" },
  ];

  // Four everyday places on the phone bar; the rest are one tap away in the menu
  const mobileMain = [navItems[0], chatItem, campaignItem, navItems[3]];
  const mobileMore = navItems.filter((item) => !mobileMain.includes(item));

  const isActive = (href) => pathname === href || pathname?.startsWith(`${href}/`);

  const handleLogout = () => {
    meCheckedAt = 0;
    clearSession();
    router.replace("/login");
  };

  const openHealth = () => {
    setIsMenuOpen(false);
    setIsHealthModalOpen(true);
  };

  return (
    <>
      <header className="mobile-header">
        <Link href="/dashboard" style={{ textDecoration: "none" }}>
          <BrandLogo size={34} showText />
        </Link>
      </header>

      <nav className="sidebar-nav" aria-label="Main">
        <Link href="/dashboard" className="sidebar-brand">
          <BrandLogo size={42} showText />
        </Link>
        <button type="button" className="nav-item nav-toggle" title={closed ? "Open the menu" : "Close the menu"} aria-label={closed ? "Open the menu" : "Close the menu"} aria-expanded={!closed} onClick={toggleClosed}>
          {closed ? <PanelLeftOpen size={19} strokeWidth={1.9} /> : <PanelLeftClose size={19} strokeWidth={1.9} />}
          <span className="nav-label">Close menu</span>
        </button>

        <div className="nav-group">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              title={item.label}
              className={`nav-item ${isActive(item.href) ? "active" : ""}`}
              aria-current={isActive(item.href) ? "page" : undefined}
            >
              <item.icon size={19} strokeWidth={1.9} />
              <span className="nav-label">{item.label}</span>
              {item.dot && <span className="nav-dot" role="status" aria-label="New activity" />}
            </Link>
          ))}
        </div>

        <div className="nav-spacer" />

        <div className="nav-group">
          <button type="button" className="nav-item" title="Number status" onClick={openHealth}>
            <Activity size={19} strokeWidth={1.9} />
            <span className="nav-label">Number status</span>
          </button>
          <button type="button" className="nav-item logout-btn" title="Sign out" onClick={handleLogout}>
            <LogOut size={19} strokeWidth={1.9} />
            <span className="nav-label">Sign out</span>
          </button>
        </div>
        {account && (
          <div className="nav-account">
            <strong>{account.username}</strong>
            {isMasterAdmin ? "Master admin" : account.parent_client_id ? "Team login" : "Workspace owner"}
          </div>
        )}
      </nav>

      {isMenuOpen && (
        <div className="mobile-more" onClick={() => setIsMenuOpen(false)}>
          <div onClick={(e) => e.stopPropagation()}>
            {mobileMore.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`nav-item ${isActive(item.href) ? "active" : ""}`}
                onClick={() => setIsMenuOpen(false)}
              >
                <item.icon size={20} strokeWidth={1.9} />
                {item.label}
                {item.dot && <span className="nav-dot" />}
              </Link>
            ))}
            <button type="button" className="nav-item" onClick={openHealth}>
              <Activity size={20} strokeWidth={1.9} /> Number status
            </button>
            <button type="button" className="nav-item logout-btn" onClick={handleLogout}>
              <LogOut size={20} strokeWidth={1.9} /> Sign out
            </button>
          </div>
        </div>
      )}

      <nav className="mobile-bottom-nav" aria-label="Main">
        {mobileMain.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={`mobile-nav-item ${isActive(item.href) ? "active" : ""}`}
            style={{ position: "relative" }}
            onClick={() => setIsMenuOpen(false)}
          >
            <item.icon size={21} strokeWidth={1.9} />
            {item.dot && <span className="nav-dot" style={{ position: "absolute", top: "4px", right: "calc(50% - 16px)" }} />}
            <span>{item.label}</span>
          </Link>
        ))}
        <button
          type="button"
          className={`mobile-nav-item ${isMenuOpen || mobileMore.some((i) => isActive(i.href)) ? "active" : ""}`}
          aria-expanded={isMenuOpen}
          onClick={() => setIsMenuOpen(!isMenuOpen)}
          style={{ background: "none", border: 0 }}
        >
          <Menu size={21} strokeWidth={1.9} />
          <span>More</span>
        </button>
      </nav>

      <AccountHealthModal isOpen={isHealthModalOpen} onClose={() => setIsHealthModalOpen(false)} />
    </>
  );
}
