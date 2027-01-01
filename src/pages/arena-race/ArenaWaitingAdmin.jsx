import React, { useState, useEffect } from 'react';
import PlayerName from '../../components/PlayerName';
import { useParams, useNavigate } from 'react-router-dom';
import '../../css/arena-race.css';
import api from '../../api';
import { getTopicTitle, useTopicTitles } from '../../utils/topicTitles';

const API = import.meta.env.VITE_API_URL;

export default function ArenaWaitingAdmin() {
  useTopicTitles(); // re-render once topic titles load
  const { roomId } = useParams();
  const navigate = useNavigate();
  const [roomData, setRoomData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchRoomData();
    // Refresh every 10 seconds
    const interval = setInterval(fetchRoomData, 10000);
    return () => clearInterval(interval);
  }, [roomId]);

  const fetchRoomData = async () => {
    try {
      const response = await api.get(`/api/admin/arena/waiting/${roomId}`);
      setRoomData(response.data);
      setLoading(false);
    } catch {
      setError('Failed to load room data');
      setLoading(false);
    }
  };

  const startRace = async () => {
    try {
      await api.post(`/api/admin/arena/start/${roomId}`, {});
      // Navigate to admin live view
      navigate(`/admin/arena/live/${roomId}`);
    } catch (err) {
      alert('Failed to start race: ' + (err?.response?.data?.error || err.message));
    }
  };

  if (loading) {
    return (
      <div className="ui-page arn-page arn-page--race">
        <div className="arn-wrap">
          <div className="ui-card arn-state">
            <div className="arn-spinner" aria-hidden="true" />
            <p className="arn-state-text">Loading waiting room...</p>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="ui-page arn-page arn-page--race">
        <div className="arn-wrap">
          <div className="ui-card arn-state arn-state--error" role="alert">{error}</div>
        </div>
      </div>
    );
  }

  const count = roomData.players.length;

  return (
    <div className="ui-page arn-page arn-page--race">
      <div className="arn-wrap">
        <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm arn-back" onClick={() => navigate('/admin/arena')}>← Back to Arena Admin</button>

        <header className="arn-head arn-head--center">
          <h1 className="arn-title">🏁 Race Waiting Room</h1>
          <span className="arn-code arn-code--big">{roomData.roomId}</span>
        </header>

        <div className="arn-stats arn-stats--four">
          <div className="arn-stat"><span className="arn-label">Topic</span><span className="arn-stat-val">{getTopicTitle(roomData.topic)}</span></div>
          <div className="arn-stat"><span className="arn-label">Time Limit</span><span className="arn-stat-val">{roomData.timeLimit} min</span></div>
          <div className="arn-stat"><span className="arn-label">Players</span><span className="arn-stat-val">{count}</span></div>
          <div className="arn-stat"><span className="arn-label">Status</span><span className="arn-stat-val arn-cap">{roomData.status}</span></div>
        </div>

        <section className="ui-card arn-players-card">
          <h2 className="arn-h2">👥 Joined Players ({count})</h2>
          {count === 0 ? (
            <div className="arn-empty">
              <strong>No players yet</strong>
              <span className="arn-empty-sub">Waiting for players to join...</span>
            </div>
          ) : (
            <div className="arn-admin-players">
              {roomData.players.map((player) => (
                <div key={player.username} className="arn-admin-player">
                  <span className="arn-avatar arn-avatar--lg" aria-hidden="true">
                    {(player.displayName || player.username || 'U').charAt(0).toUpperCase()}
                  </span>
                  <div className="arn-min">
                    <div className="arn-cell-name arn-truncate"><PlayerName displayName={player.displayName} username={player.username} /></div>
                    <div className="arn-cell-sub">📍 {player.country || 'Unknown'}</div>
                    <div className="arn-cell-sub">Joined: {new Date(player.joinedAt).toLocaleTimeString()}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="arn-admin-actions">
          {roomData.status === 'waiting' && count >= 2 && (
            <button type="button" className="ui-btn ui-btn-primary ui-btn-lg" onClick={startRace}>🚀 Start Race Now</button>
          )}
          {roomData.status === 'waiting' && count === 0 && (
            <div className="arn-note arn-note--center">
              <strong>Waiting for players</strong>
              <span>At least 2 players must join before starting</span>
            </div>
          )}
          {roomData.status === 'waiting' && count === 1 && (
            <div className="ui-alert ui-alert-error arn-alert" role="alert">
              ⚠️ Only 1 player joined — Arena Race can't run with one user. Need at least 2 players to start.
            </div>
          )}
          {roomData.status === 'active' && (
            <div className="arn-note arn-note--center">
              <strong>Race in Progress</strong>
              <span>The race has already started</span>
            </div>
          )}
          <button type="button" className="ui-btn ui-btn-secondary" onClick={fetchRoomData}>🔄 Refresh</button>
        </div>
      </div>
    </div>
  );
}
