import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api";
import SEO from "../components/SEO";
import { useAuth } from "../contexts/AuthContext";
import { t as tr } from '../i18n/LanguageContext';
// Modern theme: shared .ui-* components (css/ui.css, loaded globally) plus the
// few page-only rules in css/report.css.
import '../css/report.css';

const EMPTY = { email: "", subject: "", details: "" };

export default function ReportPage() {
  const { user } = useAuth();
  const isLoggedIn = !!user && user.role !== "guest";
  const displayName = user?.displayName || user?.username || "";

  const [form, setForm] = useState(EMPTY);
  const [status, setStatus] = useState(""); // '' | 'ok' | 'error'
  const [submitting, setSubmitting] = useState(false);

  const update = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  // The form is replaced by the confirmation on success. Move focus to its
  // heading so keyboard and screen-reader users land on the result instead of
  // on <body>, where the submit button used to be.
  const doneHeading = useRef(null);
  useEffect(() => {
    if (status === "ok") doneHeading.current?.focus();
  }, [status]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setStatus("");
    setSubmitting(true);
    try {
      const payload = {
        subject: form.subject,
        details: form.details,
        // email is only needed/used for guests; backend ignores it when logged in
        ...(isLoggedIn ? {} : { email: form.email }),
      };
      const res = await api.post("/api/reports", payload);
      if (res.data && res.data.ok) {
        setStatus("ok");
        setForm(EMPTY);
      } else {
        setStatus("error");
      }
    } catch {
      setStatus("error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="ui-theme ui-page">
      <SEO
        title={tr("Report a Problem — Chess Nexus")}
        description={tr("Report a bug, issue, or complaint to the Chess Nexus team. We review every report and reply directly to you.")}
        canonical="/report"
      />

      <div className="ui-container ui-container-narrow">
        <header className="ui-page-header ui-page-header-center">
          <p className="ui-eyebrow">{tr("Support")}</p>
          <h1 className="ui-page-title">{tr("Submit a Report")}</h1>
          <p className="ui-page-subtitle">
            {tr("Found a bug or something that needs our attention? Tell us below: the Chess Nexus team reviews every report.")}
          </p>
        </header>

        <div className="ui-card">
          <div className="ui-card-body">
            {status === "ok" ? (
              <div className="report-done" role="status">
                <span className="report-done-icon" aria-hidden="true">✓</span>
                <h2 className="ui-card-title" tabIndex={-1} ref={doneHeading}>
                  {tr("Report received")}
                </h2>
                <p className="ui-text report-done-text">
                  {isLoggedIn
                    ? tr("Thanks, {name}! The Chess Nexus team will review your report and reply in your inbox.", { name: displayName })
                    : tr("Thanks! The Chess Nexus team will review your report and reply to your email shortly.")}
                </p>
                <div className="report-actions report-actions-center">
                  {isLoggedIn && (
                    <Link to="/my-reports" className="ui-btn ui-btn-primary report-btn">
                      {tr("View My Reports")}
                    </Link>
                  )}
                  <button
                    type="button"
                    className="ui-btn ui-btn-secondary report-btn"
                    onClick={() => setStatus("")}
                  >
                    {tr("Submit another")}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="ui-card-header">
                  <h2 className="ui-card-title">
                    {isLoggedIn ? tr("Tell us what happened") : tr("Report a problem")}
                  </h2>
                </div>

                <form className="ui-form" onSubmit={handleSubmit}>
                  {isLoggedIn ? (
                    <div className="ui-field">
                      <label htmlFor="rep-username" className="ui-label">{tr("Username")}</label>
                      <input
                        type="text"
                        id="rep-username"
                        className="ui-input"
                        value={displayName}
                        disabled
                      />
                      <p className="ui-hint">{tr("We'll reply to the inbox on your account.")}</p>
                    </div>
                  ) : (
                    <div className="ui-field">
                      <label htmlFor="rep-email" className="ui-label">{tr("Email")}</label>
                      <input
                        type="email"
                        id="rep-email"
                        name="email"
                        autoComplete="email"
                        className="ui-input"
                        placeholder={tr("Enter your email")}
                        value={form.email}
                        onChange={update("email")}
                        required
                      />
                      <p className="ui-hint">{tr("We'll send our reply here.")}</p>
                    </div>
                  )}

                  <div className="ui-field">
                    <label htmlFor="rep-subject" className="ui-label">{tr("Subject")}</label>
                    <input
                      type="text"
                      id="rep-subject"
                      name="subject"
                      className="ui-input"
                      placeholder={tr("Briefly, what is this about?")}
                      value={form.subject}
                      onChange={update("subject")}
                      required
                    />
                  </div>

                  <div className="ui-field">
                    <label htmlFor="rep-details" className="ui-label">
                      {isLoggedIn ? tr("Details") : tr("Complaint")}
                    </label>
                    <textarea
                      id="rep-details"
                      name="details"
                      className="ui-textarea"
                      placeholder={tr("Describe the issue in as much detail as you can...")}
                      value={form.details}
                      onChange={update("details")}
                      rows={6}
                      required
                    />
                  </div>

                  {status === "error" && (
                    <p role="alert" className="ui-alert ui-alert-error">
                      {tr("Couldn't send your report. Please try again.")}
                    </p>
                  )}

                  <div className="report-actions">
                    <button type="submit" className="ui-btn ui-btn-primary report-btn" disabled={submitting}>
                      {submitting && <span className="ui-spinner" aria-hidden="true" />}
                      {submitting ? tr("Sending…") : isLoggedIn ? tr("Report Now") : tr("Submit Report")}
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
