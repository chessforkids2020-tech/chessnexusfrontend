/**
 * LoginPage - Simple JWT-based login
 * Theme system: css/auth.css (auth-) on the shared ui-* pieces.
 */

import React, { useState, useEffect } from "react";
import { useNavigate, Link, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import api from "../api";
import { t as tr } from '../i18n/LanguageContext';
import '../css/auth.css';

// Build a cross-app redirect URL with the JWT appended as ?token=...
function buildCrossAppRedirect(redirectUrl, token) {
  return redirectUrl + (redirectUrl.includes("?") ? "&" : "?") + "token=" + encodeURIComponent(token);
}

// Only allow redirecting back to known external apps (prevents open-redirect abuse).
function isAllowedRedirect(url) {
  try {
    const u = new URL(url);
    const allowed = [
      "3darena.chessnexus.in",
      "localhost",
      "127.0.0.1",
    ];
    return allowed.some(host => u.hostname === host || u.hostname.endsWith("." + host));
  } catch {
    return false;
  }
}

export default function LoginPage() {
  const navigate = useNavigate();
  const location  = useLocation();
  const { login, isAuthenticated, loading: authLoading } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [error, setError] = useState("");

  // Message passed via navigate state (e.g. from noGuest redirect)
  const stateMessage = location.state?.message || "";

  // Read ?redirect= from the URL (used for cross-app SSO from 3darena.chessnexus.in)
  const redirectParam = new URLSearchParams(window.location.search).get("redirect");

  // If user is already logged in, skip the login page entirely
  useEffect(() => {
    if (authLoading) return; // wait for auth check to finish before deciding

    if (isAuthenticated) {
      if (redirectParam && isAllowedRedirect(redirectParam)) {
        // Already logged in + came from 3D Arena: get a fresh arena token and bounce back
        setRedirecting(true);
        api.get("/api/auth/arena-token")
          .then(res => {
            window.location.href = buildCrossAppRedirect(redirectParam, res.data.token);
          })
          .catch(() => {
            // Fallback to main token if arena-token endpoint fails
            const token = localStorage.getItem("authToken");
            if (token) window.location.href = buildCrossAppRedirect(redirectParam, token);
          });
      } else {
        // A student who opened a coach invite link while logged out was sent
        // here; JoinCoachPage stashed the code. Return them to the invite
        // instead of the dashboard, so the link still works end to end (this
        // also covers signing UP from the link rather than logging in).
        let invite = null;
        try {
          invite = sessionStorage.getItem("pendingCoachInvite");
          if (invite) sessionStorage.removeItem("pendingCoachInvite");
        } catch { /* private mode — fall through to the dashboard */ }
        navigate(invite ? `/join-coach/${invite}` : "/dashboard", { replace: true });
      }
    }
  }, [isAuthenticated, authLoading, redirectParam]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const user = await login(username, password);

      // Cross-app SSO: fetch a dedicated arena token and bounce back
      if (redirectParam && isAllowedRedirect(redirectParam)) {
        setRedirecting(true);
        try {
          const res = await api.get("/api/auth/arena-token");
          window.location.href = buildCrossAppRedirect(redirectParam, res.data.token);
        } catch {
          const token = localStorage.getItem("authToken");
          window.location.href = buildCrossAppRedirect(redirectParam, token);
        }
        return;
      }

      // Default: in-app redirect based on role
      const redirectUrl = user.role === "admin" ? "/admin" : "/dashboard";
      navigate(redirectUrl);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Login failed");
    } finally {
      setLoading(false);
    }
  };

  // Don't render the login form while we're checking auth or performing a redirect.
  // This prevents the "flash of login page" for already-authenticated users.
  if (authLoading || redirecting) {
    return (
      <div className="ui-theme ui-page auth-page">
        <div className="auth-wait"><span className="ui-spinner" /> {tr("Redirecting…")}</div>
      </div>
    );
  }

  return (
    <div className="ui-theme ui-page auth-page">
      <section className="ui-card auth-card">
        <header className="auth-head">
          <img src="/logo.png" alt={tr("Chess Nexus")} className="auth-logo" />
          <h1 className="auth-title">{tr("Welcome Back")}</h1>
          <p className="auth-sub">{tr("Sign in to continue your chess journey")}</p>
        </header>

        {stateMessage && <div className="ui-alert ui-alert-info" role="status">🔒 {stateMessage}</div>}

        <form onSubmit={handleLogin} className="auth-form">
          {error && <div className="ui-alert ui-alert-error" role="alert">{error}</div>}

          <div className="ui-field">
            <label className="ui-label" htmlFor="login-username">{tr("Username")}</label>
            <input
              id="login-username"
              className="ui-input"
              placeholder={tr("Enter your username")}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              required
            />
          </div>

          <div className="ui-field">
            <label className="ui-label" htmlFor="login-password">{tr("Password")}</label>
            <input
              id="login-password"
              className="ui-input"
              type="password"
              placeholder={tr("Enter your password")}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>

          <button type="submit" className="ui-btn ui-btn-primary ui-btn-lg auth-submit" disabled={loading}>
            {loading ? tr("Logging in...") : tr("Login")}
          </button>
        </form>

        <p className="auth-foot">
          {tr("Don't have an account?")}{' '}
          <Link to="/signup-request">{tr("Request Signup")}</Link>
        </p>
      </section>
    </div>
  );
}
