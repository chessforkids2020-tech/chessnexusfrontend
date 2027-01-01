import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { resolveApiAssetUrl } from '../../api';
import { t as tr } from '../../i18n/LanguageContext';
import { peekGet, cachedGet } from '../../services/mastersCache';
import '../../css/master-games.css';

// ── All Master-Games players ──────────────────────────────────────────────────
// Every curated player as a card (same look as the home "Featured players" row).
// Click a card → that player's games page. Public page — no login required.

// Bundled photos have small WebP copies (~8 KB vs ~300 KB PNG); the original
// is the fallback (fallback = true) if a WebP is missing.
function photoSrc(url, fallback = false) {
  if (!url) return '';
  if (url.startsWith('/players/')) return fallback ? url : url.replace(/\.png$/i, '.webp');
  return resolveApiAssetUrl(url);
}

function displayName(name) {
  if (!name) return '';
  const i = name.indexOf(',');
  if (i === -1) return name;
  const last = name.slice(0, i).trim();
  const first = name.slice(i + 1).trim();
  return first ? `${first} ${last}` : last;
}

// Photo with a graceful fallback: if the profile has no photoUrl OR the image file
// 404s (a player whose picture hasn't been added yet), show the letter avatar
// instead of the browser's broken-image icon + alt text.
function PlayerPhoto({ player }) {
  // 0 = WebP copy, 1 = original image, 2 = both failed → letter avatar.
  const [tries, setTries] = useState(0);
  const src = player.photoUrl && tries < 2 ? photoSrc(player.photoUrl, tries === 1) : '';
  return (
    <span className="mgh-photo">
      {src
        ? <img src={src} alt={displayName(player.name)} className="mgh-photo-img" loading="lazy" decoding="async" onError={() => setTries(t => t + 1)} />
        : <span className="mgh-photo-letter">{displayName(player.name).charAt(0).toUpperCase()}</span>}
    </span>
  );
}

export default function AllPlayers() {
  const navigate = useNavigate();
  // Saved list (services/mastersCache, kept on the device) shows at once.
  const [players, setPlayers] = useState(() => peekGet('/api/master-games/players-all')?.players || []);
  const [loading, setLoading] = useState(() => !peekGet('/api/master-games/players-all'));

  useEffect(() => {
    cachedGet('/api/master-games/players-all', undefined, { persist: true })
      .then(data => setPlayers(data?.players || []))
      .catch(() => setPlayers([]))
      .finally(() => setLoading(false));
  }, []);

  const openPlayer = (name) => navigate(`/master-games/player/${encodeURIComponent(name)}`);
  const fmt = (n) => (n == null ? '—' : n.toLocaleString());

  return (
    <div className="ui-theme ui-page mgh-page mgb-page">
      <div className="ui-container">
        <header className="mgb-head">
          <Link to="/master-games" className="ui-btn ui-btn-secondary ui-btn-sm ui-btn-icon mgb-back"
            aria-label={tr("Master Games")} title={tr("Master Games")}>←</Link>
          <h1 className="ui-page-title mgb-title">{tr("All players")}</h1>
          <span className="mgb-count" aria-live="polite">
            {loading ? <><span className="ui-spinner" /> {tr("Loading…")}</> : tr("{length} player{v1}", { length: players.length, v1: players.length === 1 ? '' : 's' })}
          </span>
        </header>

        <div className="mgp-grid">
          {players.map(p => (
            <button key={p.name} type="button" className="mgh-player" onClick={() => openPlayer(p.name)}>
              <PlayerPhoto player={p} />
              <span className="mgh-player-name">
                {p.title && <span className="mgh-player-title">{p.title} </span>}{displayName(p.name)}
              </span>
              <span className="mgh-player-count">{fmt(p.games)} {tr("games")}</span>
            </button>
          ))}
        </div>
        {!loading && players.length === 0 && (
          <div className="ui-empty">
            <span className="ui-empty-icon" aria-hidden="true">♚</span>
            <p className="ui-empty-title">{tr("No players found.")}</p>
          </div>
        )}
      </div>
    </div>
  );
}
