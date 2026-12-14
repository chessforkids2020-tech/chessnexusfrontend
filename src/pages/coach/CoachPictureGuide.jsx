import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { COACH_PICTURE_GUIDE as SECTIONS } from '../../data/coachPictureGuide';
import './CoachPictureGuide.css';
import { t as tr } from '../../i18n/LanguageContext';

// pages/coach/CoachPictureGuide.jsx
//
// Step-by-step picture guide (/coach/guide): one section per coach feature,
// each step = a screenshot with arrows already drawn on it + one short line.
// Sibling of the video guides (/coach/videos) for coaches who would rather
// read and look than watch. The content lives in data/coachPictureGuide.js.

const imgSrc = (file) => `/coach-guide/${file}`;

export default function CoachPictureGuide() {
  const [zoom, setZoom] = useState(null);        // { src, alt } | null
  const [broken, setBroken] = useState({});      // file -> true when it failed to load

  useEffect(() => {
    if (!zoom) return;
    const onKey = (e) => { if (e.key === 'Escape') setZoom(null); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [zoom]);

  const jump = (id) => {
    document.getElementById(`cpg-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="cpg-page">
      <div className="cpg-head">
        <div>
          <h1>{tr("📸 Picture guide")}</h1>
          <p className="cpg-sub">
            {tr("Every coach feature, step by step. Follow the arrows in each picture.")}
          </p>
        </div>
        <Link to="/coach/dashboard" className="btn-ghost">{tr("← Dashboard")}</Link>
      </div>

      <nav className="cpg-toc" aria-label={tr("Features")}>
        {SECTIONS.map(s => (
          <button type="button" key={s.id} className="cpg-chip" onClick={() => jump(s.id)}>
            <span aria-hidden="true">{s.icon}</span> {s.title}
          </button>
        ))}
      </nav>

      {SECTIONS.map(s => (
        <section className="cpg-section" id={`cpg-${s.id}`} key={s.id}>
          <h2><span aria-hidden="true">{s.icon}</span> {s.title}</h2>
          <p className="cpg-blurb">{s.blurb}</p>

          {s.steps.length === 0 ? (
            <div className="cpg-soon">{tr("Pictures coming soon.")}</div>
          ) : (
            <ol className="cpg-steps">
              {s.steps.map((st, i) => (
                <li className="cpg-step" key={st.img || i}>
                  <div className="cpg-step-text">
                    <span className="cpg-num">{i + 1}</span>
                    <span>{st.text}</span>
                  </div>
                  {st.img && !broken[st.img] && (
                    <button
                      type="button"
                      className="cpg-shot"
                      onClick={() => setZoom({ src: imgSrc(st.img), alt: st.text })}
                      title={tr("Click to enlarge")}
                    >
                      <img
                        src={imgSrc(st.img)}
                        alt={st.text}
                        loading="lazy"
                        onError={() => setBroken(b => ({ ...b, [st.img]: true }))}
                      />
                    </button>
                  )}
                </li>
              ))}
            </ol>
          )}
        </section>
      ))}

      <p className="cpg-foot">
        {tr("Prefer watching?")} <Link to="/coach/videos">{tr("Open the video guides")}</Link>.
      </p>

      {zoom && (
        <div className="cpg-zoom" onClick={() => setZoom(null)} role="dialog" aria-modal="true">
          <img src={zoom.src} alt={zoom.alt} />
          <button type="button" className="cpg-zoom-x" aria-label={tr("Close")}>×</button>
        </div>
      )}
    </div>
  );
}
