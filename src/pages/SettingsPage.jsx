import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import Chessboard from '../components/Chessboard';
import { useGamePrefs, MOVE_SPEEDS } from '../contexts/GamePrefsContext';
import CustomBoardColors from '../components/CustomBoardColors';
import { BOARD_THEMES, useBoardTheme } from '../contexts/BoardThemeContext';
import AppThemePanel from '../components/AppThemePanel';
import { PIECE_THEMES, usePieceTheme } from '../contexts/PieceThemeContext';
import AvatarStudio from '../components/AvatarStudio';
import ProfilePanel from '../components/ProfilePanel';
import MemberPanel from '../components/MemberPanel';
import ChessboardDevicePanel from '../components/ChessboardDevicePanel';
import { useT, useLanguage, LANGUAGES } from '../i18n/LanguageContext';
import api from '../api';
// Modern theme: shared .ui-* components (css/ui.css, loaded globally) plus the
// page-only rules in css/settings.css.
import '../css/settings.css';

// Mini 2×2 swatch previewing a board theme. Colours are data, so they stay
// inline; everything else is in settings.css.
function BoardSwatch({ light, dark, size = 44 }) {
  return (
    <span className="settings-swatch" style={{ width: size, height: size }} aria-hidden="true">
      <span style={{ background: light }} />
      <span style={{ background: dark }} />
      <span style={{ background: dark }} />
      <span style={{ background: light }} />
    </span>
  );
}

// Mini piece preview — a knight on a 2×2 board in the user's board colours.
function PieceSwatch({ pathFn, light, dark, size = 56 }) {
  return (
    <span className="settings-swatch" style={{ width: size, height: size }} aria-hidden="true">
      <span style={{ background: light }} />
      <span style={{ background: dark }} />
      <span style={{ background: dark }} />
      <span style={{ background: light }} />
      <img src={pathFn('wN')} alt="" className="settings-swatch-piece" draggable={false} />
    </span>
  );
}

// One tile in the board / piece grids.
function OptionCard({ isActive, onClick, defaultBadge, label, children }) {
  const t = useT();
  return (
    <button type="button" className="settings-option" aria-pressed={isActive} onClick={onClick}>
      {defaultBadge && <span className="settings-option-default">{t('DEFAULT')}</span>}
      {children}
      <span className="settings-option-name">{label}</span>
      {isActive && (
        <span className="settings-option-tick" aria-hidden="true">
          <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
            <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      )}
    </button>
  );
}

function Choice({ active, onClick, title, sub }) {
  return (
    <button type="button" className="ui-choice" aria-pressed={active} onClick={onClick}>
      <span className="ui-choice-title">{title}</span>
      <span className="ui-choice-sub">{sub}</span>
    </button>
  );
}

// Card + header shared by every panel this page draws itself.
function Panel({ title, intro, children, ...rest }) {
  return (
    <section className="ui-card" {...rest}>
      <div className="ui-card-body">
        <div className="ui-card-header settings-panel-head">
          <h2 className="ui-card-title">{title}</h2>
          {intro && <p className="ui-text-small">{intro}</p>}
        </div>
        {children}
      </div>
    </section>
  );
}

// "Active theme: [swatch] Name / detail" strip under the board and piece grids.
function CurrentStrip({ label, swatch, name, detail }) {
  return (
    <div className="settings-current">
      <span className="ui-text-small">{label}</span>
      {swatch}
      <div className="settings-current-text">
        <p className="settings-current-name">{name}</p>
        <p className="ui-caption">{detail}</p>
      </div>
    </div>
  );
}

const PREVIEW_FENS = [
  '8/8/8/8/8/2N5/8/8 w - - 0 1',
  '8/8/8/3N4/8/8/8/8 w - - 0 1',
];
// The preview shows only a 4x4 window (b2–e5) of a full board, so the knight's
// c3↔d5 hop stays big enough to follow.
const PREVIEW_SQ = 50;
const PREVIEW_WINDOW = PREVIEW_SQ * 4;

function GamesPanel() {
  const t = useT();
  const { moveSpeed, autoQueen, setGamePref } = useGamePrefs();
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setI(v => (v + 1) % 2), 1400);
    return () => clearInterval(id);
  }, []);

  // Line the window up with the real b5–e2 squares (the board's frame shifts
  // them a pixel or two from the nominal 50px grid).
  const winRef = useRef(null);
  const [win, setWin] = useState({ size: PREVIEW_WINDOW, left: -PREVIEW_SQ, top: -PREVIEW_SQ * 3 });
  useLayoutEffect(() => {
    const el = winRef.current;
    const b5 = el && el.querySelector('[data-square="b5"]');
    const e2 = el && el.querySelector('[data-square="e2"]');
    if (!b5 || !e2) return;
    const w = el.getBoundingClientRect(), a = b5.getBoundingClientRect(), z = e2.getBoundingClientRect();
    setWin(prev => ({
      size: Math.round(z.right - a.left),
      left: prev.left - (a.left - w.left),
      top: prev.top - (a.top - w.top),
    }));
  }, []);

  return (
    <div className="ui-stack">
      <Panel
        title={t('🏃 Piece movement')}
        intro={t('How fast pieces glide to their square. Applies to games, puzzles and studies (races always stay fast).')}
      >
        <div className="settings-movement">
          <div className="settings-speed-grid">
            <Choice active={moveSpeed === 'slow'} onClick={() => setGamePref('moveSpeed', 'slow')} title={t('Slow')} sub={t('Easy to follow · {ms}ms', { ms: MOVE_SPEEDS.slow })} />
            <Choice active={moveSpeed === 'normal'} onClick={() => setGamePref('moveSpeed', 'normal')} title={t('Normal (default)')} sub={t('Smooth · {ms}ms', { ms: MOVE_SPEEDS.normal })} />
            <Choice active={moveSpeed === 'fast'} onClick={() => setGamePref('moveSpeed', 'fast')} title={t('Fast')} sub={t('Snappy · {ms}ms', { ms: MOVE_SPEEDS.fast })} />
          </div>
          <figure className="settings-preview">
            <div ref={winRef} className="settings-preview-window" style={{ width: win.size, height: win.size }}>
              <div className="settings-preview-board" style={{ left: win.left, top: win.top }}>
                <Chessboard
                  position={PREVIEW_FENS[i]}
                  boardWidth={PREVIEW_SQ * 8}
                  minBoardWidth={PREVIEW_SQ * 8}
                  maxBoardWidth={PREVIEW_SQ * 8}
                  draggable={false}
                  resizable={false}
                  showCoordinates={false}
                  mute
                />
              </div>
            </div>
            <figcaption className="ui-caption">{t('Preview')}</figcaption>
          </figure>
        </div>
      </Panel>

      <Panel
        title={t('♛ Pawn promotion')}
        intro={t('In games only (vs friends, vs computer, arena tournaments). Puzzles always ask, since the right piece is part of the answer.')}
      >
        <div className="ui-choice-group">
          <Choice active={!autoQueen} onClick={() => setGamePref('autoQueen', false)} title={t('Ask every time (default)')} sub={t('Pick queen, rook, bishop or knight')} />
          <Choice active={autoQueen} onClick={() => setGamePref('autoQueen', true)} title={t('Always queen')} sub={t('Promotes instantly, no popup')} />
        </div>
      </Panel>
    </div>
  );
}

// Languages people can ask for with one tap. A REQUEST, not a vote: the admin
// reads them on Admin → User Feedback, with a tally of what was asked for.
const REQUESTABLE_LANGUAGES = [
  'Hindi', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Bengali', 'Marathi',
  'Gujarati', 'Arabic', 'French', 'German', 'Portuguese', 'Russian',
];

function LanguageRequest() {
  const t = useT();
  const [other, setOther] = useState('');
  const [sent, setSent] = useState([]);     // languages requested in this visit
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function request(language) {
    const name = String(language || '').trim();
    if (!name || busy || sent.includes(name.toLowerCase())) return;
    setBusy(true);
    setError('');
    try {
      await api.post('/api/feedback/language-request', { language: name });
      setSent(list => [...list, name.toLowerCase()]);
      setOther('');
    } catch (err) {
      setError(err.response?.data?.message || t('Could not send your request. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  const done = (name) => sent.includes(name.toLowerCase());
  const canSendOther = !busy && other.trim().length >= 2;

  return (
    <div className="settings-subsection" data-testid="language-request">
      <h3 className="ui-section-title settings-subtitle">{t('Need another language?')}</h3>
      <p className="ui-text-small">
        {t('Tell us which language you would like Chess Nexus in. We read every request and use them to decide what to add next.')}
      </p>
      <div className="settings-chips">
        {REQUESTABLE_LANGUAGES.map(name => (
          <button
            key={name}
            type="button"
            className="settings-chip"
            onClick={() => request(name)}
            disabled={busy || done(name)}
            aria-pressed={done(name)}
          >
            {done(name) ? `✓ ${name}` : name}
          </button>
        ))}
      </div>
      {/* A real form, so Enter submits and the button is announced as its action. */}
      <form
        className="settings-request"
        onSubmit={(e) => { e.preventDefault(); if (canSendOther) request(other); }}
      >
        <input
          className="ui-input"
          value={other}
          maxLength={40}
          onChange={(e) => setOther(e.target.value)}
          placeholder={t('Another language…')}
          aria-label={t('Another language…')}
        />
        <button type="submit" className="ui-btn ui-btn-primary" disabled={!canSendOther}>
          {t('Request')}
        </button>
      </form>
      {sent.length > 0 && !error && (
        <p role="status" className="ui-alert ui-alert-success settings-request-msg">
          {t('Thanks! Your request has been sent to the Chess Nexus team.')}
        </p>
      )}
      {error && <p role="alert" className="ui-alert ui-alert-error settings-request-msg">{error}</p>}
    </div>
  );
}

// Settings → Language. English / Spanish; saved per account (see i18n/LanguageContext).
function LanguagePanel() {
  const t = useT();
  const { lang, setLanguage } = useLanguage();
  return (
    <Panel
      title={t('🌐 Language')}
      intro={t('Choose the language for menus, buttons and pages. Names, chat messages and text written by coaches stay as they were written.')}
      data-testid="language-panel"
    >
      <div className="ui-choice-group">
        {LANGUAGES.map(l => (
          <Choice
            key={l.code}
            active={lang === l.code}
            onClick={() => setLanguage(l.code)}
            title={l.native}
            sub={l.code === 'en' ? t('English') : t('Spanish')}
          />
        ))}
      </div>
      <LanguageRequest />
    </Panel>
  );
}

const TAB_IDS = ['app', 'board', 'pieces', 'games', 'avatar', 'profile', 'member', 'chessboard', 'language'];
const DEFAULT_TAB = 'board';

export default function SettingsPage() {
  const t = useT();
  const { theme: activeTheme, setThemeById } = useBoardTheme();
  const { pieceTheme: activePiece, setPieceThemeById } = usePieceTheme();

  // The active tab IS the ?tab= query parameter. Other pages link straight to
  // a tab (?tab=profile, ?tab=chessboard after the Lichess sign-in), and
  // deriving it from the URL means such a link works even while Settings is
  // already open, and a reload keeps the tab. Unknown values fall back.
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get('tab');
  const activeTab = TAB_IDS.includes(requested) ? requested : DEFAULT_TAB;
  const selectTab = (id) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);   // keep any other params
      next.set('tab', id);
      return next;
    }, { replace: true });
  };

  // Grouped by purpose. App theme first: it changes the whole interface, where
  // the board and piece settings each change one part of it.
  const GROUPS = [
    { id: 'look', label: t('Appearance'), tabs: [
      { id: 'app',        label: t('✨ App Theme') },
      { id: 'board',      label: t('🎨 Board Theme') },
      { id: 'pieces',     label: t('♞ Pieces') },
    ] },
    { id: 'play', label: t('Play'), tabs: [
      { id: 'games',      label: t('♟ Games') },
      { id: 'chessboard', label: t('♟ Chessboard') },
    ] },
    { id: 'account', label: t('Account'), tabs: [
      { id: 'profile',    label: t('👤 Profile') },
      { id: 'avatar',     label: t('🖼️ Avatar') },
      { id: 'member',     label: t('💬 Member') },
      { id: 'language',   label: t('🌐 Language') },
    ] },
  ];
  const activeLabel = GROUPS.flatMap(g => g.tabs).find(tab => tab.id === activeTab)?.label;

  return (
    <div className="ui-theme ui-page settings-page">
      <div className="ui-container settings-container">
        <header className="ui-page-header">
          <p className="ui-eyebrow">{t('Account')}</p>
          <h1 className="ui-page-title">{t('Settings')}</h1>
          <p className="ui-page-subtitle">
            {t('Your preferences are saved per account and apply everywhere across the app.')}
          </p>
        </header>

        {/* Desktop: a side menu, grouped. Phones and tablets: the same buttons
            as an even 3-column tile grid (group labels hidden). A <nav> of
            buttons rather than ARIA tabs, because the group labels are not
            allowed inside a tablist. */}
        <div className="settings-layout">
          <nav className="settings-nav" aria-label={t('Settings sections')}>
            {GROUPS.map(group => (
              <div key={group.id} className="settings-nav-group">
                <p className="settings-nav-label" id={`settings-group-${group.id}`}>{group.label}</p>
                <ul className="settings-nav-list" aria-labelledby={`settings-group-${group.id}`}>
                  {group.tabs.map(tab => (
                    <li key={tab.id}>
                      <button
                        type="button"
                        className="settings-nav-item"
                        aria-current={activeTab === tab.id ? 'true' : undefined}
                        onClick={() => selectTab(tab.id)}
                        data-testid={`tab-${tab.id}`}
                      >
                        {tab.label}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>

          <section className="settings-panel" aria-label={activeLabel}>
            {activeTab === 'language' && <LanguagePanel />}

            {/* ── Smart chessboard pairing (?tab=chessboard) ── */}
            {activeTab === 'chessboard' && <ChessboardDevicePanel />}

            {activeTab === 'member' && <MemberPanel />}
            {activeTab === 'avatar' && <AvatarStudio />}
            {activeTab === 'profile' && <ProfilePanel />}
            {activeTab === 'games' && <GamesPanel />}
            {activeTab === 'app' && <AppThemePanel />}

            {/* ── Board Theme Tab ── */}
            {activeTab === 'board' && (
              <Panel
                title={t('🎨 Chessboard Theme')}
                intro={t('Choose how your board looks. The theme applies to every game, puzzle, and study.')}
              >
                {/* Your own colours first. It used to sit at the very bottom, below
                    the preset grid and the live preview, so it read as a footnote and
                    was easy to miss entirely. */}
                <CustomBoardColors />

                <div className="settings-option-grid settings-option-grid-board">
                  {BOARD_THEMES.map((bt, i) => (
                    <OptionCard
                      key={bt.id}
                      isActive={bt.id === activeTheme.id}
                      onClick={() => setThemeById(bt.id)}
                      defaultBadge={i === 0}
                      label={bt.name}
                    >
                      <BoardSwatch light={bt.light} dark={bt.dark} size={56} />
                    </OptionCard>
                  ))}
                </div>

                <CurrentStrip
                  label={t('Active theme:')}
                  swatch={<BoardSwatch light={activeTheme.light} dark={activeTheme.dark} size={48} />}
                  name={activeTheme.name}
                  detail={<>{t('Light')} {activeTheme.light} · {t('Dark')} {activeTheme.dark}</>}
                />
              </Panel>
            )}

            {/* ── Pieces Tab ── */}
            {activeTab === 'pieces' && (
              <Panel
                title={t('♞ Piece Style')}
                intro={t('Choose your piece design. Applies to every board across the app — games, puzzles, and studies.')}
              >
                <div className="settings-option-grid">
                  {PIECE_THEMES.map((pt, i) => (
                    <OptionCard
                      key={pt.id}
                      isActive={pt.id === activePiece.id}
                      onClick={() => setPieceThemeById(pt.id)}
                      defaultBadge={i === 0}
                      label={pt.name}
                    >
                      <PieceSwatch pathFn={pt.pathFn} light={activeTheme.light} dark={activeTheme.dark} size={64} />
                    </OptionCard>
                  ))}
                </div>

                <CurrentStrip
                  label={t('Active pieces:')}
                  swatch={<PieceSwatch pathFn={activePiece.pathFn} light={activeTheme.light} dark={activeTheme.dark} size={52} />}
                  name={activePiece.name}
                  detail={activePiece.isDefault ? t('Default MPChess pieces') : t('Piece set: {id}', { id: activePiece.id })}
                />
              </Panel>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
