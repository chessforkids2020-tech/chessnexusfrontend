import React from 'react';
import { t as tr } from '../../i18n/LanguageContext';
import '../../css/master-games.css';

// ── Master games list ─────────────────────────────────────────────────────────
// A table on desktop (players · result · opening · event · year), one small card
// per game on phones and tablets. Each row is a button → onOpen(game._id).
// Styled by the mgb- rules in css/master-games.css; the page wrapper needs the
// .mgb-page class. Used by the browse page and the player page.

const RESULT_LABEL = { '1-0': '1–0', '0-1': '0–1', '1/2-1/2': '½–½', '*': '*' };
const RESULT_SIDE = { '1-0': 'white', '0-1': 'black', '1/2-1/2': 'draw' };

// Stored "Last, First" → "First Last".
function displayName(name) {
  if (!name) return '';
  const i = name.indexOf(',');
  if (i === -1) return name;
  const last = name.slice(0, i).trim();
  const first = name.slice(i + 1).trim();
  return first ? `${first} ${last}` : last;
}

export default function MasterGamesTable({ games, loading, onOpen, empty }) {
  return (
    <section className="ui-card mgb-table" aria-busy={loading}>
      <div className="mgb-row mgb-row-head" aria-hidden="true">
        <span>{tr("Players")}</span>
        <span className="mgb-c-res">{tr("Result")}</span>
        <span>{tr("Opening")}</span>
        <span>{tr("Event")}</span>
        <span className="mgb-c-year">{tr("Year")}</span>
      </div>
      {games.map(g => (
        <button key={g._id} type="button" className="mgb-row" onClick={() => onOpen(g._id)}>
          <span className="mgb-players">
            <span className="mgb-white"><span className="mgb-dot" data-side="white" aria-hidden="true" />{displayName(g.white)}{g.whiteElo ? <span className="mgb-elo"> {g.whiteElo}</span> : null}</span>
            <span className="mgb-black"><span className="mgb-dot" data-side="black" aria-hidden="true" />{displayName(g.black)}{g.blackElo ? <span className="mgb-elo"> {g.blackElo}</span> : null}</span>
          </span>
          <span className="mgb-c-res"><span className="mgb-res" data-side={RESULT_SIDE[g.result] || 'none'}>{RESULT_LABEL[g.result] || g.result}</span></span>
          <span className="mgb-opening">{g.eco && <span className="mgb-eco">{g.eco}</span>}{g.opening || '—'}</span>
          <span className="mgb-event">{g.event || g.tournament || '—'}</span>
          <span className="mgb-c-year mgb-year">{g.year || '—'}</span>
        </button>
      ))}
      {!loading && games.length === 0 && empty}
    </section>
  );
}
