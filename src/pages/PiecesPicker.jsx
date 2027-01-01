import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import '../css/picker.css';
import { t as tr } from '../i18n/LanguageContext';
import { cachedList, fetchList } from '../services/trainingLists';
import { PickerSkeleton } from './ThemesPicker';

// Compact a count: 124800 → "125k", 980 → "980".
const fmtCount = (n) => {
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '')}k`;
  return `${n}`;
};

// Bucket a piece count into a labelled group (for scannable sections).
const groupFor = (pieces) => {
  if (pieces <= 8) return { name: tr('Few pieces'), slug: 'few', tone: 'success', hint: tr('Endgames & simple positions') };
  if (pieces <= 16) return { name: tr('Medium'), slug: 'mid', tone: 'accent', hint: tr('Middlegame-ish positions') };
  if (pieces <= 24) return { name: tr('Many pieces'), slug: 'many', tone: 'warning', hint: tr('Busy, complex boards') };
  return { name: tr('Full board'), slug: 'full', tone: 'danger', hint: tr('Near-opening positions') };
};

export default function PiecesPicker() {
  const navigate = useNavigate();
  // The last list shows at once; a fresh one replaces it when it arrives.
  const [counts, setCounts] = useState(() => cachedList('pieces'));
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchList('pieces')
      .then(list => { if (alive) setCounts(list); })
      .catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, []);

  // Few / Medium / Many / Full board, in order.
  const groups = useMemo(() => {
    const order = [];
    const bySlug = {};
    for (const c of counts || []) {
      const g = groupFor(c.pieces);
      if (!bySlug[g.slug]) { bySlug[g.slug] = { ...g, items: [] }; order.push(g.slug); }
      bySlug[g.slug].items.push(c);
    }
    return order.map(slug => bySlug[slug]);
  }, [counts]);

  // Picking a count opens Healthy Mix with puzzles that have exactly this many
  // pieces, near the player's rating (handled server-side).
  const pick = (pieces) => navigate(`/training/healthy-mix?pieces=${pieces}`);

  return (
    <div className="ui-page pk-page">
      <div className="pk-wrap">
        <header className="pk-head">
          <Link to="/training" className="ui-btn ui-btn-ghost ui-btn-sm pk-back">{tr("← Back to Training")}</Link>
          <p className="ui-eyebrow">♞ {tr("Pieces")}</p>
          <h1 className="pk-title">{tr("Pick a Piece Count")}</h1>
          <p className="pk-sub">
            {tr("Choose how many pieces are on the board. You'll get puzzles with")} <strong>{tr("exactly that many pieces")}</strong>{tr(", around your current rating (±400).")} {tr("Fewer pieces = simpler positions.")}
          </p>
        </header>

        {!counts && !error && <PickerSkeleton />}
        {!counts && error && <div className="ui-card pk-state" data-tone="danger">{tr("Couldn't load piece counts. Please try again later.")}</div>}
        {counts && counts.length === 0 && <div className="ui-card pk-state">{tr("No puzzles available yet.")}</div>}

        {groups.map(group => (
          <section key={group.slug} className="pk-group" data-tone={group.tone}>
            <div className="pk-group-head">
              <h2 className="pk-group-title">{group.name}</h2>
              <span className="pk-group-hint">{group.hint}</span>
            </div>
            <div className="pk-grid pk-grid--pieces">
              {group.items.map(c => (
                <button key={c.pieces} type="button" className="ui-card pk-card" onClick={() => pick(c.pieces)}>
                  <span className="pk-num">{c.pieces}</span>
                  <span className="pk-card-text">
                    <span className="pk-card-label">{c.pieces} {tr("pieces")}</span>
                    <span className="pk-card-count">{fmtCount(c.count)} {tr("puzzles")}</span>
                  </span>
                  <span className="pk-go" aria-hidden="true">›</span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
