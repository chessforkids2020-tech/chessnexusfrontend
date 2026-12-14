import { t as tr } from '../i18n/LanguageContext';
// data/coachPictureGuide.js
//
// The step-by-step PICTURE guide for coaches (/coach/guide), one section per
// feature, in the same order as the coach sidebar.
//
// ─────────────────────────────────────────────────────────────────────────────
// ADDING A STEP: put the screenshot (arrows already drawn on it) in
// public/coach-guide/ and add { img: 'file.png', text: tr('…') } to the
// section's `steps`. Name files <section id>-<step number>.png, e.g.
// assignments-1.png, so the folder sorts in reading order.
//
// A section with no steps yet shows "Pictures coming soon" rather than an
// empty box, so the page can go live before every screenshot exists.
// Every new tr('…') string needs a Spanish entry (npm run i18n:missing → 0).
// ─────────────────────────────────────────────────────────────────────────────
export const COACH_PICTURE_GUIDE = [
  {
    id: 'start',
    icon: '🚀',
    title: tr('Getting started'),
    blurb: tr('Becoming a coach, your profile and adding your first students.'),
    steps: [],
  },
  {
    id: 'dashboard',
    icon: '🏠',
    title: tr('Dashboard'),
    blurb: tr('All your students at a glance: who is active and who needs help.'),
    steps: [],
  },
  {
    id: 'assignments',
    icon: '📝',
    title: tr('Assignments'),
    blurb: tr('Give homework: puzzles, studies, Puzzle Rush, games against Stockfish and more.'),
    steps: [],
  },
  {
    id: 'courses',
    icon: '📚',
    title: tr('Courses'),
    blurb: tr('Build a course of lessons and enrol students or a whole batch.'),
    steps: [],
  },
  {
    id: 'library',
    icon: '📖',
    title: tr('Library'),
    blurb: tr('Reuse your saved assignments, courses, blunder sets and positions.'),
    steps: [],
  },
  {
    id: 'batches',
    icon: '👥',
    title: tr('Batches'),
    blurb: tr('Group students by level, age or class time.'),
    steps: [],
  },
  {
    id: 'schedule',
    icon: '📅',
    title: tr('Schedule'),
    blurb: tr('Set the weekly class days, time and class link for each batch.'),
    steps: [],
  },
  {
    id: 'activities',
    icon: '🎯',
    title: tr('Activities'),
    blurb: tr('Private Arena Races and events only your students can join.'),
    steps: [],
  },
  {
    id: 'attendance',
    icon: '📋',
    title: tr('Attendance'),
    blurb: tr('Mark and check who came to each class.'),
    steps: [],
  },
  {
    id: 'leaderboard',
    icon: '🏆',
    title: tr('Leaderboard'),
    blurb: tr('See how your students rank against each other.'),
    steps: [],
  },
  {
    id: 'classroom',
    icon: '🔴',
    title: tr('Live classroom'),
    blurb: tr('Teach live with video and one shared board every student sees.'),
    steps: [],
  },
  {
    id: 'student',
    icon: '🧒',
    title: tr('Student page and parent report'),
    blurb: tr("One student's progress and games, and the report you share with parents."),
    steps: [],
  },
];
