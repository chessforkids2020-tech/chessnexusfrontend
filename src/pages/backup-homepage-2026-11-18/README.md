# Homepage backup — 2026-11-18

Snapshot of the homepage ("/") taken before the redesign.

- HomePage.jsx / HomePage.css  — copied from src/pages/
- HomeFooter.jsx / HomeFooter.css — copied from src/components/ (footer shown under the homepage)

Imports were adjusted one folder deeper so the files still build from here.

To restore, in src/App.jsx change:
  import HomePage from "./pages/HomePage";
  import HomeFooter from "./components/HomeFooter";
to:
  import HomePage from "./pages/backup-homepage-2026-11-18/HomePage";
  import HomeFooter from "./pages/backup-homepage-2026-11-18/HomeFooter";
