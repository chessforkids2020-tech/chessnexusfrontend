// src/components/FenCopyBar.jsx
// Read-only FEN strip shown under a study chessboard, so a user can grab the
// current position and paste it into an engine/analysis board.
//
// Distinct from PositionEditor/FenBar, which is an *editable* input requiring an
// onFenChange handler — study views are driven by the move tree, so the FEN here
// is display-only.
import React, { useState, useRef, useEffect } from 'react';
import { copyText } from '../utils/clipboard';
import { t as tr } from '../i18n/LanguageContext';
import '../css/fen-copy-bar.css';

// asButton: just a "📋 Copy FEN" button (no FEN strip), styled by buttonStyle —
// for a compact control row under the board.
// themed: styled by css/fen-copy-bar.css (with asButton: a themed button only) on the shared theme components
// (.ui-input, .ui-btn) instead of inline styles — follows every theme and
// skin. `className` is added to its wrapper.

export default function FenCopyBar({ fen, style, asButton = false, buttonStyle, themed = false, className = '' }) {
  const [state, setState] = useState('idle'); // 'idle' | 'copied' | 'failed'
  const timer = useRef(null);

  // Don't setState after unmount, and reset the label if the position changes.
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => { setState('idle'); }, [fen]);

  if (!fen) return null;

  const onCopy = async () => {
    const ok = await copyText(fen);
    setState(ok ? 'copied' : 'failed');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), 1600);
  };

  const label = state === 'copied' ? '✓ Copied' : state === 'failed' ? 'Press Ctrl+C' : '📋 Copy';

  // themed + asButton: just a themed "📋 Copy FEN" button (.ui-btn).
  if (themed && asButton) {
    return (
      <button type="button" onClick={onCopy} title={tr("Copy FEN to clipboard")}
              className={`ui-btn ui-btn-ghost ui-btn-sm fcb-only${state === 'copied' ? ' is-copied' : ''} ${className}`.trim()}>
        {state === 'idle' ? tr("📋 Copy FEN") : label}
      </button>
    );
  }

  if (themed) {
    return (
      <div className={`fcb ${className}`.trim()}>
        <input
          value={fen}
          readOnly
          spellCheck={false}
          className="ui-input fcb-input"
          aria-label={tr("FEN of the current position")}
          onFocus={(e) => e.target.select()}
        />
        <button type="button" onClick={onCopy} title={tr("Copy FEN to clipboard")}
                className={`ui-btn ui-btn-secondary ui-btn-sm fcb-btn${state === 'copied' ? ' is-copied' : ''}`}>
          {label}
        </button>
      </div>
    );
  }

  if (asButton) {
    return (
      <button
        onClick={onCopy}
        title={tr("Copy FEN to clipboard")}
        style={{
          ...buttonStyle,
          ...(state === 'copied' ? { background: 'var(--color-success-a20)', borderColor: 'var(--color-success-a30)', color: 'var(--color-success)' } : {}),
        }}
      >
        {state === 'idle' ? tr("📋 Copy FEN") : label}
      </button>
    );
  }

  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', width: '100%',
                  maxWidth: '100%', marginTop: 10, ...style }}>
      <input
        value={fen}
        readOnly
        spellCheck={false}
        aria-label={tr("FEN of the current position")}
        onFocus={(e) => e.target.select()}
        style={{
          flex: 1, minWidth: 0,
          background: 'var(--color-black-a35)',
          border: '1px solid var(--color-white-a13)',
          borderRadius: 'var(--radius-md)', color: 'var(--color-text)',
          padding: '8px 12px', fontSize: 12, fontFamily: 'monospace',
          outline: 'none', textOverflow: 'ellipsis',
        }}
      />
      <button
        onClick={onCopy}
        title={tr("Copy FEN to clipboard")}
        style={{
          padding: '8px 14px',
          background: state === 'copied' ? 'var(--color-success-a20)' : 'rgba(99,102,241,0.15)',
          border: `1px solid ${state === 'copied' ? 'var(--color-success-a30)' : 'rgba(99,102,241,0.4)'}`,
          borderRadius: 'var(--radius-md)',
          color: state === 'copied' ? 'var(--color-success)' : 'var(--color-accent-2)',
          cursor: 'pointer', fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap',
        }}
      >
        {label}
      </button>
    </div>
  );
}
