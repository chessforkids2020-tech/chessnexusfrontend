import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api';
import { t as tr } from '../i18n/LanguageContext';
import '../css/choose-topic.css';

export default function ChooseTopicDemo() {
  const [selectedTopic, setSelectedTopic] = useState(null);
  const [showTimeModal, setShowTimeModal] = useState(false);
  const [selectedTime, setSelectedTime] = useState(5);
  const [topics, setTopics] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    const fetchTopics = async () => {
      try {
        const response = await api.get('/api/public/racer/topics');
        setTopics(response.data);
      } catch {
        // Keep empty array if error
      } finally {
        setLoading(false);
      }
    };

    fetchTopics();
  }, []);

  const handleTopicClick = (topic) => {
    setSelectedTopic(topic);
    setShowTimeModal(true);
  };

  const handleTimeSelect = (time) => {
    setSelectedTime(time);
  };

  const handleStartRace = () => {
    // Navigate to timed race with selected topic and time
    navigate(`/timed-race?topic=${selectedTopic.id}&time=${selectedTime}`);
  };

  const handleCloseModal = () => {
    setShowTimeModal(false);
    setSelectedTopic(null);
    setSelectedTime(5);
  };

  const timeOptions = [
    { value: 1, label: tr('1 minute') },
    { value: 3, label: tr('3 minutes') },
    { value: 5, label: tr('5 minutes') },
    { value: 10, label: tr('10 minutes') },
    { value: 15, label: tr('15 minutes') },
    { value: 20, label: tr('20 minutes') },
  ];

  // Close the time picker with Escape.
  useEffect(() => {
    if (!showTimeModal) return;
    const onKey = (e) => { if (e.key === 'Escape') handleCloseModal(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showTimeModal]);

  return (
    <div className="ui-page ct-page">
      <div className="ct-wrap">
        <header className="ct-head">
          <h1 className="ct-title">{tr("Choose Your Topic")}</h1>
          <p className="ct-sub">{tr("Select a chess topic to focus your timed race practice")}</p>
        </header>

        {loading ? (
          <div className="ui-card ct-state">
            <div className="ct-state-icon" aria-hidden="true">⏳</div>
            <h2 className="ct-state-title">{tr("Loading Topics")}</h2>
            <p className="ct-state-text">{tr("Fetching available puzzle topics...")}</p>
          </div>
        ) : topics.length === 0 ? (
          <div className="ui-card ct-state">
            <div className="ct-state-icon" aria-hidden="true">🔍</div>
            <h2 className="ct-state-title">{tr("No Topics Available")}</h2>
            <p className="ct-state-text">{tr("No puzzle topics found in the database.")}</p>
          </div>
        ) : (
          <div className="ct-grid">
            {topics.map((topic) => (
              <button
                key={topic.id}
                type="button"
                className="ui-card ct-card"
                onClick={() => handleTopicClick(topic)}
              >
                <span className="ct-card-icon" aria-hidden="true">{topic.icon}</span>
                <span className="ct-card-title">{topic.title}</span>
                <span className="ct-card-desc">{topic.description}</span>
                <span className="ct-card-meta">
                  <span className="ct-chip" data-level={topic.difficulty === 'All Levels' ? 'all' : (topic.difficulty || 'all').toLowerCase()}>
                    {topic.difficulty}
                  </span>
                  <span className="ct-count">{topic.puzzles} {tr("puzzles")}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {showTimeModal && selectedTopic && (
        <div className="ct-overlay" onClick={handleCloseModal}>
          <div
            className="ui-card ct-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ct-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="ct-modal-title" className="ct-modal-title">
              {selectedTopic.icon} {selectedTopic.title}
            </h2>
            <p className="ct-modal-sub">{tr("Choose how long you want to race for")}</p>

            <div className="ct-times" role="radiogroup" aria-label={tr("Race length")}>
              {timeOptions.map((option) => {
                const isSelected = selectedTime === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    className="ct-time"
                    onClick={() => handleTimeSelect(option.value)}
                  >
                    <span className="ct-time-val">{option.value}</span>
                    <span className="ct-time-label">{option.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="ct-modal-actions">
              <button type="button" className="ui-btn ui-btn-secondary" onClick={handleCloseModal}>
                {tr("Cancel")}
              </button>
              <button type="button" className="ui-btn ui-btn-primary" onClick={handleStartRace}>
                {tr("Start")} {selectedTime} {tr("Minute Race")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
