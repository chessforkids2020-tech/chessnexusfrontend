import React, { useState } from "react";
import api from '../api';
import SEO from '../components/SEO';
import { t as tr } from '../i18n/LanguageContext';
// Modern theme: shared .ui-* components (css/ui.css, loaded globally) plus the
// few page-only rules in css/contact.css.
import '../css/contact.css';

const EMPTY = { name: '', email: '', message: '' };

export default function ContactPage() {
  const [form, setForm] = useState(EMPTY);
  const [sending, setSending] = useState(false);
  // { kind: 'success' | 'error', text } — kind is tracked separately because the
  // text is translated, so it can't be inspected to decide the colour.
  const [status, setStatus] = useState(null);

  const update = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (sending) return;
    setStatus(null);
    setSending(true);
    const failed = { kind: 'error', text: tr('Failed to send message. Please try again.') };
    try {
      const res = await api.post('/api/public/contact', form);
      if (res.data && res.data.ok) {
        setStatus({ kind: 'success', text: tr('Message sent successfully!') });
        setForm(EMPTY);
      } else {
        setStatus(failed);
      }
    } catch {
      setStatus(failed);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="ui-theme ui-page">
      <SEO
        title={tr("Contact Us — Chess Nexus")}
        description={tr("Get in touch with the Chess Nexus team. Report issues, suggest features, or ask questions about our free online chess platform.")}
        canonical="/contact"
      />

      <div className="ui-container ui-container-narrow">
        <header className="ui-page-header ui-page-header-center">
          <p className="ui-eyebrow">{tr("Support")}</p>
          <h1 className="ui-page-title">{tr("Contact Us")}</h1>
          <p className="ui-page-subtitle">
            {tr("Questions, bug reports or feature ideas: we read every message.")}
          </p>
        </header>

        <div className="ui-card">
          <div className="ui-card-body">
            <div className="ui-card-header">
              <h2 className="ui-card-title">{tr("Send your Message")}</h2>
            </div>

            <form className="ui-form" onSubmit={handleSubmit}>
              <div className="ui-form-row">
                <div className="ui-field">
                  <label htmlFor="contact-name" className="ui-label">{tr("Name")}</label>
                  <input
                    type="text"
                    id="contact-name"
                    name="name"
                    autoComplete="name"
                    className="ui-input"
                    placeholder={tr("Enter your name")}
                    value={form.name}
                    onChange={update('name')}
                    required
                  />
                </div>
                <div className="ui-field">
                  <label htmlFor="contact-email" className="ui-label">{tr("Email")}</label>
                  <input
                    type="email"
                    id="contact-email"
                    name="email"
                    autoComplete="email"
                    className="ui-input"
                    placeholder={tr("Enter your email")}
                    value={form.email}
                    onChange={update('email')}
                    required
                  />
                </div>
              </div>

              <div className="ui-field">
                <label htmlFor="contact-message" className="ui-label">{tr("Message")}</label>
                <textarea
                  id="contact-message"
                  name="message"
                  className="ui-textarea"
                  placeholder={tr("Write your message here...")}
                  value={form.message}
                  onChange={update('message')}
                  rows={6}
                  required
                />
              </div>

              {status && (
                <p
                  role={status.kind === 'error' ? 'alert' : 'status'}
                  className={`ui-alert ${status.kind === 'success' ? 'ui-alert-success' : 'ui-alert-error'}`}
                >
                  {status.text}
                </p>
              )}

              <div className="contact-actions">
                <button type="submit" className="ui-btn ui-btn-primary contact-submit" disabled={sending}>
                  {sending && <span className="ui-spinner" aria-hidden="true" />}
                  {sending ? tr("Sending…") : tr("Send Message")}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
