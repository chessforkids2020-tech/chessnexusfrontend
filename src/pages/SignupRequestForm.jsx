// src/pages/SignupRequestForm.jsx
import React, { useState } from "react";
import api from '../api';
import { validateUsername, validateDisplayName } from '../utils/usernameRules';
import { trackEvent } from '../lib/analytics';
import { useNavigate, useLocation, Link } from "react-router-dom";
// This page no longer uses SignupRequestForm.css, but it is still imported on
// purpose: it defines GLOBAL .btn-primary / .btn-secondary / .form-group / …
// that ~130 older pages rely on (the bundle loads it everywhere). Remove it only
// once those pages are migrated.
import "./SignupRequestForm.css";
import "../css/auth.css";   // theme system (auth-), shared with LoginPage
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

  // One field: label, input, error (linked for screen readers), optional hint.
  const field = (name, label, props = {}, hint = null) => (
    <div className="ui-field">
      <label className="ui-label" htmlFor={name}>{label} <span className="auth-req">*</span></label>
      <input
        id={name}
        name={name}
        className="ui-input"
        value={formData[name]}
        onChange={handleChange}
        aria-invalid={errors[name] ? true : undefined}
        aria-describedby={errors[name] ? `${name}-err` : undefined}
        {...props}
      />
      {errors[name] && <p className="ui-field-error" id={`${name}-err`}>{tr(errors[name])}</p>}
      {hint && <p className="ui-hint">{hint}</p>}
    </div>
  );

  if (submitted) {
    return (
      <div className="ui-theme ui-page auth-page">
        <section className="ui-card auth-card" role="status">
          <div className="auth-success-icon" aria-hidden="true">✓</div>
          <header className="auth-head">
            <h1 className="auth-title">{tr("Account Created Successfully!")}</h1>
          </header>
          <p className="auth-success-text">
            {tr("Welcome to")} <strong>{tr("Chess Nexus")}</strong>, <strong>{formData.displayName.trim()}</strong>!{' '}
            {tr("Your account is ready — you can log in now.")}
          </p>
          <button type="button" className="ui-btn ui-btn-primary ui-btn-lg auth-submit" onClick={() => nav("/login")}>
            {tr("Login Now")}
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="ui-theme ui-page auth-page">
      <section className="ui-card auth-card auth-card--wide">
        <header className="auth-head">
          <img src="/logo.png" alt={tr("Chess Nexus")} className="auth-logo" />
          <h1 className="auth-title">{tr("Join Chess Nexus")}</h1>
          <p className="auth-sub">{tr("Request an account to start your chess journey!")}</p>
        </header>

        <form onSubmit={handleSubmit} className="auth-form" noValidate>
          <h2 className="auth-section-title">{tr("Personal Information")}</h2>

          <div className="ui-form-row">
            {field('username', tr("Username"), { type: 'text', placeholder: tr("Choose a unique username"), autoComplete: 'username', autoCapitalize: 'none', autoCorrect: 'off' },
              tr("Private: only you and your coach see it. You use it to log in. 3-20 characters, at least 2 letters."))}
            {field('displayName', tr("Display Name"), { type: 'text', placeholder: tr("Name shown to others") },
              tr("Everyone sees this name in games, tournaments and leaderboards. At least 2 letters."))}
          </div>

          {field('email', tr("Email"), { type: 'email', placeholder: tr("your@email.com"), autoComplete: 'email' })}

          <div className="ui-form-row">
            {field('password', tr("Password"), { type: 'password', placeholder: tr("Create a strong password"), autoComplete: 'new-password' },
              tr("Minimum 8 characters"))}
            {field('confirmPassword', tr("Confirm Password"), { type: 'password', placeholder: tr("Re-enter password"), autoComplete: 'new-password' })}
          </div>

          <div className="ui-field">
            <label className="ui-label" htmlFor="country">{tr("Country")} <span className="auth-req">*</span></label>
            <select
              id="country"
              name="country"
              className="ui-select"
              value={formData.country}
              onChange={handleChange}
              aria-invalid={errors.country ? true : undefined}
              aria-describedby={errors.country ? 'country-err' : undefined}
            >
              <option value="">{tr("Select a country")}</option>
              {countries.map((country) => (
                <option key={country} value={country}>{country}</option>
              ))}
            </select>
            {errors.country && <p className="ui-field-error" id="country-err">{tr(errors.country)}</p>}
          </div>

          {/* The "Experience Level" dropdown and the "Chess Accounts" section
              (Lichess + Chess.com usernames) were removed from signup: friction
              at the wrong moment for beginners. Both still exist in the profile,
              and the backend still accepts them. */}

          <div className="auth-actions">
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-lg" onClick={() => nav("/")}>
              {tr("Cancel")}
            </button>
            <button type="submit" className="ui-btn ui-btn-primary ui-btn-lg" disabled={loading}>
              {loading ? tr("Signing up...") : tr("Sign Up")}
            </button>
          </div>

          {/* Coach pitch, below the Sign Up button (most sign-ups are players,
              so it never sits between them and the button). Only plan facts
              that are true on the FREE plan say "unlimited" — the free student
              roster is capped, so students are named without a number. */}
          <div className="auth-pitch">
            <p className="auth-pitch-lead">{tr("Chess Nexus is the complete solution for your chess academy.")}</p>
            <p className="auth-pitch-sub">{tr("Add and teach your students, all in one place, absolutely free:")}</p>
            <ul className="auth-pitch-list">
              <li><span><strong>{tr("UNLIMITED")}</strong> {tr("live classes")}</span></li>
              <li><span><strong>{tr("UNLIMITED")}</strong> {tr("assignments")}</span></li>
              <li><span><strong>{tr("UNLIMITED")}</strong> {tr("batches")}</span></li>
              <li><span><strong>{tr("UNLIMITED")}</strong> {tr("schedule")}</span></li>
              <li><span><strong>{tr("Auto attendance")}</strong></span></li>
              <li><span><strong>{tr("UNLIMITED")}</strong> {tr("activities")}</span></li>
            </ul>
            <p className="auth-pitch-tag">“{tr("Your Chess Academy. Your Rules.")} <span className="auth-pitch-price">₹0</span>”</p>
          </div>
        </form>

        <p className="auth-foot">
          {tr("Already have an account?")}{' '}
          <Link to="/login">{tr("Log in")}</Link>
        </p>
      </section>
    </div>
  );
}

export default SignupRequestForm;
