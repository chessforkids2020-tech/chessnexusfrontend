// KnightShield: the mark for the entry supporter tier, "Knight" (tier id
// 'simple'): a knight's shield with a star. Not the horse-head piece (the ♞
// glyph read as another chess site's logo) and not a closed helm (its visor
// slits looked like a faceless mask).
//
// Drawn in currentColor, so whatever holds it sets the colour. Size comes from
// the holder's class: the SVG is 1em square.
import React from 'react';

export default function KnightShield({ className = '' }) {
  return (
    <svg
      className={`knight-shield ${className}`.trim()}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M12 2.4L19.6 5.2V11C19.6 15.9 16.5 19.7 12 21.6C7.5 19.7 4.4 15.9 4.4 11V5.2Z
           M12 6.6L13.35 9.35L16.4 9.8L14.2 11.95L14.72 15L12 13.55L9.28 15L9.8 11.95L7.6 9.8L10.65 9.35Z"
      />
    </svg>
  );
}
