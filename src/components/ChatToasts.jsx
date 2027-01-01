// components/ChatToasts.jsx
// "Someone messaged you" notices. A badge alone is easy to miss when the user
// is deep in a puzzle or a class, so this surfaces WHO messaged and WHAT they
// said without pulling them off the page they're on.
//
//   • DESKTOP (> 1024px): stacked cards in the top-right, the WhatsApp-desktop
//     pattern. Auto-dismiss after 20s, and an × to dismiss by hand.
//   • PHONE / TABLET (≤ 1024px): ONE slim line with small text, newest only,
//     gone after 6s. It must never cover the chess board, so at fire time it
//     measures the board on screen (every square of components/Chessboard
//     carries data-square) and sits in the free gap ABOVE it — or BELOW it if
//     the top has no room. If the board fills the screen there is no safe
//     place, so no banner: the sound and the red dot on ☰ still tell them.
//   • Both: suppressed on the chat page (they can see it arrive) and in live
//     class / arena, where a card mid-lesson is a distraction, not a help.
//   • `onNewMessage` lets the layout light the red dot on the mobile ☰.
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import socket from '../socket';
import { useAuth } from '../contexts/AuthContext';
import soundManager from '../utils/soundManager';
import './ChatToasts.css';
import { t as tr } from '../i18n/LanguageContext';

const AUTO_DISMISS_MS = 20000; // 20s, per spec
const MAX_VISIBLE = 3;         // beyond this the corner becomes a wall of cards
const DESKTOP_MIN_WIDTH = 1025; // > 1024 — mirrors Sidebar/UserLayout's breakpoint

// Routes where a floating card would land on top of something the user must not
// lose sight of (their own board, the class stage). Sound still plays.
const SUPPRESSED_PREFIXES = ['/live-class', '/classroom', '/arena/', '/coach/arena'];

const MOBILE_DISMISS_MS = 6000;
// Room the slim banner needs in a gap: its own ~34px height plus breathing
// space and the phone's status-bar inset. A smaller gap means "no safe place".
const MOBILE_NEEDS_PX = 56;

// Which screen edge can hold the mobile banner without covering a board:
// 'top', 'bottom', or null (board fills the screen — don't show it).
function mobilePlacement() {
  const vh = window.innerHeight;
  let top = Infinity, bottom = -Infinity;
  document.querySelectorAll('[data-square]').forEach(el => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;            // hidden board
    if (r.bottom <= 0 || r.top >= vh) return;     // scrolled off screen
    if (r.top < top) top = r.top;
    if (r.bottom > bottom) bottom = r.bottom;
  });
  if (top === Infinity) return 'top';             // no board on screen
  if (top >= MOBILE_NEEDS_PX) return 'top';
  if (vh - bottom >= MOBILE_NEEDS_PX) return 'bottom';
  return null;
}

export default function ChatToasts({ onNewMessage }) {
  const { user, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());
  const [mobileToast, setMobileToast] = useState(null);
  const [mobileEdge, setMobileEdge] = useState(null);
  const mobileTimerRef = useRef(null);
  const onNewMessageRef = useRef(onNewMessage);
  useEffect(() => { onNewMessageRef.current = onNewMessage; }, [onNewMessage]);

  // Read live values inside the socket handler without re-subscribing on every
  // navigation — a re-subscribe mid-flight can drop an in-transit message.
  const locationRef = useRef(location.pathname);
  useEffect(() => { locationRef.current = location.pathname; }, [location.pathname]);

  const dismiss = useCallback((id) => {
    setToasts(prev => prev.filter(t => t.id !== id));
    const timer = timersRef.current.get(id);
    if (timer) { clearTimeout(timer); timersRef.current.delete(id); }
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !user) return;

    const onUnread = (payload = {}) => {
      const path = locationRef.current || '';

      // Never toast a message the user is already looking at: if the Chat page
      // is open they can see it arrive, and a card would just cover it. The
      // chat lives at /social/chat (/chat only redirects there).
      if (path.startsWith('/chat') || path.startsWith('/social/chat')) return;
      // Sound is allowed everywhere, but the card is not — see SUPPRESSED_PREFIXES.
      const suppressed = SUPPRESSED_PREFIXES.some(p => path.startsWith(p));

      // Sound first: it reaches every device, even when no card can be shown.
      // Audio must never take down the notification path.
      try { soundManager.play('notification'); } catch { /* ignore */ }
      // Red dot on the mobile ☰ — lit even where the banner is suppressed.
      try { onNewMessageRef.current?.(); } catch { /* ignore */ }

      if (suppressed) return;

      const id = payload.messageId || `${payload.chatId}-${Date.now()}`;

      // Phone / tablet: one slim banner, newest only. Width is checked at fire
      // time so a rotated or resized window is judged by its CURRENT width.
      if (window.innerWidth < DESKTOP_MIN_WIDTH) {
        setMobileToast({
          id,
          title: payload.isGroup && payload.chatName
            ? `${payload.senderName || tr('New message')} · ${payload.chatName}`
            : (payload.senderName || tr('New message')),
          preview: payload.preview || '',
          photo: payload.senderPhotoUrl || null,
          senderId: payload.senderId || null,
        });
        setMobileEdge(mobilePlacement());
        if (mobileTimerRef.current) clearTimeout(mobileTimerRef.current);
        mobileTimerRef.current = setTimeout(() => setMobileToast(null), MOBILE_DISMISS_MS);
        return;
      }

      const toast = {
        id,
        chatId: payload.chatId,
        title: payload.isGroup && payload.chatName
          ? `${payload.senderName || tr('New message')} · ${payload.chatName}`
          : (payload.senderName || 'New message'),
        preview: payload.preview || '',
        photo: payload.senderPhotoUrl || null,
        senderId: payload.senderId || null,
      };

      setToasts(prev => {
        if (prev.some(t => t.id === id)) return prev; // de-dupe re-emits
        return [...prev, toast].slice(-MAX_VISIBLE);  // keep the newest few
      });

      const timer = setTimeout(() => dismiss(id), AUTO_DISMISS_MS);
      timersRef.current.set(id, timer);
    };

    socket.on('chat:unread', onUnread);
    return () => socket.off('chat:unread', onUnread);
  }, [isAuthenticated, user, dismiss]);

  // Clear every pending timer on unmount so a dismissed-by-navigation toast
  // can't fire setState after this component is gone.
  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach(t => clearTimeout(t)); timers.clear();
      if (mobileTimerRef.current) clearTimeout(mobileTimerRef.current);
    };
  }, []);

  // While the mobile banner is up, re-check its spot when the page scrolls or
  // resizes: a board scrolled into the banner's edge must push it to the other
  // edge (or hide it), never sit under it. Capture phase catches scrolling
  // inside inner containers too; one check per frame.
  useEffect(() => {
    if (!mobileToast) return;
    let frame = 0;
    const recheck = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; setMobileEdge(mobilePlacement()); });
    };
    window.addEventListener('scroll', recheck, { capture: true, passive: true });
    window.addEventListener('resize', recheck);
    // A scroll in the instant between the message arriving and this listener
    // attaching would otherwise be missed (seen in testing) — measure once now.
    recheck();
    return () => {
      window.removeEventListener('scroll', recheck, { capture: true });
      window.removeEventListener('resize', recheck);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [mobileToast]);

  // Leaving the page (e.g. into the chat) drops the mobile banner.
  useEffect(() => { setMobileToast(null); }, [location.pathname]);

  const open = (toast) => {
    dismiss(toast.id);
    // Chat.jsx opens a thread from ?userId= (it resolves/creates the direct
    // chat); it has no ?chat= handler, so route through the sender.
    navigate(toast.senderId ? `/chat?userId=${toast.senderId}` : '/chat');
  };

  if (mobileToast && mobileEdge && window.innerWidth < DESKTOP_MIN_WIDTH) {
    const t = mobileToast;
    return (
      <div className={`chat-toast-mobile at-${mobileEdge}`} role="status" aria-label={tr("New message notifications")}>
        <div
          className="chat-toast-mobile-body"
          onClick={() => { setMobileToast(null); open(t); }}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setMobileToast(null); open(t); } }}
        >
          <span className="chat-toast-mobile-avatar" aria-hidden="true">
            {t.photo ? <img src={t.photo} alt="" /> : (t.title || '?').charAt(0).toUpperCase()}
          </span>
          <span className="chat-toast-mobile-text">
            <b>{t.title}</b>{t.preview ? `: ${t.preview}` : ''}
          </span>
        </div>
        <button
          className="chat-toast-mobile-close"
          onClick={(e) => { e.stopPropagation(); setMobileToast(null); }}
          aria-label={tr("Dismiss notification")}
          title={tr("Dismiss")}
        >
          ×
        </button>
      </div>
    );
  }

  if (toasts.length === 0) return null;

  return (
    <div className="chat-toasts" role="region" aria-label={tr("New message notifications")}>
      {toasts.map(t => (
        <div key={t.id} className="chat-toast" role="status">
          <button
            className="chat-toast-close"
            onClick={(e) => { e.stopPropagation(); dismiss(t.id); }}
            aria-label={tr("Dismiss notification")}
            title={tr("Dismiss")}
          >
            ×
          </button>
          {/* The body is the click target, so the × above never opens the chat. */}
          <div
            className="chat-toast-body"
            onClick={() => open(t)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(t); } }}
          >
            <div className="chat-toast-avatar" aria-hidden="true">
              {t.photo
                ? <img src={t.photo} alt="" />
                : <span>{(t.title || '?').charAt(0).toUpperCase()}</span>}
            </div>
            <div className="chat-toast-text">
              <div className="chat-toast-title">{t.title}</div>
              {t.preview && <div className="chat-toast-preview">{t.preview}</div>}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
