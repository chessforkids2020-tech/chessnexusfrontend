import React, { useState, useEffect, useRef } from 'react';
import PlayerName from '../components/PlayerName';
import UserAvatar from '../components/UserAvatar';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import api from '../api';
import socket from '../socket';
import soundManager from '../utils/soundManager';
import { linkify } from '../utils/linkify';
import '../css/chat.css';
import { t as tr } from '../i18n/LanguageContext';

const API = import.meta.env.VITE_API_URL;

// Format a message time as "5 Jul 2026, 2:30 PM" (date + month + time).
const fmtMsgTime = (d) => {
  if (!d) return '';
  const date = new Date(d);
  if (isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: 'numeric', minute: '2-digit'
  });
};

// Short time for the chat list: "2:30 PM" today, otherwise "5 Jul".
const fmtListTime = (d) => {
  if (!d) return '';
  const date = new Date(d);
  if (isNaN(date.getTime())) return '';
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

// ── Link moderation (mirrors backend utils/chatModeration.js) ─────────────────
// Links are allowed freely in 1-on-1 and non-club group chats. In CLUB chats
// (chat.clubId set) only chessnexus.in / 3darena.chessnexus.in links are allowed.
const LINK_RE = /(?:https?:\/\/|www\.|\b[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z]{2,})+(?:\/\S*)?)/gi;
const CLUB_ALLOWED_HOSTS = ['chessnexus.in', '3darena.chessnexus.in'];
const hostOf = (token) => {
  let t = token.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '');
  return t.split(/[/?#]/)[0].toLowerCase();
};
const isAllowedHost = (host) =>
  CLUB_ALLOWED_HOSTS.some((a) => host === a || host.endsWith('.' + a));

// True only when `chat` is a CLUB chat AND the text has a link off the allow-list.
// Non-club chats (DMs, plain groups) never block — links are fine there.
function containsBlockedLink(text, chat) {
  if (!chat || !chat.clubId) return false;          // links allowed outside clubs
  if (!text || typeof text !== 'string') return false;
  const matches = text.match(LINK_RE);
  if (!matches) return false;
  return matches.some((token) => {
    const host = hostOf(token);
    return host ? !isAllowedHost(host) : false;      // ignore scheme-only fragments
  });
}

// Remembered between visits so coming back to the chat page shows the inbox and
// recently opened threads AT ONCE, with no empty "loading" screen; the server
// copy still loads in the background and replaces it. Per user, because one
// browser can be signed into several accounts in turn. The inbox also goes to
// sessionStorage so a page reload is instant too (cleared when the tab closes).
const MAX_CACHED_THREADS = 20;
const chatCache = { userId: null, chats: null, messages: new Map() };
const chatsKey = (uid) => `chatInbox_${uid}`;
function cacheFor(uid) {
  if (chatCache.userId !== uid) {
    chatCache.userId = uid;
    chatCache.messages = new Map();
    chatCache.chats = null;
    try {
      const saved = uid && JSON.parse(sessionStorage.getItem(chatsKey(uid)) || 'null');
      if (Array.isArray(saved)) chatCache.chats = saved;
    } catch { /* bad or blocked storage: start empty */ }
  }
  return chatCache;
}
function rememberChats(uid, chats) {
  const c = cacheFor(uid);
  c.chats = chats;
  try { if (uid) sessionStorage.setItem(chatsKey(uid), JSON.stringify(chats)); } catch { /* full or blocked */ }
}
function rememberThread(uid, chatId, messages) {
  const m = cacheFor(uid).messages;
  m.delete(chatId);            // re-insert so it counts as most recent
  m.set(chatId, messages);
  while (m.size > MAX_CACHED_THREADS) m.delete(m.keys().next().value);
}

// One dialog frame for the four pop-ups (new chat, group, add user, members).
// Defined outside Chat so typing in a dialog input never remounts it.
const Dialog = ({ id, title, onClose, children }) => (
  <div className="chx-modal-bg" onClick={onClose}>
    <div className="ui-card chx-modal" role="dialog" aria-modal="true" aria-labelledby={id} onClick={e => e.stopPropagation()}>
      <h2 className="ui-card-title" id={id}>{title}</h2>
      {children}
    </div>
  </div>
);

const Chat = () => {
  const { user, fetchUnreadCount } = useAuth();
  const location = useLocation();
  const cacheUid = user?.id || user?._id || null;
  const [chats, setChats] = useState(() => cacheFor(cacheUid).chats || []);
  // False only on a first visit with nothing remembered, so the list can say
  // "Loading…" rather than the untrue "No chats yet".
  const [chatsLoaded, setChatsLoaded] = useState(() => !!cacheFor(cacheUid).chats);
  const [selectedChat, setSelectedChat] = useState(null);
  const selectedChatRef = useRef(null); // always up-to-date ref for socket closures
  const [messages, setMessages] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [newMessage, setNewMessage] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [showParticipantsModal, setShowParticipantsModal] = useState(false);
  const [groupParticipants, setGroupParticipants] = useState([]);
  const [isMuted, setIsMuted] = useState(false);
  // Admin inbox tab: 'conversations' = real chats, 'welcomes' = auto-welcome
  // threads the user hasn't replied to yet. Only shown to admins.
  const [chatTab, setChatTab] = useState('conversations');
  const messagesEndRef = useRef(null);
  const messageInputRef = useRef(null); // textarea, so we can reset its auto-grown height
  const messagesAreaRef = useRef(null); // scroll container; inbox-style = keep at top (newest)

  const isAdmin = user?.role === 'admin';
  
  const playNotificationSound = () => {
    if (isMuted) return;
    soundManager.play('notification');
  };

  // Make sure the shared socket is up while the chat page is open.
  //
  // It must NOT be disconnected on unmount. `socket` is a module-level singleton
  // owned by AuthContext, which connects it at login and keeps it up for the
  // whole session — the unread badge, the chat toasts and every live feature
  // listen on it. Disconnecting here killed all of them the moment the user left
  // the chat page: AuthContext only reconnects when `user` changes, so new
  // messages stopped arriving anywhere until a full page reload.
  //
  // Connect (idempotent — a no-op when already connected) and leave teardown to
  // AuthContext, which disconnects on logout.
  useEffect(() => {
    if (user && !socket.connected) {
      // Server authenticates via the JWT in the socket handshake.
      socket.connect();
    }
  }, [user]);

  // Fetch chats
  useEffect(() => {
    fetchChats();
    // Refresh periodically so the online dots (lastActivity-based) stay current
    // without a manual reload. Messages themselves arrive live via socket.
    const presenceTimer = setInterval(fetchChats, 60 * 1000);
    return () => clearInterval(presenceTimer);
  }, []);

  // Auto-open chat with a specific user when navigated with ?userId=
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const targetUserId = params.get('userId');
    if (!targetUserId) return;
    // Clean URL immediately
    window.history.replaceState({}, '', location.pathname);
    // Get or create the direct chat then select it
    api.post('/api/chat/start', { userId: targetUserId })
      .then(res => {
        const chat = res.data;
        setChats(prev => {
          const exists = prev.some(c => c._id === chat._id);
          return exists ? prev : [chat, ...prev];
        });
        setSelectedChat(chat);
      })
      .catch(err => console.error('Auto-open chat error:', err));
  }, [location.search]); // eslint-disable-line

  // Join all chat rooms when chats are loaded
  useEffect(() => {
    if (chats.length > 0) {
      chats.forEach(chat => {
        socket.emit('join_chat', chat._id);
      });
    }
  }, [chats]);

  // Keep the open chat's participant data (incl. lastActivity for the online dot)
  // in sync with the periodic chat-list refresh, without disturbing selection.
  //
  // The comparison MUST be by value. fetchChats builds brand-new objects every
  // 60s, so a reference check (fresh.participants !== selected.participants) is
  // always true and replaces selectedChat on every poll — which re-runs the
  // "load messages" effect below and flashes "Loading messages..." in the user's
  // face mid-read. Compare the serialised participants instead, so we only touch
  // selectedChat when something actually changed.
  useEffect(() => {
    if (!selectedChat) return;
    const fresh = chats.find(c => c._id === selectedChat._id);
    if (!fresh) return;
    if (JSON.stringify(fresh.participants) !== JSON.stringify(selectedChat.participants)) {
      setSelectedChat(prev => (prev ? { ...prev, participants: fresh.participants } : prev));
    }
  }, [chats]); // eslint-disable-line

  // Ref for chat list to preserve scroll position when selecting
  const chatListRef = useRef(null);

  // Sort: most recently active chat always at top (WhatsApp style)
  // The time a chat was last active — prefer the latest message's timestamp,
  // fall back to updatedAt/createdAt. Used to keep the most-recent chat on top
  // (WhatsApp style).
  const chatActivityTime = (c) => {
    const t = c?.lastMessage?.createdAt || c?.updatedAt || c?.createdAt;
    const ms = t ? new Date(t).getTime() : 0;
    return isNaN(ms) ? 0 : ms;
  };
  const sortChats = (list) => [...list].sort((a, b) => chatActivityTime(b) - chatActivityTime(a));

  const fetchChats = async () => {
    try {
      const response = await api.get(`/api/chat`);
      const data = Array.isArray(response.data) ? response.data : [];
      setChats(sortChats(data));
    } catch {
      /* keep what is on screen (remembered list) rather than blanking it */
    } finally {
      setChatsLoaded(true);
    }
  };

  // Remember the inbox for the next visit.
  useEffect(() => {
    if (chatsLoaded) rememberChats(cacheUid, chats);
  }, [chats, chatsLoaded, cacheUid]);

  // Keep selectedChatRef in sync so socket handler always has fresh value
  useEffect(() => {
    selectedChatRef.current = selectedChat;
  }, [selectedChat]);

  // ── Read state & typing ──────────────────────────────────────────────
  // Tell the server this chat is read (so the unread badge and notifications
  // stay right), refresh the global count and clear the chat's badge.
  const markChatRead = (chatId) => {
    if (!chatId) return Promise.resolve();
    setChats(prev => prev.map(c => c._id === chatId ? { ...c, unreadCount: 0 } : c));
    return api.put(`/api/chat/${chatId}/read`, {})
      .then(() => fetchUnreadCount())
      .catch(() => {});
  };
  // Seen: chatId -> { userId -> time (ms) they last read the chat }, from the
  // server's "messages_read" event. Typing: chatId -> { userId -> { name, until } }.
  const [readState, setReadState] = useState({});
  const [typingState, setTypingState] = useState({});
  const typingSentRef = useRef({ chatId: null, at: 0, timer: null });
  const [, setTick] = useState(0);   // re-render so stale "typing…" disappears

  // A message from the other person, arriving while their chat is open and
  // the tab is visible, is read right away. Coming back to the tab reads it too.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && selectedChatRef.current) {
        markChatRead(selectedChatRef.current._id);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []); // eslint-disable-line

  // Typing and "seen" events from the server.
  useEffect(() => {
    const me = String(user?._id || user?.id || '');
    const onTyping = ({ chatId, userId, name, isTyping } = {}) => {
      if (!chatId || !userId || String(userId) === me) return;
      setTypingState(prev => {
        const forChat = { ...(prev[chatId] || {}) };
        if (isTyping === false) delete forChat[userId];
        else forChat[userId] = { name: name || '', until: Date.now() + 6000 };
        return { ...prev, [chatId]: forChat };
      });
    };
    const onRead = ({ chatId, userId, readAt } = {}) => {
      if (!chatId || !userId || String(userId) === me) return;
      const at = readAt ? new Date(readAt).getTime() : Date.now();
      setReadState(prev => ({ ...prev, [chatId]: { ...(prev[chatId] || {}), [userId]: at } }));
    };
    socket.on('typing', onTyping);
    socket.on('messages_read', onRead);
    // Drop "typing…" that was never stopped (closed tab, lost connection).
    const sweep = setInterval(() => setTick(n => n + 1), 2000);
    return () => { socket.off('typing', onTyping); socket.off('messages_read', onRead); clearInterval(sweep); };
  }, [user]);

  // Tell the other side we're typing: at most every 2s, and "stopped" after
  // 3s without a key, on send, or on leaving the chat.
  const sendTyping = (isTyping) => {
    const st = typingSentRef.current;
    const chatId = isTyping ? selectedChatRef.current?._id : st.chatId;
    if (!chatId) return;
    clearTimeout(st.timer);
    if (!isTyping) {
      if (st.at) socket.emit('typing', { chatId, isTyping: false });
      typingSentRef.current = { chatId: null, at: 0, timer: null };
      return;
    }
    if (st.chatId !== chatId || Date.now() - st.at > 2000) {
      socket.emit('typing', { chatId, isTyping: true });
      st.chatId = chatId; st.at = Date.now();
    }
    st.timer = setTimeout(() => sendTyping(false), 3000);
  };
  useEffect(() => () => sendTyping(false), [selectedChat?._id]); // eslint-disable-line

  // Who is typing in a chat right now (names), not counting stale entries.
  const typingIn = (chatId) => Object.values(typingState[chatId] || {})
    .filter(t => t.until > Date.now()).map(t => t.name);

  // Keep the newest line in view when the typing bubble shows up, if the
  // reader is already at the bottom.
  const openTyping = selectedChat ? typingIn(selectedChat._id).length : 0;
  useEffect(() => {
    const el = messagesAreaRef.current;
    if (openTyping && el && el.scrollHeight - el.scrollTop - el.clientHeight < 120) el.scrollTop = el.scrollHeight;
  }, [openTyping]);

  // ✓ sent, ✓✓ (blue) once everyone else in the chat has read it — from the
  // message's own readBy list or a later "messages_read" event.
  const isReadByAll = (msg, chat) => {
    if (!chat?.participants) return false;
    const me = String(user?._id || user?.id || '');
    const others = chat.participants.map(p => String(p?._id ?? p)).filter(id => id && id !== me);
    if (others.length === 0) return false;
    const readers = new Set((msg.readBy || []).map(r => String(r?._id ?? r?.user ?? r)));
    const sent = new Date(msg.createdAt).getTime() || 0;
    const seen = readState[chat._id] || {};
    return others.every(id => readers.has(id) || (seen[id] && seen[id] >= sent));
  };

  // Listen for incoming messages
  useEffect(() => {
    const handleReceiveMessage = (message) => {
      const senderId = message.sender?._id || message.sender;
      const currentUserId = user?._id || user?.id;
      const currentSelectedChat = selectedChatRef.current; // use ref — never stale

      // Play sound if message is from someone else
      if (currentUserId && senderId && String(senderId) !== String(currentUserId)) {
        playNotificationSound();
      }

      // A message ends its sender's "typing…".
      if (senderId) {
        setTypingState(prev => {
          if (!prev[message.chatId]?.[senderId]) return prev;
          const forChat = { ...prev[message.chatId] }; delete forChat[senderId];
          return { ...prev, [message.chatId]: forChat };
        });
      }

      // If message belongs to the open chat, append it
      if (currentSelectedChat && message.chatId === currentSelectedChat._id) {
        // The user is looking at this chat: it's read now, so neither the
        // badge nor the notification count should go up.
        if (String(senderId) !== String(currentUserId) && document.visibilityState === 'visible') {
          markChatRead(message.chatId);
        }
        setMessages((prev) => {
          const existingIndex = prev.findIndex(msg =>
            msg._id === message._id ||
            (msg.isOptimistic && msg.sender._id === message.sender._id && msg.content === message.content)
          );
          if (existingIndex >= 0) {
            const updated = [...prev];
            updated[existingIndex] = message;
            return updated;
          }
          return [...prev, message];
        });
        scrollToBottom();
      }

      // Update chat list — bubble to top (WhatsApp style)
      setChats((prevChats) => {
        const list = Array.isArray(prevChats) ? prevChats : [];
        const isFromOther = currentUserId && senderId && String(senderId) !== String(currentUserId);
        const exists = list.some(c => c._id === message.chatId);

        let updated;
        if (exists) {
          updated = list.map(chat => {
            if (chat._id !== message.chatId) return chat;
            const isOpen = currentSelectedChat && currentSelectedChat._id === chat._id;
            const newUnread = isFromOther && !isOpen ? (chat.unreadCount || 0) + 1 : (chat.unreadCount || 0);
            return { ...chat, lastMessage: message, updatedAt: new Date(), unreadCount: newUnread };
          });
        } else {
          // New chat not yet in list — add a stub and re-fetch to get full details
          const stub = {
            _id: message.chatId,
            lastMessage: message,
            updatedAt: new Date(),
            unreadCount: isFromOther ? 1 : 0
          };
          updated = [stub, ...list];
          // Refresh full chat list in background to fill in name/avatar
          api.get('/api/chat').then(res => {
            const fresh = Array.isArray(res.data) ? res.data : [];
            setChats(fresh.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)));
          }).catch(() => {});
        }

        return updated.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
      });
    };

    socket.on('receive_message', handleReceiveMessage);
    return () => socket.off('receive_message', handleReceiveMessage);
  }, [user, isMuted]); // removed selectedChat — using ref instead to avoid stale closures

  // Fetch messages when chat is selected
  // Load messages ONLY when the user actually opens a different chat. Keying on
  // selectedChat._id (not the object) means harmless re-renders of the same
  // conversation — a presence poll refreshing participants, say — never clear
  // the thread or show the loading state while the user is reading it. New
  // messages for the open chat arrive over the socket, so there is nothing to
  // re-fetch anyway.
  useEffect(() => {
    if (selectedChat?._id) {
      fetchMessages(selectedChat._id);
    }
  }, [selectedChat?._id]); // eslint-disable-line

  // When no chat is selected, clear messages to show the "Select a chat" empty state
  useEffect(() => {
    if (!selectedChat) {
      setMessages([]);
      setLoadingMessages(false);
      setNewMessage('');
    }
  }, [selectedChat]);

  const fetchMessages = async (chatId) => {
    // A thread opened before shows straight away; only a never-opened one shows
    // the loading state. Either way the fresh copy is fetched.
    const cached = cacheFor(cacheUid).messages.get(chatId);
    setMessages(cached || []);
    setLoadingMessages(!cached);
    if (cached) scrollToBottom();

    // Mark read in parallel: it used to be awaited first, so every chat waited
    // for a write and a badge refresh before its messages even started loading.
    markChatRead(chatId);

    const stillOpen = () => selectedChatRef.current?._id === chatId;
    try {
      const response = await api.get(`/api/chat/${chatId}/messages`);
      if (!stillOpen()) return;            // user already switched to another chat
      const validMessages = (response.data || []).filter(msg => msg && msg.content);
      setMessages(validMessages);
      rememberThread(cacheUid, chatId, validMessages);
      scrollToBottom(); // opening a chat: keep the newest message in view (no animation)
    } catch {
      if (stillOpen() && !cached) setMessages([]);
    } finally {
      if (stillOpen()) setLoadingMessages(false);
    }
  };

  // Keep the remembered copy of the open thread current as messages are sent
  // and received, so the next visit starts from the latest state.
  useEffect(() => {
    const id = selectedChatRef.current?._id;
    if (id && !loadingMessages && messages.length) rememberThread(cacheUid, id, messages);
  }, [messages]); // eslint-disable-line

  // Standard chat: newest message is at the BOTTOM. Jump straight to the bottom
  // with NO animation (so opening a chat lands on the latest message without
  // visibly scrolling through the history).
  const scrollToBottom = () => {
    const toBottom = () => {
      const el = messagesAreaRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    };
    toBottom();
    requestAnimationFrame(toBottom); // after layout paints (messages/images sized)
    setTimeout(toBottom, 60);        // final settle
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!newMessage.trim() || !selectedChat) return;
    // In club chats, only chessnexus.in links are allowed — tell the user instead
    // of silently doing nothing.
    if (containsBlockedLink(newMessage, selectedChat)) {
      alert(tr('Only chessnexus.in links are allowed in club chats.'));
      return;
    }

    const messageContent = newMessage.trim();
    sendTyping(false);
    
    // Optimistically add message to UI immediately
    const optimisticMessage = {
      _id: `temp-${Date.now()}`, // Temporary ID
      chatId: selectedChat._id,
      sender: {
        _id: user._id || user.id,
        username: user.username,
        displayName: user.displayName || user.username
      }, // Match the structure of real messages
      content: messageContent,
      createdAt: new Date(),
      isOptimistic: true // Flag to identify optimistic messages
    };
    
    setMessages((prev) => [...prev, optimisticMessage]);
    setNewMessage('');
    if (messageInputRef.current) messageInputRef.current.style.height = 'auto'; // reset grown textarea
    scrollToBottom();

    // Immediately bubble this chat to the top of the list (sender side)
    const now = new Date();
    setChats(prev => {
      const updated = prev.map(c =>
        c._id === selectedChat._id
          ? { ...c, lastMessage: optimisticMessage, updatedAt: now }
          : c
      );
      return updated.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    });

    try {
      const response = await api.post(`/api/chat/${selectedChat._id}/messages`, {
        content: messageContent
      });
      
      // Replace optimistic message with real message from server
      setMessages((prev) => 
        prev.map(msg => 
          msg.isOptimistic && msg.content === messageContent && 
          String(msg.sender._id) === String(user._id || user.id) ? response.data : msg
        )
      );
    } catch {
      // Remove optimistic message on error
      setMessages((prev) => 
        prev.filter(msg => !(msg.isOptimistic && msg.content === messageContent && 
                           String(msg.sender._id) === String(user._id || user.id)))
      );
      // Optionally restore the input
      setNewMessage(messageContent);
    }
  };

  const handleSearchUsers = async (query) => {
    setSearchQuery(query);
    if (query.length < 2) {
      setSearchResults([]);
      return;
    }

    try {
      const response = await api.get(`/api/chat/users/search?query=${query}`);
      setSearchResults(Array.isArray(response.data) ? response.data : []);
    } catch {
      setSearchResults([]);
    }
  };

  const startIndividualChat = async (targetUserId) => {
    try {
      const response = await api.post(`/api/chat/start`, { userId: targetUserId });
      const chat = response.data;
      
      // Check if chat already exists in list
      const existingChat = chats.find(c => c._id === chat._id);
      if (!existingChat) {
        setChats([chat, ...chats]);
      }
      
      setSelectedChat(chat);
      setShowNewChatModal(false);
      setSearchQuery('');
      setSearchResults([]);
      
      // Fetch the chat list again to ensure we have all chats
      fetchChats();
    } catch (error) {
      alert('Failed to start chat: ' + (error.response?.data?.message || error.message));
    }
  };

  const createGroupChat = async () => {
    if (!groupName || groupParticipants.length === 0) return;

    try {
      const response = await api.post(`/api/chat/group`, {
        name: groupName,
        participantIds: groupParticipants.map(u => u._id)
      });
      
      const chat = response.data;
      setChats([chat, ...chats]);
      setSelectedChat(chat);
      setShowGroupModal(false);
      setGroupName('');
      setGroupParticipants([]);
      setSearchQuery('');
      setSearchResults([]);
    } catch {
      /* request failed: keep the current state */
    }
  };

  const toggleGroupParticipant = (user) => {
    if (groupParticipants.find(p => p._id === user._id)) {
      setGroupParticipants(groupParticipants.filter(p => p._id !== user._id));
    } else {
      setGroupParticipants([...groupParticipants, user]);
    }
  };

  const handleAddUserToGroup = async (targetUser) => {
    if (!selectedChat || selectedChat.type !== 'group') return;

    try {
      const response = await api.put(`/api/chat/${selectedChat._id}/add-user`, {
        userId: targetUser._id
      });
      
      const updatedChat = response.data;
      
      // Update chats list
      setChats(chats.map(c => c._id === updatedChat._id ? updatedChat : c));
      setSelectedChat(updatedChat);
      
      setShowAddUserModal(false);
      setSearchQuery('');
      setSearchResults([]);
    } catch {
      /* request failed: keep the current state */
    }
  };
  
  const handleRemoveUserFromGroup = async (targetUserId) => {
    if (!selectedChat || selectedChat.type !== 'group') return;
    
    // Don't allow removing self if admin (unless we want that)
    if (String(targetUserId) === String(user._id || user.id)) {
      alert(tr("You cannot remove yourself from the group."));
      return;
    }

    try {
      const response = await api.put(`/api/chat/${selectedChat._id}/remove-user`, {
        userId: targetUserId
      });
      
      const updatedChat = response.data;
      
      setChats(chats.map(c => c._id === updatedChat._id ? updatedChat : c));
      setSelectedChat(updatedChat);
    } catch {
      /* request failed: keep the current state */
    }
  };

  const getChatName = (chat) => {
    if (chat.type === 'group') return chat.name;
    // For individual, find the other participant
    if (!user || !chat.participants) return 'Unknown';
    const userId = user._id || user.id;
    const other = chat.participants.find(p => String(p._id) !== String(userId));
    return other ? (other.role === 'admin' ? 'chessnexus' : (other.displayName || other.username)) : 'Unknown';
  };

  // The other participant of a 1:1 chat (null for groups).
  const getOtherParticipant = (chat) => {
    if (!chat || chat.type === 'group' || !user || !Array.isArray(chat.participants)) return null;
    const userId = user._id || user.id;
    return chat.participants.find(p => String(p._id) !== String(userId)) || null;
  };

  // Online = lastActivity within 5 min — the app-wide presence convention
  // (same cutoff used by friends-online / coach-students-online).
  const ONLINE_WINDOW_MS = 5 * 60 * 1000;
  const isOnline = (participant) => {
    if (!participant || !participant.lastActivity) return false;
    return Date.now() - new Date(participant.lastActivity).getTime() < ONLINE_WINDOW_MS;
  };

  const getSenderName = (sender) => {
    if (!sender) return 'Unknown';
    if (sender.role === 'admin') return 'chessnexus';
    return sender.displayName || sender.username;
  };

  const isSender = (msg) => {
    if (!user || !msg.sender) return false;
    const senderId = msg.sender._id || msg.sender;
    const userId = user._id || user.id;
    return String(senderId) === String(userId);
  };


  const nameOf = (u) => (u.role === 'admin' ? 'chessnexus' : <PlayerName displayName={u.displayName} username={u.username} />);
  const myId = String(user?._id || user?.id);

  // A chat's picture: the other person's avatar (with an online dot), or a
  // group badge. A plain function (not a component) so avatars aren't
  // remounted on every render.
  const chatAva = (chat, size = 'md') => {
    const other = getOtherParticipant(chat);
    return (
      <span className={`chx-ava chx-ava--${size}`}>
        {chat.type === 'group' || !other
          ? <span className="chx-ava-group" aria-hidden="true">👥</span>
          : <UserAvatar user={other} size={size === 'lg' ? 44 : 42} />}
        {isOnline(other) && <span className="chx-ava-dot" title={tr("Online")} />}
      </span>
    );
  };
  const senderKey = (m) => String(m?.sender?._id ?? m?.sender ?? '');

  const visibleChats = sortChats(chats).filter(chat => {
    // Non-admins see everything (their inbox isn't cluttered by welcomes).
    if (!isAdmin) return true;
    // Admins: split welcome-only threads from real conversations.
    return chatTab === 'welcomes' ? chat.isWelcome : !chat.isWelcome;
  });

  return (
    <div className={`chx${selectedChat ? ' is-viewing-chat' : ''}`}>
      {/* ── Conversation list ── */}
      <aside className="chx-side" aria-label={tr("Chats")}>
        <div className="chx-side-head">
          <h1 className="chx-title">{tr("Chats")}{chats.length > 0 && <span className="chx-count">{chats.length}</span>}</h1>
          <div className="chx-tools">
            <button
              type="button"
              onClick={() => setIsMuted(!isMuted)}
              className="ui-btn ui-btn-ghost ui-btn-sm ui-btn-icon"
              title={isMuted ? tr("Unmute") : tr("Mute")}
              aria-label={isMuted ? tr("Unmute") : tr("Mute")}
              aria-pressed={isMuted}
            >
              {isMuted ? '🔇' : '🔊'}
            </button>
            <button type="button" onClick={() => setShowNewChatModal(true)} className="ui-btn ui-btn-primary ui-btn-sm">{tr("+ New")}</button>
            <button type="button" onClick={() => setShowGroupModal(true)} className="ui-btn ui-btn-secondary ui-btn-sm" title={tr("Create Group Chat")}>{tr("Group")}</button>
          </div>
        </div>

        {isAdmin && (() => {
          const welcomeCount = chats.filter(c => c.isWelcome).length;
          return (
            <div className="chx-tabs" role="group" aria-label={tr("Inbox")}>
              <button type="button" className="chx-tab" aria-pressed={chatTab === 'conversations'} onClick={() => setChatTab('conversations')}>
                {tr("Conversations")}
              </button>
              <button type="button" className="chx-tab" aria-pressed={chatTab === 'welcomes'} onClick={() => setChatTab('welcomes')}>
                {tr("Welcomes")}{welcomeCount > 0 ? ` (${welcomeCount})` : ''}
              </button>
            </div>
          );
        })()}

        <ul className="chx-list" ref={chatListRef}>
          {visibleChats.length === 0 && (
            <li><p className="chx-list-empty">{chatsLoaded ? tr("No chats yet. Tap “+ New” to message someone.") : tr("Loading chats…")}</p></li>
          )}
          {visibleChats.map(chat => {
            const isOpen = selectedChat?._id === chat._id;
            const unread = (chat.unreadCount || 0) > 0 && !isOpen;
            const name = getChatName(chat);
            return (
              <li key={chat._id}>
                <button
                  type="button"
                  className={`chx-item${unread ? ' is-unread' : ''}`}
                  aria-current={isOpen ? 'true' : undefined}
                  onClick={() => {
                    // Preserve scroll position of the chat list so items do not jump/hide
                    const scrollTop = chatListRef.current?.scrollTop;
                    setSelectedChat(chat);
                    setTimeout(() => {
                      if (chatListRef.current && typeof scrollTop === 'number') chatListRef.current.scrollTop = scrollTop;
                    }, 0);
                  }}
                >
                  {chatAva(chat)}
                  <span className="chx-item-body">
                    <span className="chx-item-row">
                      <span className="chx-item-name" title={name}>{name}</span>
                      <span className="chx-item-time">{fmtListTime(chat.lastMessage?.createdAt || chat.updatedAt)}</span>
                    </span>
                    <span className="chx-item-row">
                      {typingIn(chat._id).length > 0 ? (
                        <span className="chx-item-preview is-typing">{tr("typing…")}</span>
                      ) : (
                      <span className="chx-item-preview" title={chat.lastMessage ? (chat.lastMessage.content || '') : tr('No messages yet')}>
                        {chat.lastMessage ? (
                          <>
                            {String(chat.lastMessage.sender?._id ?? chat.lastMessage.sender ?? '') === myId ? tr('You: ') : ''}
                            {chat.lastMessage.content}
                          </>
                        ) : tr('No messages yet')}
                      </span>
                      )}
                      {unread && <span className="chx-unread">{chat.unreadCount}</span>}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      {/* ── Thread ── */}
      <section className="chx-main" aria-label={selectedChat ? getChatName(selectedChat) : tr("Messages")}>
        <div className="chx-head">
          <div className="chx-head-who">
            {/* Phones only: back to the chat list (WhatsApp-style). */}
            {selectedChat && (
              <button
                type="button"
                className="ui-btn ui-btn-ghost ui-btn-sm ui-btn-icon chx-back"
                onClick={() => setSelectedChat(null)}
                title={tr("Back to chats")}
                aria-label={tr("Back to chats")}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
              </button>
            )}
            {selectedChat && chatAva(selectedChat, 'lg')}
            {/* The person's name opens their profile. Groups and the ChessNexus
                admin account are NOT linked: a group has no single profile, and
                the system account is not a player anyone can visit. */}
            {(() => {
              if (!selectedChat) return <h2 className="chx-head-name is-placeholder">{tr("Select a chat")}</h2>;
              const other = getOtherParticipant(selectedChat);
              const linkable = selectedChat.type !== 'group' && other && other.role !== 'admin';
              const typers = typingIn(selectedChat._id);
              const status = typers.length > 0
                ? (selectedChat.type === 'group' && typers[0]
                  ? tr("{name} is typing…", { name: typers[0] })
                  : tr("typing…"))
                : selectedChat.type === 'group'
                  ? tr("{n} members", { n: selectedChat.participants?.length || 0 })
                  : isOnline(other) ? tr("Online") : tr("Offline");
              return (
                <div className="chx-head-text">
                  <h2 className="chx-head-name">
                    {linkable ? <PlayerName user={other} userId={other._id} linkToProfile /> : getChatName(selectedChat)}
                  </h2>
                  <span className={`chx-head-status${typers.length > 0 ? ' is-typing' : isOnline(other) ? ' is-online' : ''}`}>{status}</span>
                </div>
              );
            })()}
          </div>
          {selectedChat && selectedChat.type === 'group' && (
            <div className="chx-head-tools">
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => setShowParticipantsModal(true)}>
                {tr("Participants (")}{selectedChat.participants?.length || 0})
              </button>
              <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={() => setShowAddUserModal(true)}>
                {tr("+ User")}
              </button>
            </div>
          )}
        </div>

        <div className="chx-messages" ref={messagesAreaRef} aria-live="polite">
          <div className="chx-thread">
            {loadingMessages ? (
              <div className="chx-state" role="status"><span className="ui-spinner" />{tr("Loading messages...")}</div>
            ) : !selectedChat ? (
              <div className="chx-state">
                <span className="chx-state-icon" aria-hidden>💬</span>
                <strong className="chx-state-title">{tr("Your messages")}</strong>
                {tr("Pick a conversation, or start a new one.")}
                <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={() => setShowNewChatModal(true)}>{tr("+ New chat")}</button>
              </div>
            ) : messages.length === 0 ? (
              <div className="chx-state">
                <span className="chx-state-icon" aria-hidden>👋</span>
                {tr("No messages yet. Start the conversation!")}
              </div>
            ) : (
              // Standard chat order: oldest at top, newest at the bottom.
              messages.map((msg, index) => {
                const mine = isSender(msg);
                // A run of messages from one person shows their picture and
                // name once, at the start.
                const first = index === 0 || senderKey(messages[index - 1]) !== senderKey(msg);
                return (
                  <div key={msg._id || index} className={`chx-row${mine ? ' is-mine' : ''}${first ? ' is-first' : ''}`}>
                  {!mine && (
                    <span className="chx-row-ava" aria-hidden="true">
                      {first && msg.sender?._id && <UserAvatar user={msg.sender} size={30} />}
                    </span>
                  )}
                  <div className={`chx-msg${mine ? ' is-mine' : ''}${msg.isOptimistic ? ' is-pending' : ''}`}>
                    {/* Sender name opens their profile (most useful in a group).
                        The admin account stays plain text. */}
                    {!mine && first && (
                      <span className="chx-msg-from">
                        {msg.sender?.role === 'admin' || !msg.sender?._id
                          ? getSenderName(msg.sender)
                          : <PlayerName user={msg.sender} userId={msg.sender._id} linkToProfile />}
                      </span>
                    )}
                    <p className="chx-msg-text">{linkify(msg.content)}</p>
                    <span className="chx-msg-time">
                      {fmtMsgTime(msg.createdAt)}
                      {mine && (() => {
                        const state = msg.isOptimistic ? 'pending' : isReadByAll(msg, selectedChat) ? 'read' : 'sent';
                        const label = { pending: tr("Sending"), sent: tr("Sent"), read: tr("Read") }[state];
                        return (
                          <span className={`chx-tick is-${state}`} title={label} aria-label={label} role="img">
                            {state === 'pending'
                              ? <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M8 4.5V8l2.2 1.4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
                              : <svg viewBox="0 0 20 16" aria-hidden="true"><path d="m1.5 8.5 3.5 3.5 7-8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />{state === 'read' && <path d="m8 12 7-8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />}</svg>}
                          </span>
                        );
                      })()}
                    </span>
                  </div>
                  </div>
                );
              })
            )}
            {selectedChat && typingIn(selectedChat._id).length > 0 && (
              <div className="chx-row is-first chx-typing-row" aria-live="polite">
                <span className="chx-row-ava" aria-hidden="true" />
                <div className="chx-msg chx-typing" title={tr("typing…")}>
                  <span className="chx-sr">{tr("typing…")}</span>
                  <span className="chx-dots" aria-hidden="true"><i /><i /><i /></span>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Always rendered; disabled until a chat is selected */}
        <form className="chx-composer" onSubmit={handleSendMessage}>
          <textarea
            ref={messageInputRef}
            className="ui-textarea"
            aria-label={tr("Message")}
            placeholder={selectedChat ? tr('Type a message…') : tr('Select a chat to start messaging')}
            title={tr('Enter sends · Shift+Enter for a new line')}
            value={newMessage}
            onChange={(e) => {
              setNewMessage(e.target.value);
              sendTyping(e.target.value.trim().length > 0);
              // Auto-grow to fit content (CSS caps it at max-height, then scrolls).
              e.target.style.height = 'auto';
              e.target.style.height = `${e.target.scrollHeight}px`;
            }}
            onKeyDown={(e) => {
              // Enter sends; Shift+Enter inserts a new line (standard chat behaviour).
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSendMessage(e);
              }
            }}
            rows={1}
            disabled={!selectedChat}
          />
          <button type="submit" className="ui-btn ui-btn-primary chx-send" disabled={!selectedChat || !newMessage.trim()}
                  title={tr("Send")} aria-label={tr("Send")}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 2 11 13" /><path d="M22 2 15 22l-4-9-9-4 20-7Z" /></svg>
            <span className="chx-send-l">{tr("Send")}</span>
          </button>
        </form>
      </section>

      {/* New chat */}
      {showNewChatModal && (
        <Dialog id="chx-new-title" title={tr("New Chat")} onClose={() => setShowNewChatModal(false)}>
          <input
            type="search"
            className="ui-input"
            placeholder={tr("Search users...")}
            aria-label={tr("Search users...")}
            value={searchQuery}
            onChange={(e) => handleSearchUsers(e.target.value)}
            autoFocus
          />
          <ul className="chx-users">
            {searchResults.map(u => (
              <li key={u._id}>
                <button type="button" className="chx-user" onClick={() => startIndividualChat(u._id)}>
                  {nameOf(u)}
                  <span className="chx-user-note" aria-hidden>→</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="chx-modal-actions">
            <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setShowNewChatModal(false)}>{tr("Cancel")}</button>
          </div>
        </Dialog>
      )}

      {/* Add user to group */}
      {showAddUserModal && (
        <Dialog id="chx-add-title" title={tr("Add User to Group")} onClose={() => setShowAddUserModal(false)}>
          <input
            type="search"
            className="ui-input"
            placeholder={tr("Search users to add...")}
            aria-label={tr("Search users to add...")}
            value={searchQuery}
            onChange={(e) => handleSearchUsers(e.target.value)}
            autoFocus
          />
          <ul className="chx-users">
            {searchResults.map(u => {
              const isAlreadyInGroup = selectedChat.participants.some(p => p._id === u._id);
              return (
                <li key={u._id}>
                  <button type="button" className="chx-user" disabled={isAlreadyInGroup} onClick={() => handleAddUserToGroup(u)}>
                    {nameOf(u)}
                    {isAlreadyInGroup && <span className="chx-user-note">{tr("(Joined)")}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="chx-modal-actions">
            <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setShowAddUserModal(false)}>{tr("Cancel")}</button>
          </div>
        </Dialog>
      )}

      {/* Create group */}
      {showGroupModal && (
        <Dialog id="chx-group-title" title={tr("Create Group Chat")} onClose={() => setShowGroupModal(false)}>
          <input
            type="text"
            className="ui-input"
            placeholder={tr("Group Name")}
            aria-label={tr("Group Name")}
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            autoFocus
          />
          <input
            type="search"
            className="ui-input"
            placeholder={tr("Search users to add...")}
            aria-label={tr("Search users to add...")}
            value={searchQuery}
            onChange={(e) => handleSearchUsers(e.target.value)}
          />
          {groupParticipants.length > 0 && (
            <p className="chx-picked">
              <strong>{tr("Selected:")}</strong> {groupParticipants.map(p => p.displayName || p.username).join(', ')}
            </p>
          )}
          <ul className="chx-users">
            {searchResults.map(u => {
              const picked = !!groupParticipants.find(p => p._id === u._id);
              return (
                <li key={u._id} className="chx-user">
                  <span>{nameOf(u)}</span>
                  <button
                    type="button"
                    className={`ui-btn ui-btn-sm ${picked ? 'ui-btn-danger' : 'ui-btn-primary'}`}
                    onClick={() => toggleGroupParticipant(u)}
                  >
                    {picked ? tr('Remove') : tr('Add')}
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="chx-modal-actions">
            <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setShowGroupModal(false)}>{tr("Cancel")}</button>
            <button type="button" className="ui-btn ui-btn-primary" onClick={createGroupChat} disabled={!groupName || groupParticipants.length === 0}>
              {tr("Create Group")}
            </button>
          </div>
        </Dialog>
      )}

      {/* Group members */}
      {showParticipantsModal && selectedChat && (
        <Dialog id="chx-members-title" title={tr("Group Participants")} onClose={() => setShowParticipantsModal(false)}>
          <ul className="chx-users">
            {selectedChat.participants?.map(p => (
              <li key={p._id} className="chx-user">
                <span>{nameOf(p)} {String(p._id) === myId ? tr('(You)') : ''}</span>
                {user?.role === 'admin' && String(p._id) !== myId && (
                  <button type="button" className="ui-btn ui-btn-danger ui-btn-sm" onClick={() => handleRemoveUserFromGroup(p._id)}>
                    {tr("Remove")}
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="chx-modal-actions">
            <button type="button" className="ui-btn ui-btn-secondary" onClick={() => setShowParticipantsModal(false)}>{tr("Close")}</button>
          </div>
        </Dialog>
      )}
    </div>
  );
};

export default Chat;
