import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import FriendGame from './FriendGame';
import FriendGameSetup from './FriendGameSetup';

/**
 * /friend/new entry.
 *
 * FriendGame only creates a room when it is opened WITH the create settings in
 * router state (which the Create / Join popup passes). Plain links to
 * /friend/new — the marketing page's "Start a Friend Game", the feature grid,
 * a bookmark, Google — carry no state, so FriendGame had no code and nothing
 * to create: the visitor saw a bare board with no code and no idea what to do.
 *
 * Without the create settings we show the Create / Join popup first; its
 * "Create" navigates back here WITH the settings and the room page takes over.
 */
export default function FriendNew() {
  const location = useLocation();
  const navigate = useNavigate();

  if (location.state?.create) return <FriendGame />;

  // Close → back where they came from; straight-opened link → the Play page.
  const close = () => {
    if (location.key && location.key !== 'default') navigate(-1);
    else navigate('/games', { replace: true });
  };
  return <FriendGameSetup onClose={close} />;
}
