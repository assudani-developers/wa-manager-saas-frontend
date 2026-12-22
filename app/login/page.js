"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Eye, EyeOff, CheckCheck } from "lucide-react";
import brand from "../lib/brand";
import BrandLogo from "../components/BrandLogo";
import { disconnectSocket } from "../lib/socket";
import { isMasterUser } from "../lib/session";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (localStorage.getItem("token")) {
      router.replace(isMasterUser() ? "/users" : "/dashboard");
      return;
    }
    const notice = sessionStorage.getItem("login_notice");
    if (notice) {
      setError(notice);
      sessionStorage.removeItem("login_notice");
    }
    setUsername(localStorage.getItem("saved_username") || "");
  }, [router]);

  const handleLogin = async (e) => {
    e.preventDefault();
    if (loading) return;

    const cleanUsername = username.trim();
    const cleanPassword = password.trim();

    if (!cleanUsername || !cleanPassword) {
      setError("Please enter both username and password.");
      return;
    }

    setError("");
    setLoading(true);

    try {
      const directApi = (process.env.NEXT_PUBLIC_API_URL || "https://wa-kapil.piyushassudani.in").replace(/\/+$/, "");
      let res;

      // Primary attempt: call live backend directly
      try {
        res = await fetch(`${directApi}/api/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: cleanUsername, password: cleanPassword }),
        });
      } catch (directErr) {
        // Secondary fallback: call relative Next.js proxy rewrite
        try {
          res = await fetch("/api/auth/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username: cleanUsername, password: cleanPassword }),
          });
        } catch (proxyErr) {
          throw new Error("Network unreachable. Please check your internet connection.");
        }
      }

      let data = {};
      try {
        data = await res.json();
      } catch (jsonErr) {
        data = { error: `Server response error (${res.status}). Please try again.` };
      }

      if (res.ok && data.token) {
        const isMaster = data.user?.role === "master_admin" || cleanUsername.toLowerCase() === "piyushassudani";

        disconnectSocket(); // the next live connection must use this login
        localStorage.setItem("token", data.token);
        if (data.user) {
          const userObj = {
            ...data.user,
            role: isMaster ? "master_admin" : (data.user.role || "client"),
          };
          localStorage.setItem("user", JSON.stringify(userObj));
          localStorage.setItem("user_role", userObj.role);
        }

        // Clean out any stale impersonation if logging in as regular client/user
        if (!isMaster) {
          localStorage.removeItem("active_client_id");
          localStorage.removeItem("active_client_name");
          localStorage.removeItem("active_client_mode");
        }

        if (rememberMe) {
          localStorage.setItem("saved_username", cleanUsername);
        } else {
          localStorage.removeItem("saved_username");
        }

        router.replace(isMaster ? "/users" : "/dashboard");
      } else {
        setError(data.error || "Invalid username or password. Please verify credentials.");
      }
    } catch (err) {
      console.error("Login fetch error:", err);
      setError(err.message || "Unable to connect to server. Please check your internet or try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="signin">
      <section className="signin-story">
        <BrandLogo size={46} showText />
        <div>
          <h1>Your customers already talk on WhatsApp. Reply from one place.</h1>
          <p>Send campaigns, see who read them, and answer every reply as a team.</p>
          <div className="signin-chat" aria-hidden="true">
            <div className="signin-bubble out">
              Namaste Asha ji, the festive collection is in store from Friday. Shall we keep your size aside?
              <span className="signin-meta">
                11:04 <CheckCheck size={16} className="tick-read" />
              </span>
            </div>
            <div className="signin-bubble in">
              Haan, please rakh dijiye. Saturday ko aati hoon.
              <span className="signin-meta">11:06</span>
            </div>
          </div>
        </div>
        <span style={{ fontSize: "14px", color: "var(--ink-2)" }}>Built on the official WhatsApp Business Cloud API</span>
      </section>

      <main className="signin-form">
        <h2>Sign in</h2>
        <p style={{ margin: "0 0 26px", color: "var(--ink-2)" }}>Use the username your administrator gave you.</p>

        {error && (
          <div className="window-warning" role="alert">
            <span className="window-warning-text">{error}</span>
          </div>
        )}

        <form onSubmit={handleLogin}>
          <div className="form-group" style={{ marginBottom: "18px" }}>
            <label className="form-label" htmlFor="username">Username</label>
            <input
              id="username"
              className="form-input"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              autoComplete="username"
              autoCapitalize="none"
            />
          </div>

          <div className="form-group" style={{ marginBottom: "18px" }}>
            <label className="form-label" htmlFor="password">Password</label>
            <div style={{ position: "relative" }}>
              <input
                id="password"
                className="form-input"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                style={{ paddingRight: "48px" }}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                style={{ position: "absolute", right: "6px", top: "50%", transform: "translateY(-50%)", display: "flex", padding: "8px", background: "none", border: 0, borderRadius: "8px", color: "var(--ink-3)", cursor: "pointer" }}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", marginBottom: "22px", fontSize: "14px" }}>
            <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", color: "var(--ink-2)" }}>
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                style={{ accentColor: "var(--royal)", width: "16px", height: "16px" }}
              />
              Remember my username
            </label>
            <a href={`mailto:${brand.support}`}>Get help</a>
          </div>

          <button type="submit" className="btn-primary" disabled={loading} style={{ width: "100%", minHeight: "48px", fontSize: "15.5px" }}>
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <p className="signin-foot">
          &copy; {new Date().getFullYear()} {brand.name}, by {brand.company} and{" "}
          <a href={brand.site} target="_blank" rel="noopener noreferrer">{brand.siteLabel}</a>.{" "}
          <Link href="/privacy">Privacy policy</Link>
        </p>
      </main>
    </div>
  );
}
