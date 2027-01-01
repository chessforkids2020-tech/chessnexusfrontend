// src/pages/ClubDetailPage.jsx
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import socket from '../socket-jwt';
import api, { resolveApiAssetUrl } from '../api';
// Club pictures are stored as a RELATIVE path by the upload route, which only
// resolves when the app and API share an origin (localhost). In production they
// are different hosts, so these must be resolved against the API base.
import UserAvatar from '../components/UserAvatar';
import PlayerName from '../components/PlayerName';
// Same rich-text pair the coach profile uses: CoachRichText to author, CoachProse
// to render. Reused rather than duplicated so the club "about" gets the identical
// link-stripping treatment (see backend/helpers/coachRichText.js).
import CoachRichText from '../components/CoachRichText';
import CoachProse from '../components/CoachProse';
import { linkify } from '../utils/linkify';
import '../css/club-detail.css';
import { t as tr } from '../i18n/LanguageContext';

// ─── helpers ─────────────────────────────────────────────────────────────────
// Club chats allow ONLY chessnexus.in / 3darena.chessnexus.in links. This mirrors
// the server rule (utils/chatModeration.js) so the user gets instant feedback.
const CLUB_ALLOWED_HOSTS = ['chessnexus.in', '3darena.chessnexus.in'];
const LINK_RE = /(?:https?:\/\/|www\.|\b[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z]{2,})+(?:\/\S*)?)/gi;
function containsDisallowedClubLink(text) {
  if (!text) return false;
  const matches = text.match(LINK_RE);
  if (!matches) return false;
  return matches.some((tok) => {
    const host = tok.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').split(/[/?#]/)[0].toLowerCase();
    if (!host) return false; // scheme-only fragment (e.g. "https://") — ignore
    return !CLUB_ALLOWED_HOSTS.some((a) => host === a || host.endsWith('.' + a));
  });
}

function fmtTime(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' +
         d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatCountdown(target, nowMs) {
  if (!target) return '';
  const targetMs = new Date(target).getTime();
  const diff = targetMs - nowMs;
  if (diff <= 0) return '00:00:00';

  const totalSec = Math.floor(diff / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ─── ClubChat ────────────────────────────────────────────────────────────────
function ClubChat({ chatId, currentUser }) {
  const [messages, setMessages]   = useState([]);
  const [input, setInput]         = useState('');
  const [sending, setSending]     = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const bottomRef                 = useRef(null);
  const inputRef                  = useRef(null);
  const didInitialScroll          = useRef(false);

  const myId = currentUser?._id?.toString() || currentUser?.id?.toString();

  // ── Load history ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!chatId) return;
    didInitialScroll.current = false;
    setLoadingHistory(true);
    api.get(`/api/chat/${chatId}/messages?limit=60`)
      .then(r => setMessages(r.data))
      .catch(err => console.error('Club chat load error:', err))
      .finally(() => setLoadingHistory(false));
    api.put(`/api/chat/${chatId}/read`).catch(() => {});
  }, [chatId]);

  // ── Socket ────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!chatId) return;
    if (!socket.connected) {
      socket.auth = { token: localStorage.getItem('authToken') };
      socket.connect();
    }
    socket.emit('join_chat', chatId);

    const handleMessage = (msg) => {
      if (msg.chatId?.toString() !== chatId.toString()) return;
      setMessages(prev => {
        if (prev.some(m => m._id?.toString() === msg._id?.toString())) return prev;
        return [...prev, msg];
      });
      api.put(`/api/chat/${chatId}/read`).catch(() => {});
    };

    socket.on('receive_message', handleMessage);
    return () => {
      socket.off('receive_message', handleMessage);
      socket.emit('leave_chat', chatId);
    };
  }, [chatId]);

  // ── Auto-scroll ───────────────────────────────────────────────────────────
  // First load (history): jump straight to the newest message — no visible
  // top-to-bottom scroll through the whole backlog. New incoming messages
  // animate smoothly.
  useEffect(() => {
    if (messages.length === 0) return;
    if (!didInitialScroll.current) {
      bottomRef.current?.scrollIntoView({ behavior: 'auto' });
      didInitialScroll.current = true;
    } else {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages]);

  const sendMessage = async (e) => {
    e?.preventDefault();
    const text = input.trim();
    if (!text || sending || containsDisallowedClubLink(text)) return;
    setSending(true);
    setInput('');
    try {
      await api.post(`/api/chat/${chatId}/messages`, { content: text });
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to send');
      setInput(text);
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  const handleKey = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  };

  const hasDisallowedLink = containsDisallowedClubLink(input);

  return (
    <section className="ui-card cdp-chat" aria-label={tr("💬 Club Chat")}>
      <div className="cdp-chat-head">
        <h2 className="cdp-card-title">{tr("💬 Club Chat")}</h2>
        <span className="cdp-chat-hint">{tr("members only · Enter to send")}</span>
      </div>

      <div className="cdp-chat-body" aria-live="polite">
        {loadingHistory ? (
          <div className="cdp-chat-state" role="status"><span className="ui-spinner" /></div>
        ) : messages.length === 0 ? (
          <div className="cdp-chat-state">
            <span className="cdp-chat-state-icon" aria-hidden>👋</span>
            {tr("No messages yet. Say hello!")}
          </div>
        ) : (
          messages.map((msg, i) => {
            const senderId = msg.sender?._id?.toString() || msg.sender?.toString();
            const isMe = senderId === myId;
            const senderName = msg.sender?.displayName || msg.sender?.username || tr('Unknown');
            const prevSenderId = i > 0 ? (messages[i-1]?.sender?._id?.toString() || messages[i-1]?.sender?.toString()) : null;
            const showName = !isMe && senderId !== prevSenderId;
            return (
              <div key={msg._id || i} className={`cdp-msg${isMe ? ' is-mine' : ''}`}>
                {!isMe && (
                  <span className="cdp-msg-ava"><UserAvatar user={msg.sender} size={28} /></span>
                )}
                <div className="cdp-msg-wrap">
                  {showName && <span className="cdp-msg-name">{senderName}</span>}
                  <div className="cdp-bubble">{linkify(msg.content)}</div>
                  <span className="cdp-msg-time">{fmtTime(msg.createdAt)}</span>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      <form className="cdp-chat-form" onSubmit={sendMessage}>
        <input
          ref={inputRef}
          type="text"
          className="ui-input"
          placeholder={tr("Type a message…")}
          aria-label={tr("Message")}
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={handleKey}
          maxLength={1000}
          autoComplete="off"
        />
        <button
          type="submit"
          className="ui-btn ui-btn-primary ui-btn-icon"
          aria-label={tr("Send")}
          disabled={!input.trim() || sending || hasDisallowedLink}
        >
          {sending ? '…' : '➤'}
        </button>
      </form>
      {hasDisallowedLink && (
        <p className="cdp-chat-error" role="alert">{tr("Only chessnexus.in links are allowed in club chats.")}</p>
      )}
    </section>
  );
}

// ─── ClubDetailPage ───────────────────────────────────────────────────────────
export default function ClubDetailPage() {
  const { clubId }   = useParams();
  const navigate     = useNavigate();
  const { user }     = useAuth();
  const [club, setClub]         = useState(null);
  const [loading, setLoading]   = useState(true);
  const [joining, setJoining]   = useState(false);
  const [leaving, setLeaving]   = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied]     = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [activities, setActivities] = useState([]);
  const [activitiesLoading, setActivitiesLoading] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const featuredTrackRef = useRef(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [memberPage, setMemberPage] = useState(1);
  // Members moved out of the left column into a strip above Featured Events,
  // with the full list behind a searchable modal (Facebook-group style).
  const [showMembers, setShowMembers] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');
  // Owner's club-page editor.
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');
  // Club picture upload. Separate from the edit form's save button: the picture
  // is a file on the server and takes effect the moment it is chosen.
  const [picBusy, setPicBusy] = useState(false);
  const [picError, setPicError] = useState('');

  const fetchClub = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`/api/clubs/${clubId}`);
      setClub(res.data);
    } catch (err) {
      if (err.response?.status === 404) navigate('/clubs');
    } finally { setLoading(false); }
  }, [clubId, navigate]);

  useEffect(() => { fetchClub(); }, [fetchClub]);

  const fetchActivities = useCallback(async () => {
    if (!clubId) return;
    setActivitiesLoading(true);
    try {
      const res = await api.get(`/api/clubs/${clubId}/activities`);
      setActivities(Array.isArray(res.data?.activities) ? res.data.activities : []);
    } catch (err) {
      if (err.response?.status !== 403 && err.response?.status !== 404) {
        console.error('Load club activities error:', err);
      }
      setActivities([]);
    } finally {
      setActivitiesLoading(false);
    }
  }, [clubId]);

  useEffect(() => {
    if (!club?.isMember) {
      setActivities([]);
      return;
    }

    fetchActivities();
    const poll = setInterval(fetchActivities, 30000);
    return () => clearInterval(poll);
  }, [club?.isMember, fetchActivities]);

  useEffect(() => {
    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    setMemberPage(1);
  }, [club?.members?.length]);

  const updateFeaturedScrollState = useCallback(() => {
    const el = featuredTrackRef.current;
    if (!el) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }
    const maxScrollLeft = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(maxScrollLeft - el.scrollLeft > 4);
  }, []);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(updateFeaturedScrollState);
    const handleResize = () => updateFeaturedScrollState();
    window.addEventListener('resize', handleResize);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
    };
  }, [activities, activitiesLoading, updateFeaturedScrollState]);

  const scrollFeatured = (direction) => {
    const el = featuredTrackRef.current;
    if (!el) return;
    const step = Math.max(260, Math.floor(el.clientWidth * 0.7));
    const left = direction === 'left' ? el.scrollLeft - step : el.scrollLeft + step;
    el.scrollTo({ left, behavior: 'smooth' });
    window.setTimeout(updateFeaturedScrollState, 260);
  };

  const myId    = user?._id?.toString() || user?.id?.toString();
  const isMember = club?.isMember;
  const isOwner  = club?.members?.some(m => m.userId?.toString() === myId && m.role === 'owner');
  const members = Array.isArray(club?.members) ? club.members : [];
  const membersPerPage = 10;

  // The strip shows a row of faces; the rest live behind "Show all".
  const STRIP_LIMIT = 18;
  const stripMembers = members.slice(0, STRIP_LIMIT);

  // Search inside the modal — matches display name OR username, so a member is
  // findable by whichever one the viewer knows them by.
  const filteredMembers = (() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return members;
    return members.filter((m) =>
      (m.displayName || '').toLowerCase().includes(q) ||
      (m.username || '').toLowerCase().includes(q));
  })();
  const totalMemberPages = Math.max(1, Math.ceil(filteredMembers.length / membersPerPage));
  const currentMemberPage = Math.min(memberPage, totalMemberPages);
  const pagedMembers = filteredMembers.slice(
    (currentMemberPage - 1) * membersPerPage, currentMemberPage * membersPerPage);

  const openEdit = () => {
    setEditForm({
      name: club?.name || '',
      description: club?.description || '',
      about: club?.about || '',
      imageUrl: club?.imageUrl || '',
      isPrivate: !!club?.isPrivate,
    });
    setEditError('');
    setEditing(true);
  };

  const CLUB_PIC_MAX_BYTES = 2 * 1024 * 1024;   // mirrors the server's limit

  const onPictureFile = async (e) => {
    const file = e.target.files?.[0];
    // Reset immediately so picking the SAME file twice still fires onChange.
    e.target.value = '';
    if (!file) return;

    setPicError('');
    // Checked here too, so an owner on a slow connection is told straight away
    // rather than after uploading a file the server will reject.
    if (file.size > CLUB_PIC_MAX_BYTES) {
      setPicError(tr('That picture is over 2 MB. Please choose a smaller one.'));
      return;
    }

    setPicBusy(true);
    try {
      const fd = new FormData();
      fd.append('picture', file);
      const res = await api.post(`/api/clubs/${clubId}/picture`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const url = res.data?.imageUrl || '';
      setEditForm((f) => ({ ...f, imageUrl: url }));
      // Update the club too, so the page behind the modal shows it at once.
      setClub((prev) => ({ ...prev, imageUrl: url }));
    } catch (err) {
      setPicError(err.response?.data?.message || 'Could not upload that picture.');
    } finally {
      setPicBusy(false);
    }
  };

  const removePicture = async () => {
    setPicError('');
    setPicBusy(true);
    try {
      await api.delete(`/api/clubs/${clubId}/picture`);
      setEditForm((f) => ({ ...f, imageUrl: '' }));
      setClub((prev) => ({ ...prev, imageUrl: '' }));
    } catch (err) {
      setPicError(err.response?.data?.message || 'Could not remove the picture.');
    } finally {
      setPicBusy(false);
    }
  };

  const saveEdit = async () => {
    if (!editForm) return;
    setSavingEdit(true);
    setEditError('');
    try {
      // imageUrl is deliberately NOT sent: the picture is uploaded separately
      // and the server ignores it here. Sending it anyway would imply this save
      // controls the picture, which it does not.
      const { imageUrl: _ignored, ...payload } = editForm;
      const res = await api.patch(`/api/clubs/${clubId}`, payload);
      // Merge rather than replace: the PATCH response deliberately returns only
      // the club's own fields, not the enriched member list this page renders.
      setClub((prev) => ({ ...prev, ...(res.data?.club || {}) }));
      setEditing(false);
    } catch (err) {
      setEditError(err.response?.data?.message || 'Could not save. Please try again.');
    } finally {
      setSavingEdit(false);
    }
  };

  const joinByCode = async (overrideCode) => {
    const code = overrideCode || club?.joinCode;
    if (!code) return;
    setJoining(true);
    try { await api.post('/api/clubs/join', { joinCode: code }); await fetchClub(); }
    catch (err) { alert(err.response?.data?.message || tr('Failed to join')); }
    finally { setJoining(false); }
  };

  const leaveClub = async () => {
    if (!window.confirm(tr('Leave this club?'))) return;
    setLeaving(true);
    try { await api.post(`/api/clubs/${clubId}/leave`); navigate('/clubs'); }
    catch (err) { alert(err.response?.data?.message || tr('Failed to leave')); }
    finally { setLeaving(false); }
  };

  const deleteClub = async () => {
    if (!window.confirm(tr('Permanently delete this club? This cannot be undone.'))) return;
    try { await api.delete(`/api/clubs/${clubId}`); navigate('/clubs'); }
    catch (err) { alert(err.response?.data?.message || tr('Failed to delete')); }
  };

  const copyCode = async () => {
    if (!club?.joinCode) return;
    await navigator.clipboard.writeText(club.joinCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const copyInviteLink = async () => {
    const link = `${window.location.origin}/clubs?code=${club.joinCode}`;
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const openMembers = () => { setMemberSearch(''); setMemberPage(1); setShowMembers(true); };

  // Event status → label + tone (LIVE pulses).
  const STATUS = {
    active:    { label: 'LIVE',      tone: 'danger' },
    lobby:     { label: 'OPEN',      tone: 'success' },
    scheduled: { label: 'SCHEDULED', tone: 'accent' },
  };

  if (loading) return (
    <div className="ui-theme ui-page cdp">
      <div className="cdp-loading" role="status" aria-label={tr("Loading…")}><span className="ui-spinner" /></div>
    </div>
  );
  if (!club) return null;

  return (
    <div className="ui-theme ui-page cdp">
      <div className="ui-container">

        <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm cdp-back" onClick={() => navigate('/clubs')}>
          {tr("← Back to Clubs")}
        </button>

        {/* Header */}
        <div className="cdp-head">
          <header className="ui-page-header">
            <p className="ui-eyebrow">{tr("Club")}</p>
            <div className="cdp-title-row">
              <h1 className="ui-page-title">{club.name}</h1>
              {club.isPrivate
                ? <span className="ui-badge ui-badge-danger">{tr("🔒 Private")}</span>
                : <span className="ui-badge ui-badge-success">{tr("🌍 Public")}</span>}
            </div>
            {club.description && <p className="ui-page-subtitle">{club.description}</p>}
          </header>
          <div className="cdp-head-actions">
            {!isMember && !club.isPrivate && (
              <button type="button" className="ui-btn ui-btn-primary" onClick={() => joinByCode()} disabled={joining}>
                {joining ? tr('Joining…') : tr('+ Join Club')}
              </button>
            )}
            {isMember && !isOwner && (
              <button type="button" className="ui-btn ui-btn-secondary" onClick={leaveClub} disabled={leaving}>
                {leaving ? tr('Leaving…') : tr('Leave Club')}
              </button>
            )}
            {isOwner && (
              <button type="button" className="ui-btn ui-btn-danger" onClick={deleteClub}>{tr("🗑 Delete Club")}</button>
            )}
          </div>
        </div>

        <div className="cdp-stack">
          {/* Members strip — a row of faces; the full, searchable list is behind
              "Show all" so a large club does not push its content off screen. */}
          {members.length > 0 && (
            <section className="ui-card cdp-card">
              <div className="cdp-card-head">
                <h2 className="cdp-card-title">{tr("Members (")}{club.memberCount})</h2>
                <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={openMembers}>
                  {tr("Show all")}
                </button>
              </div>
              <div className="cdp-faces">
                {stripMembers.map((m) => (
                  <button
                    key={m.userId}
                    type="button"
                    className="cdp-face"
                    title={m.displayName || m.username}
                    aria-label={m.displayName || m.username}
                    onClick={openMembers}
                  >
                    <UserAvatar user={m} size={36} />
                  </button>
                ))}
                {members.length > STRIP_LIMIT && (
                  <button type="button" className="cdp-face" onClick={openMembers} title={tr("Show all members")}>
                    +{members.length - STRIP_LIMIT}
                  </button>
                )}
              </div>
            </section>
          )}

          {isMember && (
            <section className="ui-card cdp-card">
              <div className="cdp-card-head">
                <h2 className="cdp-card-title">{tr("Featured Club Events")}</h2>
              </div>

              {activitiesLoading ? (
                <div className="cdp-loading"><span className="ui-spinner" /></div>
              ) : activities.length === 0 ? (
                <p className="cdp-muted">{tr("No featured events yet.")}</p>
              ) : (
                <div className="cdp-rail">
                  <button
                    type="button"
                    className="ui-btn ui-btn-secondary ui-btn-sm ui-btn-icon"
                    onClick={() => scrollFeatured('left')}
                    disabled={!canScrollLeft}
                    aria-label={tr("Scroll featured events left")}
                  >
                    ←
                  </button>

                  <div className="cdp-track" ref={featuredTrackRef} onScroll={updateFeaturedScrollState}>
                    {activities.map((activity) => {
                      const st = STATUS[activity.status] || { label: 'WAITING', tone: 'muted' };
                      const countdown = activity.countdownTarget
                        ? formatCountdown(activity.countdownTarget, nowMs)
                        : null;
                      const isTournament = activity.kind === 'arena_tournament';
                      return (
                        <button
                          key={`featured-${activity.id}`}
                          type="button"
                          className="cdp-event"
                          data-tone={isTournament ? 'warning' : 'accent'}
                          onClick={() => navigate(activity.deepLink)}
                        >
                          <span className="cdp-event-head">
                            <span className="cdp-event-icon" aria-hidden>{isTournament ? '🏆' : '⚡'}</span>
                            <span className="cdp-status" data-tone={st.tone}>{st.label}</span>
                          </span>
                          <span className="cdp-event-title">{activity.title}</span>
                          <span className="cdp-event-sub">{activity.subtitle}</span>
                          {countdown ? (
                            <span className="cdp-event-when">
                              {activity.countdownType === 'starts_in' ? tr("Starts in {countdown}", { countdown: countdown }) : tr("Ends in {countdown}", { countdown: countdown })}
                            </span>
                          ) : (
                            <span className="cdp-event-when is-plain">{fmtTime(activity.createdAt)}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    className="ui-btn ui-btn-secondary ui-btn-sm ui-btn-icon"
                    onClick={() => scrollFeatured('right')}
                    disabled={!canScrollRight}
                    aria-label={tr("Scroll featured events right")}
                  >
                    →
                  </button>
                </div>
              )}
            </section>
          )}
        </div>

        {/* Two columns: club info | chat */}
        <div className="cdp-cols">

          <div className="cdp-stack">
            {isMember && (
              <section className="ui-card cdp-card">
                <div className="cdp-card-head">
                  <h2 className="cdp-card-title">{tr("Invite Others")}</h2>
                </div>
                {club.isPrivate ? (
                  // Private club: share invite link
                  <>
                    <p className="cdp-text">
                      {tr("This is a")} <strong>{tr("private club")}</strong>{tr(". Share the invite link — only people with it can find and join.")}
                    </p>
                    <div className="cdp-row">
                      {showCode ? (
                        <>
                          <span className="cdp-code is-link">{`${window.location.origin}/clubs?code=${club.joinCode}`}</span>
                          <button type="button" className="ui-btn ui-btn-primary" onClick={copyInviteLink}>
                            {copied ? tr('✓ Copied!') : tr('🔗 Copy Link')}
                          </button>
                        </>
                      ) : (
                        <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setShowCode(true)}>
                          {tr("🔗 Get Invite Link")}
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  // Public club: share join code
                  <>
                    <p className="cdp-text">{tr("Share this code — anyone with it can join.")}</p>
                    <div className="cdp-row">
                      {showCode ? (
                        <>
                          <span className="cdp-code">{club.joinCode}</span>
                          <button type="button" className="ui-btn ui-btn-primary" onClick={copyCode}>
                            {copied ? tr('✓ Copied!') : tr('📋 Copy')}
                          </button>
                        </>
                      ) : (
                        <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setShowCode(true)}>
                          {tr("🔑 Reveal Join Code")}
                        </button>
                      )}
                    </div>
                  </>
                )}
              </section>
            )}

            {/* About this club — the owner's own write-up, rendered as sanitised
                HTML (the server strips links and scripts). */}
            {(club.about || club.imageUrl || isOwner) && (
              <section className="ui-card cdp-card">
                <div className="cdp-card-head">
                  <h2 className="cdp-card-title">{tr("About This Club")}</h2>
                  {isOwner && (
                    <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={openEdit}>
                      {tr("✏️ Edit")}
                    </button>
                  )}
                </div>

                {club.imageUrl && (
                  <img
                    src={resolveApiAssetUrl(club.imageUrl)}
                    alt={tr("{name} banner", { name: club.name })}
                    className="cdp-about-image"
                    onError={(e) => { e.currentTarget.hidden = true; }}
                  />
                )}

                {club.about ? (
                  /* CoachProse, not raw HTML: sanitised on the way in by the same
                     helper coach bios use, with matching prose styling. */
                  <CoachProse html={club.about} className="cdp-about-body" />
                ) : (
                  <p className="cdp-muted">
                    {isOwner
                      ? tr('Tell people what your club is about — add a picture, your meeting times, and who should join.')
                      : tr('The club owner has not written anything yet.')}
                  </p>
                )}
              </section>
            )}

            {isMember && (
              <section className="ui-card cdp-card">
                <div className="cdp-card-head">
                  <h2 className="cdp-card-title">{tr("⚡ Create Club Activity")}</h2>
                </div>
                <div className="cdp-actions">
                  <button type="button" className="ui-btn ui-btn-secondary" onClick={() => navigate(`/arena/create?clubId=${clubId}`)}>
                    {tr("+ Create Arena Race")}
                  </button>
                  <button type="button" className="ui-btn ui-btn-primary" onClick={() => navigate(`/arenatournament/create?clubId=${clubId}`)}>
                    {tr("+ Create Arena Tournament")}
                  </button>
                </div>
                <p className="cdp-muted">
                  {tr("Create a race or tournament for your club. Featured events are shown above.")}
                </p>
              </section>
            )}
          </div>

          {/* Right: the chat gets the whole column (sticky on desktop). */}
          <div className="cdp-right">
            {isMember && club.chatId ? (
              <ClubChat chatId={club.chatId} currentUser={user} />
            ) : !isMember && club.isPrivate ? (
              // Private club — non-member: code entry
              <section className="ui-card cdp-locked">
                <span className="cdp-locked-icon" aria-hidden>🔒</span>
                <h2 className="cdp-locked-title">{tr("Private Club")}</h2>
                <p className="cdp-muted">{tr("You need an invite link to join this club.")}</p>
                <div className="cdp-join">
                  <input
                    type="text"
                    className="ui-input"
                    placeholder={tr("Enter invite code…")}
                    aria-label={tr("Enter invite code…")}
                    value={codeInput}
                    onChange={e => setCodeInput(e.target.value.toUpperCase())}
                    maxLength={12}
                  />
                  <button
                    type="button"
                    className="ui-btn ui-btn-primary"
                    onClick={() => joinByCode(codeInput.trim())}
                    disabled={!codeInput.trim() || joining}
                  >
                    {joining ? tr('Joining…') : tr('Join')}
                  </button>
                </div>
              </section>
            ) : !isMember ? (
              // Public club — non-member: locked chat
              <section className="ui-card cdp-locked">
                <span className="cdp-locked-icon" aria-hidden>🔒</span>
                <h2 className="cdp-locked-title">{tr("Members Only Chat")}</h2>
                <p className="cdp-muted">{tr("Join the club to chat with its members.")}</p>
                <button type="button" className="ui-btn ui-btn-primary" onClick={() => joinByCode()} disabled={joining}>
                  {joining ? tr('Joining…') : tr('+ Join Club')}
                </button>
              </section>
            ) : null}
          </div>
        </div>
      </div>

      {/* ── All members, searchable (scrolls inside, so big clubs fit) ── */}
      {showMembers && (
        <div className="cdp-modal-bg" onClick={() => setShowMembers(false)} role="presentation">
          <div className="ui-card cdp-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="cdp-members-title">
            <div className="cdp-modal-head">
              <h2 className="ui-card-title" id="cdp-members-title">{tr("Members (")}{club.memberCount})</h2>
              <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm ui-btn-icon" onClick={() => setShowMembers(false)} aria-label={tr("Close")}>✕</button>
            </div>

            <input
              type="search"
              className="ui-input"
              placeholder={tr("Search members…")}
              aria-label={tr("Search members…")}
              value={memberSearch}
              onChange={(e) => { setMemberSearch(e.target.value); setMemberPage(1); }}
              autoFocus
            />

            <div className="cdp-modal-body">
              {filteredMembers.length === 0 ? (
                <p className="cdp-muted">{tr("No members match “")}{memberSearch}”.</p>
              ) : pagedMembers.map((m) => (
                <div key={m.userId} className="cdp-member">
                  <UserAvatar user={m} size={40} />
                  <div className="cdp-member-name">
                    <PlayerName linkToProfile displayName={m.displayName} username={m.username} userId={m.userId} />
                  </div>
                  {m.role === 'owner' && <span className="ui-badge ui-badge-accent">{tr("Owner")}</span>}
                  <span className="cdp-member-date">{m.joinedAt ? new Date(m.joinedAt).toLocaleDateString() : ''}</span>
                </div>
              ))}
            </div>

            {totalMemberPages > 1 && (
              <nav className="cdp-pages" aria-label={tr("Pages")}>
                <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={currentMemberPage === 1} onClick={() => setMemberPage((p) => Math.max(1, p - 1))}>
                  {tr("Prev")}
                </button>
                <span className="cdp-pages-label">{tr("Page")} {currentMemberPage} / {totalMemberPages}</span>
                <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={currentMemberPage === totalMemberPages} onClick={() => setMemberPage((p) => Math.min(totalMemberPages, p + 1))}>
                  {tr("Next")}
                </button>
              </nav>
            )}
          </div>
        </div>
      )}

      {/* ── Owner edits the club page ── */}
      {editing && editForm && (
        <div className="cdp-modal-bg" onClick={() => !savingEdit && setEditing(false)} role="presentation">
          <div className="ui-card cdp-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="cdp-edit-title">
            <div className="cdp-modal-head">
              <h2 className="ui-card-title" id="cdp-edit-title">{tr("Edit Club")}</h2>
              <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm ui-btn-icon" onClick={() => setEditing(false)} disabled={savingEdit} aria-label={tr("Close")}>✕</button>
            </div>

            <div className="cdp-modal-body">
              <div className="cdp-form">
                <div className="cdp-field">
                  <label className="ui-label" htmlFor="cdp-name">{tr("Club name")}</label>
                  <input
                    id="cdp-name"
                    type="text"
                    className="ui-input"
                    value={editForm.name}
                    maxLength={50}
                    onChange={(e) => setEditForm(f => ({ ...f, name: e.target.value }))}
                  />
                </div>

                <div className="cdp-field">
                  <label className="ui-label" htmlFor="cdp-desc">{tr("Short description")}</label>
                  <p className="ui-hint">{tr("Shown on the club card when people browse clubs.")}</p>
                  <textarea
                    id="cdp-desc"
                    className="ui-textarea"
                    rows={2}
                    maxLength={300}
                    value={editForm.description}
                    onChange={(e) => setEditForm(f => ({ ...f, description: e.target.value }))}
                  />
                </div>

                {/* Upload, not a URL box. Saved immediately on pick — it is a file
                    on the server, so waiting for "Save changes" would mislead. */}
                <div className="cdp-field">
                  <span className="ui-label">{tr("Club picture")}</span>
                  <p className="ui-hint">{tr("A banner or logo shown at the top of your club page. PNG, JPG, WEBP or GIF, under 2 MB.")}</p>
                  <div className="cdp-pic">
                    {editForm.imageUrl ? (
                      <img
                        src={resolveApiAssetUrl(editForm.imageUrl)}
                        alt={tr("Club picture")}
                        className="cdp-pic-preview"
                        onError={(e) => { e.currentTarget.hidden = true; }}
                      />
                    ) : (
                      <div className="cdp-pic-empty">{tr("No picture yet")}</div>
                    )}
                    <label className={`ui-btn ui-btn-secondary ui-btn-sm cdp-pic-btn${picBusy ? ' is-busy' : ''}`}>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onChange={onPictureFile}
                        disabled={picBusy}
                        hidden
                      />
                      {picBusy
                        ? tr('Uploading…')
                        : (editForm.imageUrl ? tr('Change picture') : tr('Upload picture'))}
                    </label>
                    {editForm.imageUrl && !picBusy && (
                      <button type="button" className="ui-btn ui-btn-danger ui-btn-sm" onClick={removePicture}>
                        {tr("Remove")}
                      </button>
                    )}
                  </div>
                  {picError && <p className="ui-alert ui-alert-error" role="alert">{picError}</p>}
                </div>

                <div className="cdp-field">
                  <span className="ui-label">{tr("About this club")}</span>
                  <p className="ui-hint">{tr("Formatting is kept. Links are removed automatically — club pages are open to kids.")}</p>
                  <CoachRichText
                    value={editForm.about}
                    onChange={(html) => setEditForm(f => ({ ...f, about: html }))}
                    placeholder={tr("Who is this club for? When do you play? Any rules?")}
                  />
                </div>

                <label className="ui-check-row">
                  <input
                    type="checkbox"
                    className="ui-checkbox"
                    checked={editForm.isPrivate}
                    onChange={(e) => setEditForm(f => ({ ...f, isPrivate: e.target.checked }))}
                  />
                  <span>{tr("Private club — only people with the invite link can join")}</span>
                </label>

                {editError && <p className="ui-alert ui-alert-error" role="alert">{editError}</p>}
              </div>
            </div>

            <div className="cdp-modal-actions">
              <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setEditing(false)} disabled={savingEdit}>
                {tr("Cancel")}
              </button>
              <button type="button" className="ui-btn ui-btn-primary" onClick={saveEdit} disabled={savingEdit || !editForm.name.trim()}>
                {savingEdit ? tr('Saving…') : tr('Save changes')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
