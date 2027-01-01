// components/UpgradeCard.jsx
// Settings → Member tab, top card: "You're part of the ChessNexus community"
// plus every ChessNexus membership — the ones this user holds are lit, the rest
// are dimmed (not locked; they're just not yours yet). One small, quiet
// "Become a Coach" prompt below (/coach/onboarding), hidden for coaches.
//
// Held memberships come from the same sources the badges elsewhere use:
//   Knight / NS / NX / NC → SupporterContext (useIsSupporter + useNexusTitle)
//   Elite                 → user.role === 'elite'
//   Coach                 → useCoachRole(): user.isCoach, /api/coach/status, or
//                           an academy (owner, or active member coach). The flag
//                           alone missed academy owners — they saw only Player.
//
// Modern theme: ui-card etc. (css/ui.css) laid out by css/member-panel.css.
import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useIsSupporter, useNexusTitle } from '../context/SupporterContext';
import useCoachRole from '../hooks/useCoachRole';
import { t as tr } from '../i18n/LanguageContext';
import '../css/member-panel.css';

// Badge colours match the Members page (nx-knight / nx-ns / nx-nx / nx-nc);
// they live in member-panel.css, keyed on data-tier.
// Two groups: what kind of member you are, and the title next to your name.
const MEMBERSHIPS = [
  { key: 'player', badge: '♙', name: 'Player', desc: 'Every ChessNexus member' },
  { key: 'coach', badge: '🎓', name: 'Coach', desc: 'Runs their own academy' },
  { key: 'elite', badge: '⭐', name: 'Elite', desc: 'Invited members' },
];
const TITLES = [
  { key: 'knight', badge: '♞', name: 'Knight Warrior', desc: 'Supports ChessNexus' },
  { key: 'NS', badge: 'NS', name: 'Nexus Supporter', desc: 'Supports the platform' },
  { key: 'NX', badge: 'NX', name: 'Nexus Expert', desc: 'Senior supporter' },
  { key: 'NC', badge: 'NC', name: 'Nexus Coach', desc: 'Awarded to top coaches' },
];

function TierCard({ tier, held, desc }) {
  const name = tr(tier.name);
  return (
    <li
      className="mp-tier"
      data-tier={tier.key}
      data-held={held || undefined}
      title={held ? tr("You are a {name}", { name }) : name}
    >
      <span className={`mp-tier-badge${/^[A-Z]{2}$/.test(tier.badge) ? ' mp-tier-badge-text' : ''}`} aria-hidden="true">
        {tier.badge}
      </span>
      <span className="mp-tier-text">
        <span className="mp-tier-name">{name}</span>
        <span className="mp-tier-desc">{desc || tr(tier.desc)}</span>
      </span>
      {held
        ? <span className="mp-tier-you">{tr("✓ You")}</span>
        : <span className="mp-sr">{tr("Not held")}</span>}
    </li>
  );
}

export default function UpgradeCard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const uid = user?.id || user?._id;
  const isSupporter = useIsSupporter(user?.username, user?.displayName, uid);
  const title = useNexusTitle(user?.username, user?.displayName, uid);
  const coach = useCoachRole();

  const held = {
    player: true,
    // A titled supporter shows their title (NS/NX/NC) instead of the ♞.
    knight: isSupporter && !title,
    NS: title === 'NS',
    NX: title === 'NX',
    NC: title === 'NC',
    elite: user?.role === 'elite',
    coach: coach.isCoach,
  };

  // The coach tile says WHY it's lit when an academy is the reason.
  const coachDesc = coach.isAcademyOwner
    ? (coach.academyName ? tr("Academy owner · {name}", { name: coach.academyName }) : tr("Academy owner"))
    : coach.isAcademyCoach
      ? (coach.academyName ? tr("Coach at {name}", { name: coach.academyName }) : tr("Academy coach"))
      : null;

  return (
    <section className="ui-card mp-community" aria-labelledby="mp-community-title">
      <div className="ui-card-body">
        <div className="ui-card-header">
          <h2 id="mp-community-title" className="ui-card-title">{tr("You're part of the ChessNexus community ♥")}</h2>
          <p className="ui-text-small">{tr("What you hold is lit up below.")}</p>
        </div>

        <h3 className="mp-group-title">{tr("Membership")}</h3>
        <ul className="mp-tiers mp-tiers-3">
          {MEMBERSHIPS.map(t => (
            <TierCard key={t.key} tier={t} held={held[t.key]} desc={t.key === 'coach' ? coachDesc : null} />
          ))}
        </ul>

        <h3 className="mp-group-title">{tr("Title")}</h3>
        <ul className="mp-tiers mp-tiers-4">
          {TITLES.map(t => <TierCard key={t.key} tier={t} held={held[t.key]} />)}
        </ul>

        <div className="mp-foot">
          {/* Wait for the coach check, so a coach never sees the prompt flash */}
          {!coach.loading && !held.coach && (
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => navigate('/coach/onboarding')}>
              {tr("🎓 Become a Coach")}
            </button>
          )}
          <Link to="/members" className="ui-link mp-foot-link">{tr("What do these mean?")}</Link>
        </div>
      </div>
    </section>
  );
}
