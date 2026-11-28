# Homepage backup — 2026-11-28

The homepage that was live at `/` until 2026-11-28, when the owner made
"preview 2" (`src/pages/HomePageV3.jsx`) the real homepage.

To restore: in `src/App.jsx`, import `./pages/HomePage` again and render
`<HomePage />` in the `/` route instead of `<HomePageV3 />`.
`src/pages/HomePage.jsx` itself was left in place (unrouted); these copies are
the exact versions from that day. `HomePage.css` is still used by HomePageV3.
