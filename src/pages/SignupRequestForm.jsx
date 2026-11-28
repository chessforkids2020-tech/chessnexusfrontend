// src/pages/SignupRequestForm.jsx
import React, { useState } from "react";
import api from '../api';
import { validateUsername, validateDisplayName } from '../utils/usernameRules';
import { trackEvent } from '../lib/analytics';
import { useNavigate, useLocation } from "react-router-dom";
import "./SignupRequestForm.css";
import { t as tr } from '../i18n/LanguageContext';

const countries = [
  "United States", "Canada", "United Kingdom", "India", "Australia",
  "Germany", "France", "Spain", "Italy", "Japan", "China", "Brazil",
  "Mexico", "Russia", "South Africa", "Netherlands", "Sweden", "Norway",
  "Denmark", "Finland", "Poland", "Other"
];

function SignupRequestForm() {
  const nav = useNavigate();
  const location = useLocation();

  // Get referral code from URL
  const queryParams = new URLSearchParams(location.search);
  const referralCodeFromUrl = queryParams.get('ref') || "";

  const [formData, setFormData] = useState({
    username: "",
    displayName: "",
    email: "",
    password: "",
    confirmPassword: "",

    country: "",
    // Kept in the payload (not asked for): User.chessExperience is an enum
    // and routes/auth.js defaults it to "Beginner" anyway. Dropping it from
    // the form does not need a schema change.
    chessExperience: "Beginner",
    referralCode: referralCodeFromUrl
  });

  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  function handleChange(e) {
    const { name, value, type, checked } = e.target;
    setFormData({
      ...formData,
      [name]: type === "checkbox" ? checked : value
    });
    // Clear error when user starts typing
    if (errors[name]) {
      setErrors({ ...errors, [name]: "" });
    }
  }

  function validateForm() {
    const newErrors = {};

    if (!formData.username.trim()) newErrors.username = "Username is required";
    else {
      const usernameError = validateUsername(formData.username);
      if (usernameError) newErrors.username = usernameError;
    }

    // Same rules the server applies: 2-30 characters, at least 2 letters.
    const displayNameError = validateDisplayName(formData.displayName);
    if (displayNameError) newErrors.displayName = displayNameError;

    if (!formData.email.trim()) newErrors.email = "Email is required";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) newErrors.email = "Invalid email format";
    else {
      const ALLOWED_EMAIL_DOMAINS = [
        'gmail.com', 'googlemail.com',
        'yahoo.com', 'yahoo.co.uk', 'yahoo.co.in', 'yahoo.com.au', 'yahoo.ca', 'yahoo.fr', 'yahoo.de', 'yahoo.es', 'yahoo.it',
        'hotmail.com', 'hotmail.co.uk', 'hotmail.fr', 'hotmail.de', 'hotmail.es', 'hotmail.it',
        'outlook.com', 'outlook.in', 'outlook.co.uk',
        'live.com', 'live.co.uk', 'live.in',
        'msn.com',
        'icloud.com', 'me.com', 'mac.com',
        'protonmail.com', 'proton.me',
        'zoho.com',
        'aol.com',
        'rediffmail.com',
        'tutanota.com',
        'mail.com'
      ];
      const domain = formData.email.split('@')[1]?.toLowerCase();
      if (!ALLOWED_EMAIL_DOMAINS.includes(domain)) newErrors.email = "Please use a common email provider (Gmail, Yahoo, Hotmail, Outlook, iCloud, etc.)";
    }

    if (!formData.password) newErrors.password = "Password is required";
    else if (formData.password.length < 8) newErrors.password = "Password must be at least 8 characters";

    if (formData.password !== formData.confirmPassword) newErrors.confirmPassword = "Passwords do not match";

    if (!formData.country) newErrors.country = "Country is required";

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }

  async function handleSubmit(e) {
    e.preventDefault();

    if (!validateForm()) {
      return;
    }

    setLoading(true);

    try {
      await api.post('/api/auth/register', formData);
      trackEvent('signup', { source: 'register_form' });
      setSubmitted(true);
    } catch (err) {
      alert(err.response?.data?.message || "Failed to submit signup request. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  if (submitted) {
    return (
      <div className="signup-request-page">
        <div className="signup-success">
          <div className="success-icon">✓</div>
          <h1>{tr("Account Created Successfully!")}</h1>
          <p>
            {tr("Welcome to")} <strong>{tr("Chess Nexus")}</strong>,{' '}
            <strong style={{ color: 'var(--color-accent-2)' }}>{formData.displayName.trim()}</strong>!
            Your account is ready — you can log in now.
          </p>
          <button className="btn-primary" style={{ marginTop: 24 }} onClick={() => nav("/login")}>
            {tr("Login Now")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="signup-request-page">
      <div className="signup-form-container">
        <div className="form-header">
          <h1 style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
            <img src="/logo.png" alt={tr("Chess Nexus")} style={{ height: 34, width: 'auto', objectFit: 'contain' }} />
            <span>{tr("Join Chess Nexus")}</span>
          </h1>
          <p>{tr("Request an account to start your chess journey!")}</p>
        </div>

        <form onSubmit={handleSubmit} className="signup-form">
          <div className="form-section">
            <h3>{tr("Personal Information")}</h3>

            <div className="form-row">
              <div className="form-group">
                <label htmlFor="username">{tr("Username *")}</label>
                <input
                  type="text"
                  id="username"
                  name="username"
                  value={formData.username}
                  onChange={handleChange}
                  placeholder={tr("Choose a unique username")}
                  className={errors.username ? "error" : ""}
                />
                {errors.username && <span className="error-msg">{errors.username}</span>}
                <small>{tr("Private: only you and your coach see it. You use it to log in. 3-20 characters, at least 2 letters.")}</small>
              </div>

              <div className="form-group">
                <label htmlFor="displayName">{tr("Display Name *")}</label>
                <input
                  type="text"
                  id="displayName"
                  name="displayName"
                  value={formData.displayName}
                  onChange={handleChange}
                  placeholder={tr("Name shown to others")}
                  className={errors.displayName ? "error" : ""}
                />
                {errors.displayName && <span className="error-msg">{errors.displayName}</span>}
                <small>{tr("Everyone sees this name in games, tournaments and leaderboards. At least 2 letters.")}</small>
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="email">{tr("Email *")}</label>
              <input
                type="email"
                id="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                placeholder={tr("your@email.com")}
                className={errors.email ? "error" : ""}
              />
              {errors.email && <span className="error-msg">{errors.email}</span>}
            </div>

            <div className="form-row">
              <div className="form-group">
                <label htmlFor="password">{tr("Password *")}</label>
                <input
                  type="password"
                  id="password"
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  placeholder={tr("Create a strong password")}
                  className={errors.password ? "error" : ""}
                />
                {errors.password && <span className="error-msg">{errors.password}</span>}
                <small>{tr("Minimum 8 characters")}</small>
              </div>

              <div className="form-group">
                <label htmlFor="confirmPassword">{tr("Confirm Password *")}</label>
                <input
                  type="password"
                  id="confirmPassword"
                  name="confirmPassword"
                  value={formData.confirmPassword}
                  onChange={handleChange}
                  placeholder={tr("Re-enter password")}
                  className={errors.confirmPassword ? "error" : ""}
                />
                {errors.confirmPassword && <span className="error-msg">{errors.confirmPassword}</span>}
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label htmlFor="country">{tr("Country *")}</label>
                <select
                  id="country"
                  name="country"
                  value={formData.country}
                  onChange={handleChange}
                  className={errors.country ? "error" : ""}
                >
                  <option value="">{tr("Select a country")}</option>
                  {countries.map((country) => (
                    <option key={country} value={country}>{country}</option>
                  ))}
                </select>
                {errors.country && <span className="error-msg">{errors.country}</span>}
              </div>
            </div>
          </div>

          {/* The "Experience Level" dropdown was removed: it was a required
              field answering a question nobody used, and a beginner picking
              their own level is guesswork anyway. The linked accounts below are
              optional and actually useful (they import real games). */}
          {/* The "Chess Accounts" section (Lichess + Chess.com usernames) was
              removed from signup. Asking a beginner for accounts on two rival
              sites before they have seen a single board is friction at exactly
              the wrong moment — and most of the audience does not have them.
              Both fields still exist in the profile for anyone who wants to
              link them later, and the backend still accepts them. */}

          {/* Coach pitch, right above the button. Only plan facts that are
              true on the FREE plan say "unlimited" — the free student roster
              is capped, so students are named without a number. */}
          <div className="form-actions">
            <button type="button" className="btn-secondary" onClick={() => nav("/")}>
              {tr("Cancel")}
            </button>
            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? tr("Signing up...") : tr("Sign Up")}
            </button>
          </div>
          {/* Coach pitch, below the Sign Up button (most sign-ups are players,
              so it never sits between them and the button). Only plan facts
              that are true on the FREE plan say "unlimited" — the free student
              roster is capped, so students are named without a number. */}
          <div className="signup-academy-pitch">
            <p className="sap-lead">{tr("Chess Nexus is the complete solution for your chess academy.")}</p>
            <p className="sap-sub">{tr("Add and teach your students, all in one place, absolutely free:")}</p>
            <ul className="sap-list">
              <li><strong>{tr("UNLIMITED")}</strong> {tr("live classes")}</li>
              <li><strong>{tr("UNLIMITED")}</strong> {tr("assignments")}</li>
              <li><strong>{tr("UNLIMITED")}</strong> {tr("batches")}</li>
              <li><strong>{tr("UNLIMITED")}</strong> {tr("schedule")}</li>
              <li><strong>{tr("Auto attendance")}</strong></li>
              <li><strong>{tr("UNLIMITED")}</strong> {tr("activities")}</li>
            </ul>
            <p className="sap-tagline">“{tr("Your Chess Academy. Your Rules.")} <span className="sap-price">₹0</span>”</p>
          </div>
        </form>
      </div>
    </div>
  );
}

export default SignupRequestForm;
