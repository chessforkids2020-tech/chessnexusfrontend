// pages/academy/academyText.js
// Several existing translation keys start with an emoji ("🧾 Payment requests").
// The themed headers show that emoji in an icon tile instead, so the title text
// drops its leading emoji — the translation key itself stays unchanged.
const LEADING_EMOJI = /^(?:\p{Extended_Pictographic}|\p{Emoji_Presentation})(?:\uFE0F|\u200D(?:\p{Extended_Pictographic}|\p{Emoji_Presentation})|\uFE0F)*\s*/u;

export const plain = (s) => (typeof s === 'string' ? s.replace(LEADING_EMOJI, '') : s);

/** rgb(1 2 3) → rgb(1 2 3 / a). Chart.js needs concrete colours (no var()). */
export const withAlpha = (c, a) => {
  const m = /^rgb\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*\)$/.exec(c || '');
  return m ? `rgb(${m[1]} ${m[2]} ${m[3]} / ${a})` : c;
};
