# ARC design: gym training log

ARC looks like a training app for dark winter mornings. Home opens on a navy athlete masthead
with the day's actions; sessions read as a log of activities, each with its own stat row.

## Colour (tokens in `src/index.css`)

| Token  | Hex       | Use                                                                                                                            |
| ------ | --------- | ------------------------------------------------------------------------------------------------------------------------------ |
| navy   | `#0F2038` | Ink, Home masthead, tab bar                                                                                                    |
| icy    | `#EEF3F8` | Page ground, chips, empty bars                                                                                                 |
| frost  | `#D6E0EB` | Hairline dividers between stats, feed entries and leaderboard ranks                                                            |
| action | `#1F55C4` | Anything you tap; verified and at-the-gym marks                                                                                |
| ember  | `#C2410C` | Effort, as text or a button: Start buttons, a live streak, rank 1, points, destructive actions. 5.18:1 on white, 4.64:1 on icy |
| fire   | `#F97316` | Decoration only: rep fire canvas, active-tab rule, risk-card edge, tints. 2.8:1 on white, never for text                       |
| white  | `#FFFFFF` | Panels                                                                                                                         |

Secondary text is navy at 70% (`text-navy/70`, 5.81:1 on icy); never lighter for small text.

## Type

- `stat` utility: Barlow Condensed italic 700, tabular digits, line-height 1. Every number
  (streak, sessions this week, points, reps, time, leaderboard values) and every screen title.
  This slanted race-bib numeral is the one bold move; everything around it stays quiet.
- Barlow 400–600 for body text. Both families are self-hosted (no third-party font request). Sentence case everywhere; no all-caps labels.

## Layout

- Home (`screens/Home.tsx`): navy masthead (title, Start workout, Check in, Log workout), then one
  stat panel (day streak · sessions this week · points this week, week's days underneath), the
  risk card, the one suggestion, and the Recent sessions feed.
- Feed and leaderboard (`screens/Groups.tsx`) use one white panel split by frost hairlines,
  not a stack of separate cards.
- Tab bar (`components/Layout.tsx`): navy, stroke icons, active tab white with a fire top rule.
  Tabs: Home, Log, Progress, Groups, You (settings).
- Live set (`screens/LiveSet.tsx`): Start with camera is the fire button; gym check-in status
  sits under the title.

## Rules kept from the spec

- Loading, empty and error state on every data view (the feed uses `AsyncView`).
- Mobile-first at 375×812; motion only with `motion-safe:`; no sound, flashing or shake.
- Risk, streak and points are rule outputs and the UI says so.
