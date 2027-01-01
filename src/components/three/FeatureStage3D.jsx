// components/three/FeatureStage3D.jsx
//
// A 3D showcase: one model at a time on a glowing pedestal (see stageKit.js),
// with the feature's name and line underneath and one dot per feature. A dot
// jumps to its feature. A feature with `to` also gets an "Open" link.
//
//   <FeatureStage3D features={[{ k, icon, label, line, to? }]} build={kit => …} label="…" />
//
// `build` must add one model per feature, in the same order.
//
// - three.js is imported lazily inside the effect: only visitors of a page
//   that shows a stage download it, after first paint.
// - No WebGL: plain tiles (links when the feature has `to`) are shown instead.
//
// Styles: css/feature-stage.css (.fx-*). No inline styles.
import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { mountStage } from './stageKit';
import { t as tr } from '../../i18n/LanguageContext';
import '../../css/feature-stage.css';

export default function FeatureStage3D({ features, build, label, className = '' }) {
  const hostRef = useRef(null);
  const jumpRef = useRef(null);
  const buildRef = useRef(build);
  const [active, setActive] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    let disposed = false;
    let stage = null;

    import('three').then(THREE => {
      if (disposed) return;
      try {
        stage = mountStage(THREE, host, { build: buildRef.current, onActive: setActive });
      } catch {
        setFailed(true);
        return;
      }
      jumpRef.current = stage.jump;
    }).catch(() => { if (!disposed) setFailed(true); });

    return () => { disposed = true; stage?.dispose(); jumpRef.current = null; };
  }, []);

  if (failed) {
    return (
      <ul className={`fx-tiles ${className}`} aria-label={label}>
        {features.map(w => {
          const inner = (
            <>
              <span className="fx-tile-icon" aria-hidden="true">{w.icon}</span>
              <span className="fx-tile-label">{tr(w.label)}</span>
            </>
          );
          return (
            <li key={w.k}>
              {w.to ? <Link to={w.to} className="fx-tile">{inner}</Link> : <span className="fx-tile">{inner}</span>}
            </li>
          );
        })}
      </ul>
    );
  }

  const f = features[active] || features[0];
  return (
    <div className={`fx-stage ${className}`}>
      <div ref={hostRef} className="fx-stage-view" />
      <div className="fx-stage-caption" aria-live="polite">
        <p key={f.k} className="fx-stage-title"><span aria-hidden="true">{f.icon}</span> {tr(f.label)}</p>
        <p key={`${f.k}-l`} className="fx-stage-line">
          {tr(f.line)}
          {f.to && <> <Link to={f.to} className="fx-stage-open">{tr("Open")} →</Link></>}
        </p>
      </div>
      <div className="fx-stage-dots" role="tablist" aria-label={label}>
        {features.map((w, i) => (
          <button key={w.k} type="button" role="tab" aria-selected={i === active}
                  aria-label={tr(w.label)} title={tr(w.label)}
                  className={i === active ? 'fx-stage-dot is-on' : 'fx-stage-dot'}
                  onClick={() => jumpRef.current?.(i)} />
        ))}
      </div>
    </div>
  );
}
