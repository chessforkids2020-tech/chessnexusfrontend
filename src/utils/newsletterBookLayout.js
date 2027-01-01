// utils/newsletterBookLayout.js
//
// "BOOK" LAYOUT FOR NEWSLETTER PICTURES: picture on one side, the section's
// text running down the other side.
//
// A floated picture only wraps the text that comes AFTER it in the HTML. In the
// editor it is easy to drop a picture after the text it belongs to (end of a
// list, inside the heading line, after empty lines), and then nothing wraps:
// the picture sits alone with empty space beside it. So before a post is shown,
// every left/right picture is moved to the TOP of the place it belongs to:
//
//   • picture inside a paragraph that has text  → just before that paragraph
//   • picture on its own line, or in a heading  → just under the section's
//     heading (the nearest heading above it), or the top of the post
//
// Empty lines next to the moved picture are dropped (they only made gaps).
// Nothing is changed in the stored post; this runs on the HTML when shown.
// Full-width pictures are left exactly where they are.

const FLOAT_SEL = 'img.nl-img-right, img.nl-img-left';
const isHeading = (el) => !!el && /^H[1-6]$/.test(el.tagName);
const isEmptyLine = (el) => !!el && el.tagName === 'P' && !el.textContent.trim() && !el.querySelector('img');

export function newsletterBookLayout(html) {
  if (!html || typeof DOMParser === 'undefined' || !/nl-img-(right|left)/.test(html)) return html || '';
  let doc;
  try { doc = new DOMParser().parseFromString(`<div id="nl-root">${html}</div>`, 'text/html'); } catch { return html; }
  const root = doc.getElementById('nl-root');
  if (!root) return html;

  for (const img of [...root.querySelectorAll(FLOAT_SEL)]) {
    // The top-level block the picture sits in.
    let block = img;
    while (block.parentElement && block.parentElement !== root) block = block.parentElement;
    let blockHasText = false;
    if (block === img) {                                 // already on its own at the top level
      block = img.nextElementSibling;
      img.remove();
    } else {
      img.remove();
      blockHasText = !!block.textContent.trim() || !!block.querySelector('img');
      if (!blockHasText) {
        const next = block.nextElementSibling;
        block.remove();
        block = next;                                    // where the picture used to be
      }
    }

    let anchor;                                          // insert the picture before this
    if (blockHasText && !isHeading(block)) {
      anchor = block;
    } else {
      // Walk back to the section's heading (a heading the picture was inside
      // counts as its own section's heading).
      let heading = blockHasText && isHeading(block) ? block : null;
      let el = blockHasText ? null : (block ? block.previousElementSibling : root.lastElementChild);
      while (!heading && el) { if (isHeading(el)) heading = el; else el = el.previousElementSibling; }
      anchor = heading ? heading.nextElementSibling : root.firstElementChild;
    }
    // Empty lines right under the picture would only push the text down.
    while (isEmptyLine(anchor)) { const n = anchor.nextElementSibling; anchor.remove(); anchor = n; }
    root.insertBefore(img, anchor || null);
    // …and so would empty lines right after the first line of text beside it.
    if (anchor && !isHeading(anchor)) {
      let n = anchor.nextElementSibling;
      while (isEmptyLine(n)) { const nn = n.nextElementSibling; n.remove(); n = nn; }
    }
  }
  return root.innerHTML;
}
