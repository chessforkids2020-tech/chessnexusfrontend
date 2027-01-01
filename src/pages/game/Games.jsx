// pages/game/Games.jsx — the Play page (/games).
//
// Built on the shared theme components (css/ui.css), so every theme and gaming
// skin styles it; page styles are in css/play.css (pl-). Each play card takes
// its colour from data-tone. When an arena tournament is live, the hero sits
// beside a small board that follows the top game (LiveTournamentBoard).
import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api from '../../api';
import AboutFeatureCTA from '../../components/marketing/AboutFeatureCTA';
import FriendGameSetup from './FriendGameSetup';
import LiveTournamentBoard from './LiveTournamentBoard';
import HeroArenaScene from './HeroArenaScene';
import { FriendsScene, RobotScene, ReplayScene, ArenaScene } from './PlayCardScenes';

// The 3D-style illustration on each play card.
const CARD_SCENES = { friend: FriendsScene, stockfish: RobotScene, replay: ReplayScene, arena: ArenaScene };
import '../../css/play.css';
import { t as tr } from '../../i18n/LanguageContext';

// Drop a trailing date like "– 24 Jun 2026" from a tournament name.
const cleanName = (n) => (n || '').replace(/\s*[–-]\s*\d{1,2}\s+\w+\s+\d{4}\s*$/, '').trim();
const tcOf = (t) => (t?.timeControl ? `${t.timeControl.minutes}+${t.timeControl.seconds}` : '');

// Background pieces drifting up (positions and timing live in the CSS).
const DRIFT = ['♔', '♕', '♖', '♗', '♘', '♚', '♛', '♜'];

// The live board: small on desktop, a little wider on phones.
const liveBoardSize = () => {
  const w = typeof window !== 'undefined' ? window.innerWidth : 1200;
  if (w > 1024) return 272;
  return Math.max(220, Math.min(340, w - 64));
};

export default function Games() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [showFriendSetup, setShowFriendSetup] = useState(false);
  const [tournaments, setTournaments] = useState([]);
  const [recentFinished, setRecentFinished] = useState([]);
  const [nowTick, setNowTick] = useState(Date.now());
  const [boardSize, setBoardSize] = useState(liveBoardSize);

  // Auto-open "Play with a Friend" when arriving with ?friend=1 (e.g. from the
  // Social Hub friends list "Play" button).
  useEffect(() => {
    if (searchParams.get('friend') === '1') setShowFriendSetup(true);
  }, [searchParams]);

  // Tick every second so the hero countdown updates live.
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const onResize = () => setBoardSize(liveBoardSize());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // The tournament list is refreshed every minute, so the live board appears
  // when a tournament starts and goes when it ends, without a reload. A failed
  // refresh keeps what is on screen.
  useEffect(() => {
    const load = () => api.get('/api/arenatournament/list')
      .then((res) => setTournaments(res.data.tournaments || []))
      .catch(() => {});
    load();
    const id = setInterval(load, 60000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    api.get('/api/arenatournament/recent-finished')
      .then((res) => setRecentFinished((res.data.tournaments || []).slice(0, 3)))
      .catch(() => {});
  }, []);

  // The single tournament to feature: a live one if any, otherwise the soonest
  // upcoming. null = nothing worth highlighting.
  const featured = (() => {
    if (!tournaments.length) return null;
    const live = tournaments.find((t) => t.status === 'active' || t.status === 'lobby');
    if (live) return live;
    return tournaments
      .filter((t) => t.status === 'scheduled' && t.scheduledStartTime)
      .sort((a, b) => new Date(a.scheduledStartTime) - new Date(b.scheduledStartTime))[0] || null;
  })();
  // Games are only being played once the tournament is under way.
  const liveTournament = featured?.status === 'active' ? featured : null;

  const playOptions = [
    { id: 'friend', tone: 'success', icon: '🤝', title: tr('Play with a Friend'),
      blurb: tr('Share a code and talk while you play — free voice call built in.'), action: () => setShowFriendSetup(true) },
    // Play vs the engine, entirely in the browser (Stockfish WASM).
    { id: 'stockfish', tone: 'accent', icon: '🤖', title: tr('Play vs Stockfish'),
      blurb: tr('Six strength levels, any time control, from any position.'), action: () => navigate('/play/ai') },
    { id: 'replay', tone: 'violet', icon: '🎬', title: tr('Replay Training'),
      blurb: tr('Replay a real game and find the winning side\'s moves yourself.'), action: () => navigate('/replay-training') },
    { id: 'arena', tone: 'warning', icon: '🏆', title: tr('Arena Tournament'),
      blurb: tr('Back-to-back games against new opponents. Climb the board.'), action: () => navigate('/arenatournament') },
    // 3D Arena and Live Broadcasting cards removed for now (2026-12-30). To
    // bring them back, restore them (and the open3DArena helper) from the
    // backup: frontend/backups/play-3d-broadcast-2026-12-30/Games.jsx.
  ];

  const hero = featured && (() => {
    const start = featured.scheduledStartTime ? new Date(featured.scheduledStartTime).getTime() : null;
    const diff = start ? start - nowTick : 0;
    const isLive = featured.status === 'active' || featured.status === 'lobby' || (start && diff <= 0);
    const tc = tcOf(featured);
    let countdown = '';
    if (!isLive && diff > 0) {
      const h = Math.floor(diff / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      countdown = h > 0 ? `${h}h ${m}m ${s}s` : `${m}:${String(s).padStart(2, '0')}`;
    }
    const name = cleanName(featured.name);
    return (
      <section className="ui-card pl-hero" data-tone={isLive ? 'danger' : 'warning'} aria-label={tr('Featured tournament')}>
        <HeroArenaScene />
        <span className="pl-hero-glow" aria-hidden="true" />
        <span className="pl-hero-trophy" aria-hidden="true">🏆</span>
        <div className="pl-hero-body">
          <div className="pl-hero-meta">
            <span className="pl-hero-badge">
              {isLive && <span className="pl-live-dot" aria-hidden="true" />}
              {isLive ? tr('Live now') : tr('Upcoming Tournament')}
            </span>
            {tc && <span>⏱ {tc}</span>}
            <span>👥 {featured.participantCount ?? 0} {tr('joined')}</span>
          </div>
          <h2 className="pl-hero-name" title={name}>{name}</h2>
          <p className="pl-hero-when">
            {isLive ? tr('🔴 Join the action now') : countdown ? tr('Starts in {countdown}', { countdown }) : tr('Starting soon')}
          </p>
          <div className="pl-hero-actions">
            <button type="button" className="ui-btn ui-btn-primary pl-hero-join" onClick={() => navigate(`/arenatournament/lobby/${featured._id}`)}>
              {isLive ? tr('Join now →') : tr('Join tournament →')}
            </button>
            <button type="button" className="ui-btn ui-btn-secondary" onClick={() => navigate('/arenatournament')}>
              {tr('All tournaments')}
            </button>
          </div>
        </div>
      </section>
    );
  })();

  const points = [
    { icon: '✅', label: tr('Win'), value: tr('+2 pts') },
    { icon: '🤝', label: tr('Draw'), value: tr('+1 pt') },
    { icon: '🐦', label: tr('Early Bird'), desc: tr('Join before tournament starts'), value: tr('+3 pts') },
    { icon: '⚡', label: tr('Comeback Surge'), desc: tr('Last place → 2 wins in a row'), value: tr('+4 pts') },
    { icon: '👑', label: tr('Beat Crown holder'), value: tr('+4 pts') },
    { icon: '🎁', label: tr('Carry Bonus'), desc: tr('From previous tournament'), value: tr('up to +4') },
  ];
  const crowns = [
    { emoji: '👑', label: tr('Gold Crown'), req: tr('1 tournament win'), tone: 'warning' },
    { emoji: '👑', label: tr('Platinum Crown'), req: tr('3 consecutive wins'), tone: 'platinum' },
    { emoji: '💎', label: tr('Gem Crown'), req: tr('5 tournament wins'), tone: 'violet' },
  ];

  return (
    <div className="ui-theme ui-page pl-page">
      <div className="pl-drift" aria-hidden="true">
        {DRIFT.map((p, i) => <span key={i} className="pl-drift-p">{p}</span>)}
      </div>

      <div className="ui-container pl-wrap">
        {(hero || liveTournament) && (
          <div className="pl-top" data-live={liveTournament ? 'true' : undefined}>
            {hero}
            {liveTournament && <LiveTournamentBoard key={liveTournament._id} tournament={liveTournament} boardSize={boardSize} />}
          </div>
        )}

        <ul className="pl-cards">
          {playOptions.map((o) => (
            <li key={o.id} className="pl-card-li">
              <button type="button" className="ui-card pl-card" data-tone={o.tone} disabled={o.disabled}
                      onClick={() => !o.disabled && Promise.resolve(o.action()).catch(console.error)}>
                <span className="pl-card-shine" aria-hidden="true" />
                {CARD_SCENES[o.id] && (
                  <span className="pl-card-art">{React.createElement(CARD_SCENES[o.id])}</span>
                )}
                <span className="pl-card-text">
                  {/* The emoji only stands in when a card has no illustration. */}
                  {!CARD_SCENES[o.id] && (
                    <span className="pl-card-ring"><span className="pl-card-icon" aria-hidden="true">{o.icon}</span></span>
                  )}
                  <span className="pl-card-title">{o.title}</span>
                  <span className="pl-card-divider" aria-hidden="true"><span>♛</span></span>
                  <span className="pl-card-blurb">{o.blurb}</span>
                  {o.disabled
                    ? <span className="pl-card-soon">{o.disabledLabel || tr('🔜 Coming Soon')}</span>
                    : <span className="pl-card-cta" aria-hidden="true">→</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>

        {recentFinished.length > 0 && (
          <section className="ui-card pl-section">
            <h2 className="pl-section-title"><span aria-hidden="true">🏁</span> {tr('Recently Finished Tournaments')}</h2>
            <ul className="pl-finished">
              {recentFinished.map((t) => (
                <li key={t._id}>
                  <button type="button" className="pl-fin" onClick={() => navigate(`/arenatournament/leaderboard/${t._id}`)}>
                    <span className="pl-fin-top">
                      <span className="pl-fin-name">🏆 {cleanName(t.name)}</span>
                      <span className="pl-fin-tag">{tr('FINISHED')}</span>
                    </span>
                    <span className="pl-fin-meta">
                      <span>⏱ {tcOf(t) || '?'}</span>
                      <span>👥 {t.participantCount ?? 0} {tr('players')}</span>
                    </span>
                    <span className="pl-fin-link">{tr('View Results →')}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="ui-card pl-section">
          <h2 className="pl-section-title">{tr('🏆 Tournament Rewards')}</h2>
          <div className="pl-rewards">
            <div className="pl-col">
              <h3 className="pl-col-title">{tr('Points')}</h3>
              {points.map(({ icon, label, desc, value }) => (
                <div key={label} className="pl-row">
                  <span className="pl-row-icon" aria-hidden="true">{icon}</span>
                  <span className="pl-row-body">
                    <span className="pl-row-label">{label}</span>
                    {desc && <span className="pl-row-desc">{desc}</span>}
                  </span>
                  <span className="pl-row-value">{value}</span>
                </div>
              ))}
            </div>
            <div className="pl-col">
              <h3 className="pl-col-title">{tr('Crown Tiers')}</h3>
              {crowns.map(({ emoji, label, req, tone }) => (
                <div key={label} className="pl-row" data-tone={tone}>
                  <span className="pl-row-icon pl-crown" aria-hidden="true">{emoji}</span>
                  <span className="pl-row-body">
                    <span className="pl-row-label pl-crown-label">{label}</span>
                    <span className="pl-row-desc">{req}</span>
                  </span>
                </div>
              ))}
              <p className="pl-fine">{tr("⚠️ Crown is only lost if you participate and don't finish 1st")}</p>
              <p className="pl-fine">
                {tr('Any player who beats a crowned player gets')} <b className="pl-hl-warn">{tr('+4 pts')}</b> {tr('for that win')}
              </p>
              <h3 className="pl-col-title pl-col-title-gap">{tr('Carry-Forward Bonus 🎁')}</h3>
              <p className="pl-carry">
                {tr('Play')} <b>{tr('≥ 3 games')}</b> {tr('in')} <b>{tr('3 separate tournaments')}</b> {tr('→ earn')}{' '}
                <b>{tr('+2 carry pts')}</b> {tr('(max +4). Auto-applied as your starting score next tournament. Expires in')}{' '}
                <b>{tr('5 days')}</b>.
              </p>
            </div>
          </div>
        </section>

        <AboutFeatureCTA
          links={[
            { label: tr('About Games'), to: '/play-chess-online' },
            { label: tr('About 3D Arena'), to: '/3d-chess-arena-tournament' },
          ]}
        />
      </div>

      {showFriendSetup && <FriendGameSetup onClose={() => setShowFriendSetup(false)} />}
    </div>
  );
}
