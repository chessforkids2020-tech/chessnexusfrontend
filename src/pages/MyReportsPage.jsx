import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api";
import SEO from "../components/SEO";
import { t as tr } from '../i18n/LanguageContext';
// Modern theme: shared .ui-* components (css/ui.css, loaded globally) plus the
// few page-only rules in css/my-reports.css.
import '../css/my-reports.css';

const fmt = (d) =>
  d ? new Date(d).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "";

// Badge per report status. Unknown statuses fall back to "open".
const STATUS = {
  open: { label: () => tr("Awaiting reply"), badge: "ui-badge-warning" },
  replied: { label: () => tr("Replied"), badge: "ui-badge-success" },
  closed: { label: () => tr("Closed"), badge: "" },
};

export default function MyReportsPage() {
  const [reports, setReports] = useState([]);
  const [state, setState] = useState("loading"); // 'loading' | 'ready' | 'error'

  const load = useCallback(async (isAlive = () => true) => {
    setState("loading");
    try {
      const res = await api.get("/api/reports/mine");
      const list = Array.isArray(res.data) ? res.data : [];
      if (!isAlive()) return;
      setReports(list);
      setState("ready");
      // Mark any unread replies as read so the badge clears. The list keeps
      // its readByUser=false flag for this visit, so the "New" marker stays
      // visible until the user leaves the page.
      list
        .filter((r) => r.status === "replied" && r.readByUser === false)
        .forEach((r) => api.put(`/api/reports/${r._id}/read`).catch(() => {}));
    } catch {
      // Shown as an error, not as "no reports": a failed request must not
      // tell someone their reports are gone.
      if (isAlive()) setState("error");
    }
  }, []);

  useEffect(() => {
    let alive = true;
    load(() => alive);
    return () => { alive = false; };
  }, [load]);

  return (
    <div className="ui-theme ui-page">
      <SEO title={tr("My Reports — Chess Nexus")} canonical="/my-reports" noIndex />

      <div className="ui-container ui-container-medium">
        {/* Header text and the "New report" action share a row from sm up. The
            row is its own wrapper, so .ui-page-header (and a skin's divider
            under it) keeps its normal column layout. */}
        <div className="myrep-top">
          <header className="ui-page-header myrep-header">
          <p className="ui-eyebrow">{tr("Support")}</p>
          <h1 className="ui-page-title">{tr("My Reports")}</h1>
          <p className="ui-page-subtitle">
            {tr("Your reports and replies from the Chess Nexus team.")}
          </p>
          </header>
          {state === "ready" && reports.length > 0 && (
            <Link to="/report" className="ui-btn ui-btn-primary myrep-new">
              {tr("New report")}
            </Link>
          )}
        </div>

        {state === "loading" && (
          <div className="ui-card">
            <div className="ui-empty" role="status">
              <span className="ui-spinner myrep-spinner" aria-hidden="true" />
              <p className="ui-text-small">{tr("Loading…")}</p>
            </div>
          </div>
        )}

        {state === "error" && (
          <div className="ui-card">
            <div className="ui-empty" role="alert">
              <span className="ui-empty-icon" aria-hidden="true">⚠️</span>
              <p className="ui-empty-title">{tr("Couldn't load your reports")}</p>
              <p className="ui-text-small">{tr("Check your connection and try again.")}</p>
              <button type="button" className="ui-btn ui-btn-secondary" onClick={() => load()}>
                {tr("Try again")}
              </button>
            </div>
          </div>
        )}

        {state === "ready" && reports.length === 0 && (
          <div className="ui-card">
            <div className="ui-empty">
              <span className="ui-empty-icon" aria-hidden="true">📭</span>
              <p className="ui-empty-title">{tr("You haven't sent any reports yet.")}</p>
              <p className="ui-text-small">
                {tr("Found a bug or something that needs our attention? We reply to every report.")}
              </p>
              <Link to="/report" className="ui-btn ui-btn-primary">
                {tr("Submit a Report")}
              </Link>
            </div>
          </div>
        )}

        {state === "ready" && reports.length > 0 && (
          <ul className="myrep-list">
            {reports.map((r) => {
              const st = STATUS[r.status] || STATUS.open;
              const isNew = r.status === "replied" && r.readByUser === false;
              return (
                <li key={r._id} className="ui-card">
                  <article className="ui-card-body myrep-item">
                    <div className="myrep-item-head">
                      <h2 className="ui-card-title myrep-subject">{r.subject}</h2>
                      <div className="myrep-badges">
                        {isNew && <span className="ui-badge ui-badge-accent">{tr("New reply")}</span>}
                        <span className={`ui-badge ${st.badge}`.trim()}>{st.label()}</span>
                      </div>
                    </div>
                    <time className="ui-caption myrep-date" dateTime={r.createdAt}>
                      {fmt(r.createdAt)}
                    </time>

                    <p className="ui-text myrep-body">{r.details}</p>

                    {r.reply ? (
                      <section className="myrep-reply" aria-label={tr("Reply from the Chess Nexus team")}>
                        <p className="myrep-reply-head">
                          <span>{tr("Chess Nexus Team replied")}</span>
                          {r.repliedAt && (
                            <time className="myrep-reply-date" dateTime={r.repliedAt}>
                              {fmt(r.repliedAt)}
                            </time>
                          )}
                        </p>
                        <p className="ui-text myrep-reply-body">{r.reply}</p>
                      </section>
                    ) : r.status !== "closed" && (
                      <p className="ui-hint myrep-waiting">
                        {tr("The team will review this and reply here shortly.")}
                      </p>
                    )}
                  </article>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
