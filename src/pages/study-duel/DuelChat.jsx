// pages/study-duel/DuelChat.jsx
// Study Duel room chat: a floating button (bottom-right) that opens a small
// chat panel. Messages are not saved — the server keeps the last 100 only while
// the room is open (late joiners see those). Styles: css/study-duel.css.

import React, { useEffect, useRef, useState } from 'react';
import { t as tr } from '../../i18n/LanguageContext';

export default function DuelChat({ messages, myId, onSend }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [seen, setSeen] = useState(messages.length);
  const listRef = useRef(null);
  const inputRef = useRef(null);

  const unread = open ? 0 : Math.max(0, messages.length - seen);

  useEffect(() => {
    if (open) {
      setSeen(messages.length);
      const el = listRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    }
  }, [open, messages.length]);
  useEffect(() => { if (open) inputRef.current?.focus(); }, [open]);

  const send = async (e) => {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    const res = await onSend(body);
    if (res?.ok) { setText(''); setErr(''); }
    else setErr(res?.error || tr('Message not sent.'));
  };

  const time = (at) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="sdl-chat">
      {open && (
        <section className="sdl-chat-panel" aria-label={tr("Room chat")}>
          <header className="sdl-chat-head">
            <span className="sdl-chat-title">💬 {tr("Room chat")}</span>
            <button type="button" className="sdl-chat-x" onClick={() => setOpen(false)} aria-label={tr("Close")}>×</button>
          </header>
          <div className="sdl-chat-list" ref={listRef} aria-live="polite">
            {messages.length === 0 && <div className="sdl-chat-empty">{tr("No messages yet. Say hi!")}</div>}
            {messages.map(m => (
              <div key={m.id} className={`sdl-msg${m.userId === myId ? ' is-me' : ''}`}>
                {m.userId !== myId && <div className="sdl-msg-who">{m.username}</div>}
                <div className="sdl-msg-text">{m.text}</div>
                <div className="sdl-msg-at">{time(m.at)}</div>
              </div>
            ))}
          </div>
          <form className="sdl-chat-form" onSubmit={send}>
            <input ref={inputRef} className="ui-input sdl-chat-in" value={text} maxLength={500}
              onChange={(e) => { setText(e.target.value); setErr(''); }}
              placeholder={tr("Message the room…")} aria-label={tr("Message the room…")} />
            <button type="submit" className="ui-btn ui-btn-primary ui-btn-sm sdl-chat-send" disabled={!text.trim()} aria-label={tr("Send")}>➤</button>
          </form>
          {err && <div className="sdl-chat-err" role="alert">{err}</div>}
          <div className="sdl-chat-note">{tr("Chat isn't saved — it's gone when the room closes.")}</div>
        </section>
      )}
      <button type="button" className="sdl-chat-fab" onClick={() => setOpen(o => !o)}
        aria-label={open ? tr("Close chat") : tr("Open chat")} aria-expanded={open}>
        <svg className="sdl-chat-ico" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.2 3.6c-.5.4-1.3.1-1.3-.6V16A2.5 2.5 0 0 1 4 13.5z" />
        </svg>
        {unread > 0 && <span className="sdl-chat-badge">{unread > 9 ? '9+' : unread}</span>}
      </button>
    </div>
  );
}
