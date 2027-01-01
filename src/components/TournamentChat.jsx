import React, { useState, useEffect, useRef } from 'react';
import socket from '../socket-jwt';
import { useAuth } from '../contexts/AuthContext';
import api from '../api';
import PlayerName from './PlayerName';
import '../css/arena.css';
import { t as tr } from '../i18n/LanguageContext';

// hideHeader: the host already shows its own "Chat" title bar (arena live overlay);
// that small popup also gets a tighter input row.
export default function TournamentChat({ tournamentId, hideHeader = false }) {
  const compact = hideHeader;
  const [messages, setMessages] = useState([]);
  const [inputMessage, setInputMessage] = useState('');
  const messagesEndRef = useRef(null);
  const messagesContainerRef = useRef(null);
  const auth = useAuth();
  const currentUserId = auth?.user?.id || auth?.user?._id;

  const loadMessages = async () => {
    try {
      const response = await api.get(`/api/arenatournament/${tournamentId}/chat`);
      if (response.data?.messages) {
        // Merge API messages with any already received via socket (dedup by _id)
        setMessages(prev => {
          const apiMessages = response.data.messages;
          const apiIds = new Set(apiMessages.map(m => String(m._id)));
          // Keep any socket-received messages not yet in the API response
          const socketOnly = prev.filter(m => !apiIds.has(String(m._id)));
          return [...apiMessages, ...socketOnly].sort(
            (a, b) => new Date(a.timestamp) - new Date(b.timestamp)
          );
        });
      }
    } catch (err) {
      console.error('Error loading chat messages:', err);
    }
  };

  // Load persisted chat messages on mount
  useEffect(() => {
    loadMessages();
  }, [tournamentId]);

  useEffect(() => {
    
    const handleChatMessage = (chatMessage) => {
      setMessages(prev => {
        // Avoid duplicate messages
        if (prev.some(m => String(m._id) === String(chatMessage._id))) return prev;
        return [...prev, chatMessage];
      });
    };

    // Reload messages from API on socket reconnect to catch any missed during disconnection
    const handleReconnect = () => loadMessages();

    socket.on('arenaTournamentChatMessage', handleChatMessage);
    socket.on('connect', handleReconnect);

    return () => {
      socket.off('arenaTournamentChatMessage', handleChatMessage);
      socket.off('connect', handleReconnect);
    };
  }, [tournamentId]);

  useEffect(() => {
    if (messagesContainerRef.current) {
      messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
    }
  }, [messages]);

  const isGuest = auth?.user?.role === 'guest';

  const handleSendMessage = (e) => {
    e.preventDefault();
    if (!inputMessage.trim() || !socket.connected) return;
    socket.emit('sendArenaTournamentChatMessage', { tournamentId, message: inputMessage });
    setInputMessage('');
  };

  return (
    <div className="tc" data-compact={compact ? 'true' : undefined}>
      {!hideHeader && (
        <div className="tc-head">
          <span aria-hidden="true">💬</span>
          {tr("Tournament Chat")}
        </div>
      )}

      <div ref={messagesContainerRef} className="tc-list">
        {messages.length === 0 ? (
          <div className="tc-empty">{tr("No messages yet. Start the conversation!")}</div>
        ) : (
          messages.map((msg, idx) => (
            <div key={String(msg._id) || idx} className="tc-msg" data-me={String(msg.userId) === String(currentUserId) ? 'true' : undefined}>
              <span className="tc-who">
                {/* PlayerName adds the supporter ☕ / founder 👑 badge. It renders
                    nothing when both names are missing, so keep the old fallback. */}
                {(msg.displayName || msg.username)
                  ? <PlayerName displayName={msg.displayName} username={msg.username} userId={msg.userId} />
                  : 'Anonymous'}:
              </span>
              <span className="tc-text">{msg.message}</span>
            </div>
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      <form onSubmit={handleSendMessage} className="tc-form">
        {isGuest ? (
          <div className="tc-guest">🔒 <strong>{tr("Log in")}</strong> {tr("to send messages")}</div>
        ) : (
          <>
            <div className="tc-row">
              <input
                type="text"
                value={inputMessage}
                onChange={(e) => setInputMessage(e.target.value)}
                placeholder={tr("Type a message...")}
                maxLength={100}
                className="ui-input tc-input"
              />
              <button type="submit" disabled={!inputMessage.trim()} className="ui-btn ui-btn-primary tc-send">
                {tr("Send")}
              </button>
            </div>
            <div className="tc-count">{inputMessage.length}{tr("/100 characters")}</div>
          </>
        )}
      </form>
    </div>
  );
}
