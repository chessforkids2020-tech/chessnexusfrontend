// components/TestimonialCard.jsx — a star rating + short testimonial form.
//
// The SAME testimonial in two places, only the wording differs:
//   Settings → Member tab   (players)  <TestimonialCard />
//   Coach → Profile          (coaches)  <TestimonialCard variant="coach" />
// Both post to /api/testimonials, so admins read them all in one list.
//
// Modern theme: ui-card / ui-textarea / ui-btn (css/ui.css), laid out by
// css/member-panel.css (mp-*).
import React, { useEffect, useState } from 'react';
import api from '../api';
import { t as tr } from '../i18n/LanguageContext';
import '../css/member-panel.css';

const COPY = {
  player: {
    title: () => tr("💬 Share your experience"),
    intro: () => tr("Enjoying Chess Nexus? Leave a rating and a few words — it helps us and other players."),
    label: () => tr("Your testimonial"),
    placeholder: () => tr("What do you like about Chess Nexus? What's helped you improve?"),
  },
  coach: {
    title: () => tr("💬 Share your coaching experience"),
    intro: () => tr("How is Chess Nexus working for your classes? Your rating and a few words help other coaches decide — and tell us what to build next."),
    label: () => tr("Your testimonial as a coach"),
    placeholder: () => tr("What has Chess Nexus made easier for you and your students? Classes, homework, attendance, parent reports…"),
  },
};

export default function TestimonialCard({ variant = 'player', className = '' }) {
  const copy = COPY[variant] || COPY.player;
  const id = `tc-${variant}`;
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [existing, setExisting] = useState(null);   // user's latest testimonial
  const [justSent, setJustSent] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    api.get('/api/testimonials/mine')
      .then(r => setExisting(r.data?.testimonial || null))
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  const submit = async () => {
    setError('');
    if (!rating) return setError(tr('Please tap a star rating first.'));
    if (!text.trim()) return setError(tr('Please write a short testimonial.'));
    setSubmitting(true);
    try {
      const r = await api.post('/api/testimonials', { rating, text: text.trim() });
      setExisting(r.data.testimonial);
      setJustSent(true);
      setText('');
      setRating(0);
    } catch (err) {
      setError(err.response?.data?.message || tr('Could not submit. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  const shown = hover || rating;

  return (
    <section className={`ui-card ${className}`} aria-labelledby={`${id}-title`}>
      <div className="ui-card-body">
        <div className="ui-card-header">
          <h2 id={`${id}-title`} className="ui-card-title">{copy.title()}</h2>
          <p className="ui-text-small">{copy.intro()}</p>
        </div>

        <form className="mp-review" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          {loaded && existing && !justSent && (
            <p className="ui-alert ui-alert-success">
              {tr("You already shared a {rating}★ testimonial — thank you! You can send an updated one below anytime.", { rating: existing.rating })}
            </p>
          )}
          {justSent && (
            <p className="ui-alert ui-alert-success" role="status">{tr("✅ Thank you! Your testimonial was submitted.")}</p>
          )}

          <fieldset className="mp-rating">
            <legend className="ui-label">{tr("Your rating")}</legend>
            <div className="mp-stars" onMouseLeave={() => setHover(0)}>
              {[1, 2, 3, 4, 5].map(i => (
                <button
                  key={i}
                  type="button"
                  className="mp-star"
                  data-filled={shown >= i || undefined}
                  aria-pressed={rating === i}
                  aria-label={tr("{i} star{v1}", { i: i, v1: i > 1 ? 's' : '' })}
                  onMouseEnter={() => setHover(i)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(0)}
                  onClick={() => setRating(i)}
                >★</button>
              ))}
              <span className="mp-rating-value" aria-live="polite">
                {rating ? `${rating} / 5` : tr('Tap to rate')}
              </span>
            </div>
          </fieldset>

          <div className="ui-field">
            <label className="ui-label" htmlFor={`${id}-text`}>{copy.label()}</label>
            <textarea
              id={`${id}-text`}
              className="ui-textarea"
              value={text}
              onChange={e => setText(e.target.value)}
              maxLength={600}
              rows={4}
              placeholder={copy.placeholder()}
            />
            <span className="ui-caption mp-count">{text.length}/600</span>
          </div>

          {error && <p className="ui-alert ui-alert-error" role="alert">{error}</p>}

          <div className="mp-review-actions">
            <button type="submit" className="ui-btn ui-btn-primary" disabled={submitting}>
              {submitting && <span className="ui-spinner" aria-hidden="true" />}
              {submitting ? tr('Submitting…') : justSent ? tr('Submit another') : tr('🚀 Submit testimonial')}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
