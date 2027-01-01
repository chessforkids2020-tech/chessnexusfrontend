import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api from '../../api';
import { useAuth } from '../../contexts/AuthContext';
import { t as tr } from '../../i18n/LanguageContext';
import '../../css/arena-race.css';

export default function ArenaCreate() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const clubId = searchParams.get('clubId') || '';
  // Coach mode: a private race for the coach's own students only.
  // Academy mode: the roster is every student of every coach in the academy.
  // The two are mutually exclusive — academy wins if both are somehow set,
  // matching the backend, which checks academyWide before coachPrivate.
  const academyMode = searchParams.get('academy') === '1';
  const coachMode = !academyMode && searchParams.get('coach') === '1';
  const [linkToClub, setLinkToClub] = useState(Boolean(clubId));
  
  // Form state
  const [raceName, setRaceName] = useState('');
  const [selectedTopic, setSelectedTopic] = useState('');
  const [timeLimit, setTimeLimit] = useState(5);
  const [maxPlayers, setMaxPlayers] = useState(10);
  const [startMode, setStartMode] = useState('auto');
  const [startDelay, setStartDelay] = useState(5);
  
  // UI state
  const [topics, setTopics] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadingTopics, setLoadingTopics] = useState(true);
  const [error, setError] = useState('');

  // Fetch available topics on mount
  useEffect(() => {
    const fetchTopics = async () => {
      try {
        setLoadingTopics(true);
        const response = await api.get('/api/arena/topics');
        setTopics(response.data.topics || []);
        if (response.data.topics && response.data.topics.length > 0) {
          setSelectedTopic(response.data.topics[0].id);
        }
      } catch {
        setError(tr('Failed to load topics. Please refresh the page.'));
      } finally {
        setLoadingTopics(false);
      }
    };

    fetchTopics();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    
    if (!user) {
      setError(tr('Please log in to create a race'));
      return;
    }

    if (!selectedTopic) {
      setError(tr('Please select a topic'));
      return;
    }

    // Calculate planned start from delay (relative to now, no timezone conversion needed)
    const plannedStart = new Date(Date.now() + startDelay * 60 * 1000);

    setLoading(true);
    setError('');

    try {
      const response = await api.post('/api/arena/create', {
        raceName: raceName.trim() || tr("{v0}'s Race", { v0: user.displayName || user.username }),
        topic: selectedTopic,
        timeLimit,
        maxPlayers,
        startMode,
        plannedStartTime: plannedStart.toISOString(),
        ...(academyMode ? { academyWide: true } : {}),
        ...(coachMode ? { coachPrivate: true } : {}),
        ...(!coachMode && !academyMode && clubId && linkToClub ? { clubId } : {})
      });

      if (response.data.ok) {
        // Academy → back to the academy Activities page, where the results for
        // every academy event are collected. Coach → their live view. Everyone
        // else → the waiting room.
        navigate(academyMode
          ? '/academy/activities'
          : coachMode
            ? `/coach/arena/${response.data.roomId}`
            : `/arena/waiting/${response.data.roomId}`);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to create race');
    } finally {
      setLoading(false);
    }
  };

  if (!user) {
    return (
      <div className="ui-page arn-page">
        <div className="arn-wrap arn-wrap--narrow">
          <div className="ui-card arn-state">
            <div className="arn-state-icon" aria-hidden="true">🔒</div>
            <h2 className="arn-state-title">{tr("Login Required")}</h2>
            <p className="arn-state-text">{tr("Please log in to create an arena race")}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="ui-page arn-page">
      <div className="arn-wrap arn-wrap--narrow">
        <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm arn-back" onClick={() => navigate('/arena')}>
          {tr("← Back to Arena")}
        </button>

        <header className="arn-head">
          <h1 className="arn-title">🏁 {coachMode ? tr('Private Class Race') : tr('Create Arena Race')}</h1>
          <p className="arn-sub">
            {coachMode
              ? tr('Only your students can join. You get a live results view.')
              : tr('Set up your own puzzle race and challenge friends!')}
          </p>
        </header>

        <section className="ui-card arn-form-card">
          <form className="arn-form" onSubmit={handleCreate}>
            {error && <div className="ui-alert ui-alert-error" role="alert">❌ {error}</div>}

            <div className="ui-field">
              <label className="ui-label" htmlFor="arn-name">{tr("Race Name (Optional)")}</label>
              <input
                id="arn-name"
                type="text"
                className="ui-input"
                value={raceName}
                onChange={(e) => setRaceName(e.target.value)}
                placeholder={tr("{v0}'s Race", { v0: user.displayName || user.username })}
                maxLength={50}
              />
              <p className="ui-hint">{tr("Leave blank for default name")}</p>
            </div>

            <div className="ui-field">
              <label className="ui-label" htmlFor="arn-topic">{tr("Puzzle Topic *")}</label>
              {loadingTopics ? (
                <div className="ui-input arn-input-loading">{tr("Loading topics...")}</div>
              ) : (
                <select
                  id="arn-topic"
                  className="ui-select"
                  value={selectedTopic}
                  onChange={(e) => setSelectedTopic(e.target.value)}
                  required
                >
                  <option value="">{tr("Select a topic")}</option>
                  {topics.map((topic) => (
                    <option key={topic.id} value={topic.id}>
                      {topic.icon} {topic.title} ({topic.puzzleCount} {tr("puzzles)")}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {clubId && (
              <div className="ui-field">
                <span className="ui-label">{tr("Club Visibility")}</span>
                <label className="ui-check-row">
                  <input
                    type="checkbox"
                    className="ui-checkbox"
                    checked={linkToClub}
                    onChange={(e) => setLinkToClub(e.target.checked)}
                  />
                  <span>{tr("Show in this club's Featured Club Events")}</span>
                </label>
                <p className="ui-hint">{tr("Turn this off to create a private/outside-club race from this page.")}</p>
              </div>
            )}

            <div className="ui-field">
              <label className="ui-label" htmlFor="arn-time">{tr("Time Limit")}</label>
              <div className="arn-range">
                <input id="arn-time" type="range" className="arn-range-input" min="1" max="30"
                  value={timeLimit} onChange={(e) => setTimeLimit(parseInt(e.target.value))} />
                <span className="arn-range-val">{timeLimit} {tr("min")}</span>
              </div>
              <p className="ui-hint">{tr("Race duration (1-30 minutes)")}</p>
            </div>

            {/* Max Players — hidden for coach races (auto-sized to the roster) */}
            {!coachMode && (
              <div className="ui-field">
                <label className="ui-label" htmlFor="arn-max">{tr("Max Players")}</label>
                <div className="arn-range">
                  <input id="arn-max" type="range" className="arn-range-input" min="2" max="20"
                    value={maxPlayers} onChange={(e) => setMaxPlayers(parseInt(e.target.value))} />
                  <span className="arn-range-val">{maxPlayers}</span>
                </div>
                <p className="ui-hint">{tr("Maximum players allowed (2-20)")}</p>
              </div>
            )}
            {coachMode && (
              <div className="arn-note">
                {tr("🎓 All your accepted students will be able to join this race. No join code is shared — it's private to your class.")}
              </div>
            )}

            <div className="arn-form-row">
              <div className="ui-field">
                <label className="ui-label" htmlFor="arn-delay">{tr("Race Starts In *")}</label>
                <select id="arn-delay" className="ui-select" value={startDelay} onChange={(e) => setStartDelay(parseInt(e.target.value))}>
                  <option value={5}>{tr("⏱ In 5 minutes")}</option>
                  <option value={10}>{tr("⏱ In 10 minutes")}</option>
                  <option value={15}>{tr("⏱ In 15 minutes")}</option>
                  <option value={30}>{tr("⏱ In 30 minutes")}</option>
                  <option value={60}>{tr("⏱ In 1 hour")}</option>
                </select>
              </div>
              <div className="ui-field">
                <label className="ui-label" htmlFor="arn-mode">{tr("Start Mode")}</label>
                <select id="arn-mode" className="ui-select" value={startMode} onChange={(e) => setStartMode(e.target.value)}>
                  <option value="auto">{tr("Auto start at scheduled time")}</option>
                  <option value="manual">{tr("Manual start by host")}</option>
                </select>
              </div>
            </div>

            <div className="arn-scoring">
              <div className="arn-scoring-title">{tr("💰 Scoring System")}</div>
              <div className="arn-scoring-row"><span>{tr("Base Points per Puzzle:")}</span><strong>{tr("10 points")}</strong></div>
              <div className="arn-scoring-row"><span>{tr("Time Bonus Threshold:")}</span><strong>{tr("10 seconds")}</strong></div>
              <div className="arn-scoring-row"><span>{tr("Time Bonus Points:")}</span><strong>{tr("5 points")}</strong></div>
              <p className="arn-hint">{tr("Solve puzzles within 10 seconds to earn bonus points!")}</p>
            </div>

            <button type="submit" className="ui-btn ui-btn-primary ui-btn-lg ui-btn-block" disabled={loading || loadingTopics}>
              {loading ? tr('🔄 Creating Race...') : tr('🚀 Create Race')}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
