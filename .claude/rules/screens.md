---
paths:
  - "src/ui/**"
  - "src/app/**"
---

# Screens

Moved out of `CLAUDE.md`, so it loads only with the code it governs (see "Rules that load by path" there). A
comment that cites "CLAUDE.md" for one of these sections means this file.

**A list whose rows can be deleted picks several the way Takes, Scraps and Songs do** (`src/ui/RowSelection.tsx`:
swipe left, dots, paint a run, the bar). Don't build a second copy: the swipe, the dot column and the
paint hit-testing (`src/core/selection.ts`) have to behave the same on every list.

**Touch and layout rules no test catches**, each fixed in follow-up PRs several times over:

- **A drag, slide or hold inside a scroll view takes the touch from it when the finger lands.** iOS
  gives the touch to the ScrollView as soon as the finger moves its way. Use kit's `Slider` and
  `Switch`; a new gesture calls `useScrollHold` (`src/ui/song/ScrollHold.tsx`) as the drag starts.
- **Nothing moves when a control's state changes.** Selection is an outline over the contents, not a
  thicker border; an element that comes and goes keeps its space (`MARK_SIZE`); loading draws the
  final frame. The owner's exception: an instrument picked in the Sound list opens its settings under it.
- **A layout change is checked in every shape**: the narrowest phone, the two-column song list, a
  roomy window's desk layout and larger text, and a Mac (a pointer, no on-screen keyboard, so no
  `InputAccessoryView`). The PR says which were checked in the web preview; reading the code isn't one.
- **A color token is used for its job.** `ink` and `surface` swap in dark mode, so a piano key that
  stays black or white isn't one of them.
- **Change a screen's layout, change its loading shape** (`src/ui/skeletons/`), or the page jumps when its files
  arrive.

**The web preview is wrong about some things**: a view inside a box of height 0 measures 0 on iOS, text doesn't shrink to
fit, and there's no AirPlay button, native tab bar, alert or keyboard.
