// hooks/useCoachRole.js
// Is this user a coach? Answered the way the coach area itself answers it.
//
// `user.isCoach` from the auth context is NOT enough on its own: it can be
// stale (see CoachRoute in App.jsx), and an academy OWNER can hold an academy
// without the flag — notably an owner who doesn't use the coaching tools. The
// Settings → Member tab trusted the flag alone, so academy owners saw only
// "Player" lit. This hook combines the three sources the rest of the app uses:
//
//   user.isCoach                    instant, possibly stale
//   GET /api/coach/status → isCoach the coach area's own check (CoachRoute)
//   GET /api/academy/me             academy owner, or an ACTIVE member coach
//
// Any one of them true → a coach. Requests run once per mount; failures count
// as "no" for that source only.
import { useEffect, useState } from 'react';
import api from '../api';
import { useAuth } from '../contexts/AuthContext';

export default function useCoachRole() {
  const { user } = useAuth();
  const signedIn = !!user && user.role !== 'guest' && !user.isGuest;
  const [statusCoach, setStatusCoach] = useState(false);
  const [academy, setAcademy] = useState(null); // /api/academy/me payload | null
  const [loading, setLoading] = useState(signedIn);

  useEffect(() => {
    if (!signedIn) { setLoading(false); return undefined; }
    let alive = true;
    setLoading(true);
    Promise.allSettled([api.get('/api/coach/status'), api.get('/api/academy/me')]).then(([s, a]) => {
      if (!alive) return;
      setStatusCoach(s.status === 'fulfilled' && !!s.value?.data?.isCoach);
      setAcademy(a.status === 'fulfilled' ? (a.value?.data || null) : null);
      setLoading(false);
    });
    return () => { alive = false; };
  }, [signedIn, user?.id, user?._id]);

  const hasAcademy = !!academy?.academy;
  const isAcademyOwner = hasAcademy && !!academy.isOwner;
  // A member coach counts only once their membership is accepted ('active').
  const isAcademyCoach = hasAcademy && !academy.isOwner && academy.status === 'active';

  return {
    loading,
    isCoach: !!user?.isCoach || statusCoach || isAcademyOwner || isAcademyCoach,
    isAcademyOwner,
    isAcademyCoach,
    academyName: hasAcademy ? (academy.academy.name || '') : '',
  };
}
