import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import '../css/picker.css';
import { t as tr } from '../i18n/LanguageContext';
import { cachedList, fetchList } from '../services/trainingLists';

// Compact a count for the badge: 11186 → "11.2k", 980 → "980".
const fmtCount = (n) => {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return `${n}`;
};

// Colour per group (css/picker.css tones).
const GROUP_TONE = { Checkmates: 'danger', Tactics: 'accent', Attacks: 'warning', Endgames: 'success' };
// No pawn icons anywhere: an older server still sends ♙ / ♟ for these two.
const ICON_FIX = { '♙': '⏫', '♟': '♔', '♟️': '♔' };

export default function ThemesPicker() {
  const navigate = useNavigate();
  // The last list shows at once; a fresh one replaces it when it arrives.
  const [themes, setThemes] = useState(() => cachedList('themes'));
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchList('themes')
      .then(list => { if (alive) setThemes(list); })
      .catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, []);

  // Keep the server's order, split into groups (Checkmates, Tactics, …).
  const groups = useMemo(() => {
    const order = [];
    const byGroup = {};
    for (const t of themes || []) {
      const g = t.group || tr('Other');
      if (!byGroup[g]) { byGroup[g] = []; order.push(g); }
      byGroup[g].push(t);
    }
    return order.map(name => ({ name, themes: byGroup[name] }));
  }, [themes]);

  // Picking a theme opens Healthy Mix with puzzles only from that theme, near
  // the player's rating (handled server-side).
  const pickTheme = (key) => navigate(`/training/healthy-mix?theme=${encodeURIComponent(key)}`);

  return (
    <div className="ui-page pk-page">
      <div className="pk-wrap">
        <header className="pk-head">
          <Link to="/training" className="ui-btn ui-btn-ghost ui-btn-sm pk-back">{tr("← Back to Training")}</Link>
          <p className="ui-eyebrow">🧩 {tr("Themes")}</p>
          <h1 className="pk-title">{tr("Pick a Theme")}</h1>
          <p className="pk-sub">
            {tr("Train a single pattern. You'll get puzzles")} <strong>{tr("only from the theme you")} {tr("pick")}</strong>{tr(", right around your current rating (±100).")}
          </p>
        </header>

        {!themes && !error && <PickerSkeleton />}
        {!themes && error && <div className="ui-card pk-state" data-tone="danger">{tr("Couldn't load themes. Please try again later.")}</div>}
        {themes && themes.length === 0 && <div className="ui-card pk-state">{tr("No themes available yet.")}</div>}

        {groups.map(group => (
          <section key={group.name} className="pk-group" data-tone={GROUP_TONE[group.name] || 'violet'}>
            <div className="pk-group-head">
              <h2 className="pk-group-title">{group.name}</h2>
              <span className="pk-group-count">{group.themes.length}</span>
            </div>
            <div className="pk-grid">
              {group.themes.map(t => (
                <button key={t.key} type="button" className="ui-card pk-card" onClick={() => pickTheme(t.key)}>
                  <span className="pk-ic" aria-hidden="true">{ICON_FIX[t.icon] || t.icon}</span>
                  <span className="pk-card-text">
                    <span className="pk-card-top">
                      <span className="pk-card-label">{t.label}</span>
                      <span className="pk-card-count">{fmtCount(t.count)} {tr("puzzles")}</span>
                    </span>
                    {t.desc && <span className="pk-card-desc">{t.desc}</span>}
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

// Placeholder cards while the very first list loads (never shown again after).
export function PickerSkeleton() {
  return (
    <div className="pk-grid" aria-busy="true" aria-label={tr("Loading…")}>
      {Array.from({ length: 6 }, (_, i) => <div key={i} className="ui-card pk-card pk-skel" />)}
    </div>
  );
}
