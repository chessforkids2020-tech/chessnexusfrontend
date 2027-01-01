import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useLocation } from 'react-router-dom';
import api from '../api';
import socket from '../socket';
import { getSeenIds, markSeen } from '../utils/seenNotifications';
import { useT } from '../i18n/LanguageContext';
import UserAvatar from './UserAvatar';
import { useAuth } from '../contexts/AuthContext';
import '../css/sidebar.css';

// components/Sidebar.jsx — the main app sidebar.
//
// Styles live in css/sidebar.css (theme tokens + the six gaming skins). The
// component only decides WHICH state the rail is in:
//   .is-closed   phone/tablet portrait, menu not open (hidden off-screen)
//   .is-rail     landscape ≤1024px, collapsed to a 60px icon strip
//   .is-overlay  expanded over the page (phone drawer / tapped-open rail)
// and marks the current page with aria-current="page".


// Dock and search icons, drawn inline so they follow currentColor.
const Icon = {
  search: (size = 13, sw = 2.5) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
    </svg>
  ),
  bell: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/>
      <path d="M13.73 21a2 2 0 0 1-3.46 0"/>
    </svg>
  ),
  gear: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3"/>
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
    </svg>
  ),
  friends: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
      <circle cx="9" cy="7" r="4"/>
      <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
      <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
    </svg>
  ),
  logout: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
      <polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>
    </svg>
  ),
  login: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/>
      <polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/>
    </svg>
  ),
};


// Gold line icons for the menu (follow currentColor = the theme accent).
const line = (children) => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
const NavIcon = {
  resume: line(<><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/></>),
  home: line(<><path d="M12 14l4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/><circle cx="12" cy="14" r="1.2" fill="currentColor"/></>),
  puzzle: line(<><rect x="3" y="3" width="18" height="18" rx="2.5"/><rect x="3" y="3" width="9" height="9" rx="1" fill="currentColor" stroke="none"/><rect x="12" y="12" width="9" height="9" rx="1" fill="currentColor" stroke="none"/></>),
  book: line(<><path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/></>),
  coach: line(<><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></>),
  play: line(<><path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="m13 19 6-6"/><path d="m16 16 4 4"/><path d="m19 21 2-2"/><path d="M14.5 6.5 18 3h3v3l-3.5 3.5"/><path d="m5 14 4 4"/><path d="m7 17-3 3"/><path d="m3 19 2 2"/></>),
  analysis: line(<><path d="M6 20v-6M12 20V9M18 20V4"/></>),
  globe: line(<><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></>),
  busy: line(<><path d="M5 22h14M5 2h14"/><path d="M17 22v-4.17a2 2 0 0 0-.59-1.42L12 12l-4.41 4.41A2 2 0 0 0 7 17.83V22"/><path d="M7 2v4.17a2 2 0 0 0 .59 1.42L12 12l4.41-4.41A2 2 0 0 0 17 6.17V2"/></>),
  cap: line(<><path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></>),
};


export default function Sidebar({ user, onNavigate }) {
  const t = useT();
  const [isCoach, setIsCoach] = useState(false);
  // Auto-expand if controlled by parent (UserLayout)
  const [isExpanded, setIsExpanded] = useState(!!onNavigate);
  const [isMobile, setIsMobile] = useState(false);
  const [isLandscape, setIsLandscape] = useState(false);
  const [currentGame, setCurrentGame] = useState(null);
  const [analysingJob, setAnalysingJob] = useState(null); // { cacheId, username }

  // Player search (all users)
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchDebounceRef = React.useRef(null);
  const [showQuickSearch, setShowQuickSearch] = useState(false);
  const quickSearchInputRef = React.useRef(null);

  // Friends online (replaces the search button for logged-in users)
  const [onlineFriends, setOnlineFriends] = useState([]);
  const [showFriends, setShowFriends] = useState(false);
  const friendsRef = React.useRef(null);

  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated, logout } = useAuth();

  // Notifications (sidebar bell)
  const [showNotifications, setShowNotifications] = useState(false);
  const bellRef = React.useRef(null);
  // App-wide bell notifications now come from the backend (admin-managed) instead
  // of a hardcoded array. Read/unread is still tracked per-user by notification id.
  const [appNotifications, setAppNotifications] = useState([]);
  const [seenNotifIds, setSeenNotifIds] = useState(() => new Set(getSeenIds()));
  // Which app notifications the panel is currently showing.
  //
  // A read notification should DISAPPEAR from the list — once you have read the
  // newsletter post, the entry pointing at it is clutter. But opening the bell
  // marks everything seen, so filtering live on `seenNotifIds` would empty the
  // panel the instant it opened, in front of the reader.
  //
  // So the list is FROZEN when the panel opens: it shows what was unread at
  // that moment, and anything read earlier is already gone. The next time it
  // opens, whatever was read since has dropped out.
  const [visibleNotifIds, setVisibleNotifIds] = useState(() => new Set());
  const appUnreadCount = appNotifications.filter(n => !seenNotifIds.has(n.id)).length;
  const markNotificationsSeen = () => {
    markSeen(appNotifications.map(n => n.id));
    setSeenNotifIds(new Set([...seenNotifIds, ...appNotifications.map(n => n.id)]));
  };

  // Another page marked something seen — most often a newsletter post the user
  // opened from this very bell. Without this the sidebar keeps the stale Set it
  // read at mount and goes on showing an unread dot for a post already read.
  useEffect(() => {
    const onSeen = () => setSeenNotifIds(new Set(getSeenIds()));
    window.addEventListener('notifications:seen', onSeen);
    return () => window.removeEventListener('notifications:seen', onSeen);
  }, []);

  const fetchAppNotifications = React.useCallback(async () => {
    if (!isAuthenticated) { setAppNotifications([]); return; }
    try {
      const res = await api.get('/api/public/notifications');
      setAppNotifications(Array.isArray(res.data) ? res.data : []);
    } catch { /* silent — non-critical */ }
  }, [isAuthenticated]);

  // Unread messages from ANYONE in /social/chat chats (1:1 and group), shown in
  // the bell alongside app notifications. Not limited to friends.
  const [friendMsgs, setFriendMsgs] = useState([]);
  const [friendMsgTotal, setFriendMsgTotal] = useState(0);
  // If the endpoint is unavailable on this backend (404), stop polling after a
  // couple of strikes so we don't flood error analytics with repeated requests.
  const friendUnread404s = React.useRef(0);
  const friendUnreadDisabled = React.useRef(false);
  const fetchFriendUnread = React.useCallback(async () => {
    if (!isAuthenticated || friendUnreadDisabled.current) {
      setFriendMsgs([]); setFriendMsgTotal(0); return;
    }
    try {
      const res = await api.get('/api/chat/friend-unread');
      friendUnread404s.current = 0;
      setFriendMsgs(res.data?.items || []);
      setFriendMsgTotal(res.data?.total || 0);
    } catch (err) {
      if (err?.response?.status === 404 && ++friendUnread404s.current >= 2) {
        friendUnreadDisabled.current = true; // give up for this session
      }
      /* otherwise silent — bell still shows app notifications */
    }
  }, [isAuthenticated]);

  // Unread COACH messages (shown in the bell alongside friend messages).
  //
  // /friend-unread excludes coach threads on purpose, so without this a coach's
  // reply was invisible unless the student opened the Messages tab. Same
  // 404-tolerance as above: this endpoint ships ahead of the backend deploy.
  const [coachMsgs, setCoachMsgs] = useState([]);
  const [coachMsgTotal, setCoachMsgTotal] = useState(0);
  const coachUnread404s = React.useRef(0);
  const coachUnreadDisabled = React.useRef(false);
  const fetchCoachUnread = React.useCallback(async () => {
    if (!isAuthenticated || coachUnreadDisabled.current) {
      setCoachMsgs([]); setCoachMsgTotal(0); return;
    }
    try {
      const res = await api.get('/api/chat/coach/unread-items');
      coachUnread404s.current = 0;
      setCoachMsgs(res.data?.items || []);
      setCoachMsgTotal(res.data?.total || 0);
    } catch (err) {
      if (err?.response?.status === 404 && ++coachUnread404s.current >= 2) {
        coachUnreadDisabled.current = true; // give up for this session
      }
      /* otherwise silent — bell still shows everything else */
    }
  }, [isAuthenticated]);

  // Per-user notifications (currently: "your practice report is ready").
  // Separate from the admin notifications above, which are a BROADCAST — one row
  // published to everyone with read state kept in localStorage. That cannot
  // target a single student, which is what a 30-minute background job needs.
  const [myNotifs, setMyNotifs] = useState({ unread: 0, notifications: [] });
  const fetchMyNotifs = React.useCallback(async () => {
    if (!isAuthenticated) { setMyNotifs({ unread: 0, notifications: [] }); return; }
    try {
      const res = await api.get('/api/notifications/mine');
      setMyNotifs({
        unread: res.data?.unread || 0,
        notifications: res.data?.notifications || [],
      });
    } catch { /* silent — non-critical */ }
  }, [isAuthenticated]);

  useEffect(() => { fetchMyNotifs(); }, [fetchMyNotifs]);

  // Live push, so a report that finishes while the user is on the page updates
  // the bell immediately instead of waiting for the next poll.
  useEffect(() => {
    if (!isAuthenticated || !socket) return;
    const onNew = () => fetchMyNotifs();
    socket.on('notification:new', onNew);
    return () => socket.off('notification:new', onNew);
  }, [isAuthenticated, fetchMyNotifs]);

  // Live push when any chat message arrives for us, so a coach's reply shows in
  // the bell at once instead of up to 120s later. The server emits this to our
  // own user room; `receive_message` would not reach us here, since the sidebar
  // never joins the per-chat rooms.
  useEffect(() => {
    if (!isAuthenticated || !socket) return;
    const onUnread = () => { fetchCoachUnread(); fetchFriendUnread(); };
    socket.on('chat:unread', onUnread);
    return () => socket.off('chat:unread', onUnread);
  }, [isAuthenticated, fetchCoachUnread, fetchFriendUnread]);

  // Unread admin replies to the user's reports (shown in the bell; full text on /my-reports)
  const [reportReplies, setReportReplies] = useState([]);
  const fetchReportReplies = React.useCallback(async () => {
    if (!isAuthenticated) { setReportReplies([]); return; }
    try {
      const res = await api.get('/api/reports/mine/unread');
      setReportReplies(Array.isArray(res.data) ? res.data : []);
    } catch { /* silent — non-critical */ }
  }, [isAuthenticated]);

  // Incoming coach requests awaiting this user's approval (shown in the bell;
  // full list + actions also on /coach-requests).
  const [coachRequests, setCoachRequests] = useState([]);
  const fetchCoachRequests = React.useCallback(async () => {
    if (!isAuthenticated) { setCoachRequests([]); return; }
    try {
      const res = await api.get('/api/coach/requests/incoming');
      setCoachRequests(Array.isArray(res.data?.requests) ? res.data.requests : []);
    } catch { /* silent — non-critical */ }
  }, [isAuthenticated]);

  // Incoming game invites (play-with-friend requests)
  const [gameInvites, setGameInvites] = useState([]);
  const fetchGameInvites = React.useCallback(async () => {
    if (!isAuthenticated) { setGameInvites([]); return; }
    try {
      const res = await api.get('/api/game-invites/incoming');
      setGameInvites(Array.isArray(res.data) ? res.data : []);
    } catch { /* silent — non-critical */ }
  }, [isAuthenticated]);

  // Incoming friend requests (pending, sent TO this user). Accept / Decline
  // inline; full list also on /friends.
  const [friendRequests, setFriendRequests] = useState([]);
  const fetchFriendRequests = React.useCallback(async () => {
    if (!isAuthenticated) { setFriendRequests([]); return; }
    try {
      const res = await api.get('/api/friends/requests');
      setFriendRequests(Array.isArray(res.data) ? res.data : []);
    } catch { /* silent — non-critical */ }
  }, [isAuthenticated]);

  const respondToFriendRequest = async (friendshipId, action) => {
    try {
      await api.post(`/api/friends/${action}/${friendshipId}`);
      setFriendRequests(prev => prev.filter(r => r.friendshipId !== friendshipId));
    } catch (e) {
      // The item stays so the user can retry.
      console.error('friend request action failed', e?.response?.data?.message || e.message);
    }
  };

  const respondToGameInvite = async (inviteId, action, roomCode) => {
    try {
      await api.post(`/api/game-invites/${inviteId}/respond`, { action });
      setGameInvites(prev => prev.filter(i => i._id !== inviteId));
      if (action === 'accept' && roomCode) {
        navigate(`/friend/${roomCode}`);
        setShowNotifications(false);
      }
    } catch (e) {
      console.error('game invite respond failed', e?.response?.data?.message || e.message);
    }
  };

  // Friends currently online (lastActivity within ~5 min, backend-defined)
  const onlineFriends404s = React.useRef(0);
  const onlineFriendsDisabled = React.useRef(false);
  const fetchOnlineFriends = React.useCallback(async () => {
    if (!isAuthenticated || onlineFriendsDisabled.current) {
      setOnlineFriends([]); return;
    }
    try {
      const res = await api.get('/api/social/online-friends');
      onlineFriends404s.current = 0;
      setOnlineFriends(Array.isArray(res.data?.friends) ? res.data.friends : []);
    } catch (err) {
      if (err?.response?.status === 404 && ++onlineFriends404s.current >= 2) {
        onlineFriendsDisabled.current = true; // endpoint unavailable on this backend
      }
      /* otherwise silent — non-critical */
    }
  }, [isAuthenticated]);

  const respondToCoachRequest = async (linkId, action) => {
    try {
      await api.post(`/api/coach/requests/${linkId}/${action}`);
      setCoachRequests(prev => prev.filter(r => r._id !== linkId));
    } catch (e) {
      // Surface a minimal failure; the item stays so the user can retry.
      console.error('coach request action failed', e?.response?.data?.message || e.message);
    }
  };

  useEffect(() => {
    if (!isAuthenticated) return;
    // Fetch once, then poll. Poll quickly (30s) only while the bell is open;
    // otherwise refresh slowly (120s) just to keep the badge count fresh. This
    // cuts request volume well below the old constant 60s polling.
    const poll = () => { fetchFriendUnread(); fetchCoachUnread(); fetchReportReplies(); fetchCoachRequests(); fetchAppNotifications(); fetchOnlineFriends(); fetchGameInvites(); fetchFriendRequests(); };
    poll();
    // Poll faster (30s) while either the bell or friends panel is open.
    const intervalMs = (showNotifications || showFriends) ? 30000 : 120000;
    const id = setInterval(poll, intervalMs);
    return () => clearInterval(id);
  }, [isAuthenticated, fetchFriendUnread, fetchCoachUnread, fetchReportReplies, fetchCoachRequests, fetchAppNotifications, fetchOnlineFriends, fetchGameInvites, fetchFriendRequests, showNotifications, showFriends]);

  // Real-time game invite via main socket
  useEffect(() => {
    if (!isAuthenticated) return;
    const handler = (invite) => {
      setGameInvites(prev => {
        if (prev.some(i => i._id === invite.inviteId)) return prev;
        return [{
          _id: invite.inviteId,
          roomCode: invite.roomCode,
          timeControlLabel: invite.timeControlLabel,
          variant: invite.variant,
          inviterId: { displayName: invite.from?.displayName, username: invite.from?.displayName },
        }, ...prev];
      });
    };
    socket.on('game_invite', handler);
    return () => socket.off('game_invite', handler);
  }, [isAuthenticated]);

  // Real-time friend request (server emits `friend_request` to our user room).
  // Refetch rather than build the row from the event: the list endpoint
  // carries the requester's avatar data the event lacks.
  useEffect(() => {
    if (!isAuthenticated || !socket) return;
    const onReq = () => fetchFriendRequests();
    socket.on('friend_request', onReq);
    return () => socket.off('friend_request', onReq);
  }, [isAuthenticated, fetchFriendRequests]);

  // Total red badge = unread app notifications + friend messages + coach messages + report replies + coach requests + game invites + friend requests
  const unreadNotifCount = appUnreadCount + friendMsgTotal + coachMsgTotal + reportReplies.length + coachRequests.length + gameInvites.length + friendRequests.length + myNotifs.unread;

  // Load coach status once when authenticated
  useEffect(() => {
    if (!isAuthenticated) { setIsCoach(false); return; }
    api.get('/api/coach/status')
      .then(r => setIsCoach(r.data?.isCoach || false))
      .catch(() => {});
  }, [isAuthenticated]);

  // Detect screen size and orientation
  useEffect(() => {
    const checkScreenSize = () => {
      const mobile = window.innerWidth <= 1024; // Increased to include tablets
      const landscape = window.innerHeight < window.innerWidth && window.innerWidth <= 1024;
      setIsMobile(mobile);
      setIsLandscape(landscape);
      
      // Auto-collapse in landscape mode
      if (landscape) {
        setIsExpanded(false);
      }
      
      if (!mobile) {
        setIsExpanded(false); // Reset expansion on desktop
      }
    };

    checkScreenSize();
    window.addEventListener('resize', checkScreenSize);
    window.addEventListener('orientationchange', checkScreenSize);
    
    return () => {
      window.removeEventListener('resize', checkScreenSize);
      window.removeEventListener('orientationchange', checkScreenSize);
    };
  }, []);

  // Check for current game in localStorage
  useEffect(() => {
    const checkCurrentGame = () => {
      const gameId = localStorage.getItem('currentGame');
      setCurrentGame(gameId);
    };

    checkCurrentGame();
    // Check more frequently in case the game ends
    const interval = setInterval(checkCurrentGame, 1000);

    // Also listen for storage changes (more immediate)
    const handleStorageChange = (e) => {
      if (e.key === 'currentGame') {
        setCurrentGame(e.newValue);
      }
    };

    window.addEventListener('storage', handleStorageChange);

    return () => {
      clearInterval(interval);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  // Check for in-progress analysis job in localStorage
  useEffect(() => {
    // Remembers the exact string last seen, so the comparison is byte-for-byte
    // rather than a re-serialisation of the parsed object (key order and
    // whitespace would not survive that round trip).
    let lastRaw = null;
    const checkAnalysisJob = () => {
      const raw = localStorage.getItem('analysisJob');
      // Bail out when the stored value has not changed. JSON.parse() returns a
      // NEW object every tick, so calling setAnalysingJob with it re-rendered
      // the whole layout — and every page inside it — once a second even when
      // no analysis was running. On the chat page that was the visible flicker
      // while typing.
      if (raw === lastRaw) return;
      lastRaw = raw;
      try {
        setAnalysingJob(raw ? JSON.parse(raw) : null);
      } catch { setAnalysingJob(null); }
    };

    checkAnalysisJob();
    const interval = setInterval(checkAnalysisJob, 1000);

    const handleStorageChange = (e) => {
      if (e.key === 'analysisJob') {
        try {
          setAnalysingJob(e.newValue ? JSON.parse(e.newValue) : null);
        } catch { setAnalysingJob(null); }
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => {
      clearInterval(interval);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  const handleNavigate = (path) => {
    navigate(path);
    if (isMobile || isLandscape) {
      setIsExpanded(false); // Collapse after navigation on mobile/landscape
    }
    if (onNavigate) onNavigate(); // Close mobile sidebar
  };

  const isActive = (path) => {
    if (path === '/dashboard' && location.pathname === '/dashboard') return true;
    if (path === '/puzzles' && location.pathname === '/puzzles') return true;
    if (path === '/puzzles-hub' && location.pathname === '/puzzles-hub') return true;
    if (path === '/arena-tournament/create' && location.pathname === '/arena-tournament/create') return true;
    if (path === '/race' && location.pathname === '/race') return true;
    if (path === '/arena' && location.pathname.startsWith('/arena')) return true;
    if (path === '/team-race' && location.pathname.startsWith('/team-race')) return true;
    if (path === '/study' && location.pathname.startsWith('/study')) return true;
    if (path === '/attendance' && location.pathname.startsWith('/attendance')) return true;
    if (path === '/choose-topic' && location.pathname === '/choose-topic') return true;
    if (path === '/games' && location.pathname === '/games') return true;
    if (path === '/game-analysis' && location.pathname === '/game-analysis') return true;
    if (path === '/arenatournament' && location.pathname.startsWith('/arenatournament')) return true;
    // Any other page: its own path or a page beneath it (e.g. /social/chat).
    return location.pathname === path || location.pathname.startsWith(`${path}/`);
  };

  // Rail state. `collapsed` = icons only; `closed` = hidden off-screen.
  const collapsed = (isMobile || isLandscape) && !isExpanded;
  const closed = isMobile && !isLandscape && !isExpanded;
  const overlay = (isMobile || isLandscape) && isExpanded;
  const showLabels = !collapsed;

  // A collapsed rail's first tap expands it; once open, items navigate.
  const go = (path) => {
    if (collapsed) setIsExpanded(true);
    else handleNavigate(path);
  };

  // One nav entry. `active` marks the current page for screen readers too.
  const navItem = ({ path, icon, label, title, active, className = '', onClick }) => (
    <button
      type="button"
      className={`sb-item ${className}`}
      aria-current={active ? 'page' : undefined}
      onClick={onClick || (() => go(path))}
      title={title || label}
    >
      <span className="sb-icon" aria-hidden="true">{icon}</span>
      {showLabels && <span className="sb-label">{label}</span>}
    </button>
  );

  const socialActive = isActive('/social') || isActive('/players') || isActive('/invite') || isActive('/friends') || isActive('/clubs');
  const coachAreaActive = location.pathname.startsWith('/coach/'); // coach tools, not /coach-hub
  const myUnread = (myNotifs.notifications || []).filter(n => !n.read);
  const visibleApp = appNotifications.filter(n => visibleNotifIds.has(n.id));
  const nothingToShow = visibleApp.length === 0 && friendMsgs.length === 0 && coachMsgs.length === 0
    && reportReplies.length === 0 && coachRequests.length === 0 && gameInvites.length === 0
    && friendRequests.length === 0 && myUnread.length === 0;

  return (
    <>
      {/* Mobile ☰ — only when no layout controls this sidebar (homepage,
          arcade …). Same shared .ui-menu-btn as every other page. */}
      {!onNavigate && (isMobile && !isLandscape) && !isExpanded && (
        <button
          type="button"
          className="ui-menu-btn"
          onClick={() => setIsExpanded(true)}
          aria-label={t('Open menu')}
        >
          ☰
        </button>
      )}

      <aside
        className={`sb${collapsed && !closed ? ' is-rail' : ''}${closed ? ' is-closed' : ''}${overlay ? ' is-overlay' : ''}`}
        aria-label={t('Main navigation')}
      >
        <div className="sb-inner">
          {/* Close: MUST also call onNavigate(). On mobile portrait UserLayout
              wraps this sidebar in a .sidebar-mobile panel and only unmounts
              it when ITS own isSidebarOpen goes false; collapsing just this
              component left an empty strip down the left edge. */}
          {overlay && (
            <button
              type="button"
              className="sb-close"
              onClick={() => { setIsExpanded(false); if (onNavigate) onNavigate(); }}
              title={t('Collapse sidebar')}
              aria-label={t('Collapse sidebar')}
            >
              ✕
            </button>
          )}

          <button
            type="button"
            className="sb-brand"
            onClick={() => go('/')}
            title="Chess Nexus"
          >
            {/* Logo only — no wordmark. */}
            <img src="/logo.png" alt="Chess Nexus" className="sb-brand-logo" width="88" height="76" />
          </button>
          <div className="sb-rule" aria-hidden="true" />

          <nav className="sb-nav">
            {currentGame && navItem({
              path: `/game/live/${currentGame}`, icon: NavIcon.resume, label: t('Resume Game'),
              title: t('Resume your active game'), className: 'is-alert',
            })}
            {navItem({ path: '/dashboard', icon: NavIcon.home, label: t('Dashboard'), active: isActive('/dashboard') })}
            {navItem({ path: '/puzzles-hub', icon: NavIcon.puzzle, label: t('Puzzles Hub'), active: isActive('/puzzles-hub') })}
            {navItem({ path: '/study', icon: NavIcon.book, label: t('Study'), active: isActive('/study') })}
            {/* Coach — PUBLIC: a page ABOUT coaching on Chess Nexus, not the
                coach's own dashboard (that is the 🎓 shortcut in the footer). */}
            {navItem({ path: '/coach-hub', icon: NavIcon.coach, label: t('Coach'), active: isActive('/coach-hub') })}
            {/* The 3D Arena lives on the Games page (/games), beside the other
                ways to play. */}
            {navItem({ path: '/games', icon: NavIcon.play, label: t('Play'), active: isActive('/games') })}
            {navItem({
              path: '/game-analysis', icon: NavIcon.analysis, label: t('Analysis'),
              title: t('Analyse My Games'), active: isActive('/game-analysis'),
            })}
            {/* Pulses while an analysis runs in the background */}
            {analysingJob && navItem({
              path: '/game-analysis', icon: NavIcon.busy, label: t('Analysing…'), className: 'is-busy',
              title: t('Analysing {name}… tap to view progress', { name: analysingJob.username || t('games') }),
            })}
            {navItem({ path: '/social', icon: NavIcon.globe, label: t('Social Hub'), active: socialActive })}
          </nav>

          <div className="sb-foot">
            {/* Quick player search (guests; toggled from the dock) */}
            {showQuickSearch && (
              <div className="sb-search">
                <span className="sb-search-icon">{Icon.search(13, 2.5)}</span>
                <input
                  ref={quickSearchInputRef}
                  autoFocus
                  type="text"
                  className="sb-search-input"
                  placeholder={t('Search players...')}
                  aria-label={t('Search Players')}
                  value={searchQuery}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSearchQuery(val);
                    setSearchOpen(true);
                    clearTimeout(searchDebounceRef.current);
                    if (val.trim().length < 2) {
                      setSearchResults([]);
                      setSearchLoading(false);
                      return;
                    }
                    setSearchLoading(true);
                    searchDebounceRef.current = setTimeout(async () => {
                      try {
                        const apiBase = import.meta.env.VITE_API_URL || window.location.origin;
                        const res = await fetch(`${apiBase}/api/public/search/users?q=${encodeURIComponent(val.trim())}`);
                        const data = await res.json();
                        setSearchResults(Array.isArray(data) ? data : []);
                      } catch {
                        setSearchResults([]);
                      } finally {
                        setSearchLoading(false);
                      }
                    }, 300);
                  }}
                  onFocus={() => { if (searchQuery.trim().length >= 2) setSearchOpen(true); }}
                  onBlurCapture={() => {
                    setTimeout(() => {
                      setSearchOpen(false);
                      setShowQuickSearch(false);
                      setSearchQuery('');
                      setSearchResults([]);
                    }, 350);
                  }}
                />
              </div>
            )}

            {isAuthenticated ? (
              <>
                {/* Logged in: Notifications | Settings | Friends online | Logout */}
                <div className="sb-dock">
                  <button
                    type="button"
                    ref={bellRef}
                    className={`sb-dock-btn${showNotifications ? ' is-on' : ''}`}
                    aria-pressed={showNotifications}
                    onClick={() => {
                      if (collapsed) { setIsExpanded(true); return; }
                      const next = !showNotifications;
                      setShowNotifications(next);
                      if (next) {
                        // Snapshot what is still unread BEFORE marking seen —
                        // otherwise the panel would open empty.
                        setVisibleNotifIds(new Set(
                          appNotifications.filter(x => !seenNotifIds.has(x.id)).map(x => x.id)
                        ));
                        markNotificationsSeen();   // clears the app-notification part of the badge
                        fetchFriendUnread();       // refresh friend messages (clears once actually read in chat)
                      }
                    }}
                    title={t('Notifications')}
                    aria-label={t('Notifications')}
                  >
                    {Icon.bell}
                    {unreadNotifCount > 0 && <span className="sb-badge">{unreadNotifCount}</span>}
                  </button>

                  {/* Settings (Profile lives inside Settings → Profile tab) */}
                  <button
                    type="button"
                    className={`sb-dock-btn${location.pathname === '/settings' ? ' is-on' : ''}`}
                    onClick={() => go('/settings')}
                    title={t('Settings')}
                    aria-label={t('Settings')}
                  >
                    {Icon.gear}
                  </button>

                  <button
                    type="button"
                    ref={friendsRef}
                    className={`sb-dock-btn is-friends${showFriends ? ' is-on' : ''}`}
                    aria-pressed={showFriends}
                    onClick={() => {
                      if (collapsed) { setIsExpanded(true); return; }
                      const next = !showFriends;
                      setShowFriends(next);
                      if (next) fetchOnlineFriends(); // refresh on open
                    }}
                    title={onlineFriends.length > 0 ? (onlineFriends.length === 1 ? t('1 friend online') : t('{n} friends online', { n: onlineFriends.length })) : t('Friends online')}
                    aria-label={t('Friends online')}
                  >
                    {Icon.friends}
                    {onlineFriends.length > 0 && <span className="sb-badge is-success">{onlineFriends.length}</span>}
                  </button>

                  <button
                    type="button"
                    className="sb-dock-btn is-leave"
                    onClick={async () => { await logout(); navigate('/', { replace: true }); }}
                    title={t('Logout')}
                    aria-label={t('Logout')}
                  >
                    {Icon.logout}
                  </button>
                </div>

                {/* Coach dashboard shortcut (coaches only) */}
                {isCoach && navItem({
                  icon: NavIcon.cap, label: t('Coach'), title: t('Coach Dashboard'),
                  className: 'sb-coach', active: coachAreaActive,
                  onClick: () => handleNavigate('/coach/dashboard'),
                })}
              </>
            ) : (
              /* Guest: Search | Login (| Leave for a guest session) */
              <div className="sb-dock">
                <button
                  type="button"
                  className={`sb-dock-btn${showQuickSearch ? ' is-on' : ''}`}
                  aria-pressed={showQuickSearch}
                  onClick={() => {
                    const next = !showQuickSearch;
                    setShowQuickSearch(next);
                    if (!next) { setSearchQuery(''); setSearchResults([]); setSearchOpen(false); }
                  }}
                  title={t('Search Players')}
                  aria-label={t('Search Players')}
                >
                  {Icon.search(17, 2.2)}
                </button>

                <button
                  type="button"
                  className="sb-dock-btn is-go"
                  onClick={() => navigate('/login')}
                  title={t('Login')}
                  aria-label={t('Login')}
                >
                  {Icon.login}
                </button>

                {user?.role === 'guest' && (
                  <button
                    type="button"
                    className="sb-dock-btn is-leave"
                    onClick={async () => { await logout(); navigate('/', { replace: true }); }}
                    title={t('Leave (end guest session)')}
                    aria-label={t('Leave (end guest session)')}
                  >
                    {Icon.logout}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* NOTE ON z-index: the fly-out panels below are `position: fixed` and
          MUST sit above the mobile sidebar drawer (.sidebar-mobile, z-index
          100000 in UserLayout.css). Backdrops are 100001, panels 100002 — keep
          them above .sidebar-mobile if that changes. */}

      {/* Player search results — portal to body so they can overflow the rail */}
      {showQuickSearch && searchOpen &&
        (searchLoading || searchResults.length > 0 || (searchQuery.trim().length >= 2 && !searchLoading)) &&
        createPortal(
            <div
              className="sb-pop is-search"
              onMouseDown={(e) => e.preventDefault()}
            >
              {searchLoading && <div className="sb-result-msg">{t('Searching...')}</div>}
              {!searchLoading && searchResults.length === 0 && searchQuery.trim().length >= 2 && (
                <div className="sb-result-msg">{t('No players found')}</div>
              )}
              {!searchLoading && searchResults.map((player, idx) => (
                <div
                  key={idx}
                  className="sb-result"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchResults([]);
                    setSearchOpen(false);
                    setShowQuickSearch(false);
                    if (onNavigate) onNavigate();
                    navigate(`/player/${encodeURIComponent(player.displayName)}`);
                  }}
                >
                  <UserAvatar user={player} size={34} />
                  <div className="sb-person-main">
                    <div className="sb-person-name">{player.displayName}</div>
                    <div className="sb-person-sub">
                      {player.country ? `${player.country} · ` : ''}{player.liveRating} pts
                    </div>
                  </div>
                  <span className="sb-person-go" aria-hidden="true">→</span>
                </div>
              ))}
            </div>,
            document.body
        )
      }

      {/* Friends online */}
      {showFriends && isAuthenticated &&
        createPortal(
            <>
              <div className="sb-backdrop" onClick={() => setShowFriends(false)} />
              <div
                className={`sb-pop is-friends is-docked${isCoach ? ' over-coach' : ''}`}
                role="dialog"
                aria-label={t('Friends online')}
              >
                <div className="sb-pop-head">
                  <span className="sb-pop-title">
                    <span className="sb-live-dot" aria-hidden="true" />
                    {t('Friends online')}
                    <span className="sb-pop-count">{onlineFriends.length}</span>
                  </span>
                  <button type="button" className="sb-pop-close" onClick={() => setShowFriends(false)} title={t('Close')} aria-label={t('Close')}>✕</button>
                </div>

                {onlineFriends.length === 0 ? (
                  <div className="sb-pop-empty">
                    {t('None of your friends are online right now.')}
                    <button type="button" className="sb-more is-center" data-tone="success"
                      onClick={() => { handleNavigate('/social/chat'); setShowFriends(false); }}>
                      {t('Go to Chat →')}
                    </button>
                  </div>
                ) : (
                  <>
                    {onlineFriends.map((f) => (
                      <div
                        key={f._id || f.username}
                        className="sb-person"
                        data-tone="success"
                        onClick={() => {
                          setShowFriends(false);
                          if (onNavigate) onNavigate();
                          navigate(`/player/${encodeURIComponent(f.displayName || f.username)}`);
                        }}
                      >
                        <div className="sb-avatar-wrap">
                          <UserAvatar user={f} size={34} />
                          <span className="sb-avatar-dot" aria-hidden="true" />
                        </div>
                        <div className="sb-person-main">
                          <div className="sb-person-name">{f.displayName || f.username}</div>
                          <div className="sb-person-sub is-online">{t('● Online')}</div>
                        </div>
                        <span className="sb-person-go" aria-hidden="true">→</span>
                      </div>
                    ))}
                    <button type="button" className="sb-more" data-tone="success"
                      onClick={() => { handleNavigate('/social/chat'); setShowFriends(false); }}>
                      {t('Go to Chat →')}
                    </button>
                  </>
                )}
              </div>
            </>,
            document.body
        )
      }

      {/* Notifications — an overlay beside the bell (doesn't stretch the rail) */}
      {showNotifications && isAuthenticated &&
        createPortal(
            <>
              <div className="sb-backdrop" onClick={() => setShowNotifications(false)} />
              <div
                className={`sb-pop is-docked${isCoach ? ' over-coach' : ''}`}
                role="dialog"
                aria-label={t('Notifications')}
              >
                <div className="sb-pop-head">
                  <span className="sb-pop-title">{t('🔔 Notifications')}</span>
                  <button type="button" className="sb-pop-close" onClick={() => setShowNotifications(false)} title={t('Close')} aria-label={t('Close')}>✕</button>
                </div>

                {/* Per-user notifications (academy invites, streak reports…).
                    Top-level on purpose: these feed the badge count, so nesting
                    them inside another section's conditional would show a bell
                    reading "1" over an empty panel. */}
                {myUnread.length > 0 && (
                  <>
                    <div className="sb-pop-section" data-tone="accent-2">{t('🔔 For you')}</div>
                    {myUnread.map(n => (
                      <div
                        key={n.id}
                        className="sb-note is-link"
                        data-tone="accent-2"
                        onClick={async () => {
                          try { await api.post('/api/notifications/read', { ids: [n.id] }); } catch { /* non-blocking */ }
                          fetchMyNotifs();
                          if (n.link) handleNavigate(n.link);
                          setShowNotifications(false);
                        }}
                      >
                        <div className="sb-note-title is-clip">
                          {n.type === 'academy_invite' ? '🏛️ ' : n.type === 'coaching_reply' ? '💡 ' : '🔔 '}{n.title}
                        </div>
                        {n.body && <div className="sb-note-body">{n.body}</div>}
                        {n.link && <div className="sb-note-hint">{t('Tap to open →')}</div>}
                      </div>
                    ))}
                  </>
                )}

                {/* Game invites — someone invited this user to a friend game */}
                {gameInvites.length > 0 && (
                  <>
                    <div className="sb-pop-section" data-tone="success">{t('♟️ Game invites')}</div>
                    {gameInvites.map(inv => {
                      const from = inv.inviterId;
                      const fromName = from?.displayName || from?.username || 'Someone';
                      const tc = inv.timeControlLabel || '';
                      const variant = inv.variant === 'chess960' ? ' • Chess960' : '';
                      return (
                        <div key={inv._id} className="sb-note" data-tone="success">
                          <div className="sb-note-title">
                            ♟️ <strong>{fromName}</strong> {t('wants to play')} {tc}{variant}
                          </div>
                          <div className="sb-actions">
                            <button type="button" className="sb-act is-yes" onClick={() => respondToGameInvite(inv._id, 'accept', inv.roomCode)}>{t('✓ Accept')}</button>
                            <button type="button" className="sb-act is-no" onClick={() => respondToGameInvite(inv._id, 'decline', inv.roomCode)}>{t('✕ Decline')}</button>
                          </div>
                        </div>
                      );
                    })}
                  </>
                )}

                {/* Friend requests — Accept / Decline inline */}
                {friendRequests.length > 0 && (
                  <>
                    <div className="sb-pop-section">{t('👋 Friend requests')}</div>
                    {friendRequests.map(r => {
                      const fromName = r.user?.displayName || r.user?.username || 'Someone';
                      return (
                        <div key={r.friendshipId} className="sb-note">
                          <div className="sb-note-title">
                            👋 <strong>{fromName}</strong> {t('sent you a friend request')}
                          </div>
                          <div className="sb-actions">
                            <button type="button" className="sb-act is-yes" onClick={() => respondToFriendRequest(r.friendshipId, 'accept')}>{t('✓ Accept')}</button>
                            <button type="button" className="sb-act is-no" onClick={() => respondToFriendRequest(r.friendshipId, 'decline')}>{t('✕ Decline')}</button>
                          </div>
                        </div>
                      );
                    })}
                    <button type="button" className="sb-more" onClick={() => { handleNavigate('/friends'); setShowNotifications(false); }}>
                      {t('See all requests →')}
                    </button>
                  </>
                )}

                {/* Coach requests — a coach wants to add this user as a student */}
                {coachRequests.length > 0 && (
                  <>
                    <div className="sb-pop-section" data-tone="accent-2">{t('🎓 Coach requests')}</div>
                    {coachRequests.map(r => {
                      const coach = r.coachId || {};
                      const coachName = coach.displayName || coach.username || 'A coach';
                      return (
                        <div key={r._id} className="sb-note" data-tone="accent-2">
                          <div className="sb-note-title">
                            🎓 {t('Coach')} <strong>{coachName}</strong> {t('wants to add you as a student')}
                          </div>
                          <div className="sb-actions">
                            <button type="button" className="sb-act is-yes" onClick={() => respondToCoachRequest(r._id, 'approve')}>{t('✓ Approve')}</button>
                            <button type="button" className="sb-act is-no" onClick={() => respondToCoachRequest(r._id, 'decline')}>{t('✕ Decline')}</button>
                          </div>
                        </div>
                      );
                    })}
                    <button type="button" className="sb-more" data-tone="accent-2" onClick={() => { handleNavigate('/coach-requests'); setShowNotifications(false); }}>
                      {t('See all requests →')}
                    </button>
                  </>
                )}

                {/* Report replies — the team answered a report */}
                {reportReplies.length > 0 && (
                  <>
                    <div className="sb-pop-section" data-tone="warning">{t('🚩 Report replies')}</div>
                    {reportReplies.map(r => (
                      <div
                        key={r._id}
                        className="sb-note is-link"
                        data-tone="warning"
                        onClick={() => { handleNavigate('/my-reports'); setShowNotifications(false); }}
                      >
                        <div className="sb-note-title is-clip">♟️ {t('Team replied:')} {r.subject}</div>
                        <div className="sb-note-body">{r.reply}</div>
                        <div className="sb-note-hint">{t('Tap to read full reply →')}</div>
                      </div>
                    ))}
                  </>
                )}

                {/* Messages — unread chats from anyone (friend or not) */}
                {friendMsgs.length > 0 && (
                  <>
                    <div className="sb-pop-section">{t('💬 Messages')}</div>
                    <div className="sb-scroll">
                      {friendMsgs.map(m => (
                        <div
                          key={m.chatId}
                          className="sb-person"
                          onClick={() => { handleNavigate('/social/chat'); setShowNotifications(false); }}
                        >
                          <UserAvatar user={m.friend} size={32} />
                          <div className="sb-person-main">
                            <div className="sb-person-top">
                              <span className="sb-person-name">{m.friend?.displayName}</span>
                              {m.unreadCount > 1 && <span className="sb-person-count">{m.unreadCount}</span>}
                            </div>
                            <div className="sb-person-sub">{m.latestMessage}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                    {appNotifications.length > 0 && (
                      <div className="sb-pop-section is-spaced">{t('📢 Updates')}</div>
                    )}
                  </>
                )}

                {/* Coach messages — replies in a coaching thread. A coach goes to
                    their own dashboard (where the 💬 chat lives); a student to
                    My Coach. */}
                {coachMsgs.length > 0 && (
                  <>
                    <div className="sb-pop-section" data-tone="success">{t('🎓 Coach messages')}</div>
                    <div className="sb-scroll">
                      {coachMsgs.map(m => (
                        <div
                          key={m.chatId}
                          className="sb-person is-tinted"
                          data-tone="success"
                          onClick={() => { handleNavigate(isCoach ? '/coach/dashboard' : '/my-coach'); setShowNotifications(false); }}
                        >
                          <UserAvatar user={m.from} size={32} />
                          <div className="sb-person-main">
                            <div className="sb-person-top">
                              <span className="sb-person-name">{m.from?.displayName}</span>
                              {m.unreadCount > 1 && <span className="sb-person-count">{m.unreadCount}</span>}
                            </div>
                            {m.isGroup && <div className="sb-person-group">in {m.groupName}</div>}
                            <div className="sb-person-sub">{m.latestMessage}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {/* myNotifs is part of this test: it feeds the badge, so leaving
                    it out showed "1" on the bell above "all caught up". */}
                {nothingToShow ? (
                  <div className="sb-pop-empty">{t("You're all caught up — no notifications.")}</div>
                ) : (
                  visibleApp.map(n => (
                    <div
                      key={n.id}
                      className={`sb-news${n.link ? ' is-link' : ''}`}
                      onClick={() => { if (n.link) { handleNavigate(n.link); setShowNotifications(false); } }}
                    >
                      {n.topic && <div className="sb-news-topic">{n.topic}</div>}
                      <div className="sb-news-title">
                        {n.icon && <span>{n.icon}</span>}<span>{n.title}</span>
                      </div>
                      {n.desc && <div className="sb-news-desc">{n.desc}</div>}
                      {n.date && <div className="sb-news-date">{n.date}</div>}
                      {n.link && <div className="sb-news-link">{n.linkLabel || 'View →'}</div>}
                    </div>
                  ))
                )}
              </div>
            </>,
            document.body
        )
      }
    </>
  );
}
