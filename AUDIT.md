# Kee-Catch: UX and accessibility audit

Date: 2026-12-19. Scope: the whole game (loading screen, landing page, gameplay, settings menu, pause and game-over screens), checked against Nielsen Norman Group's 10 usability heuristics, general game UX practice, and WCAG 2.1 level AA.

**Status:** every finding below has been fixed in the game, unless it's marked *Not changed*. The fixes were tested in the browser at desktop and phone sizes.

---

## Nielsen Norman heuristics

| # | Heuristic | What we found | What changed |
|---|---|---|---|
| 1 | Visibility of system status | A game started instantly, with no moment to get ready. On Easy and Medium, things that got away vanished silently, so you couldn't tell you'd missed them. | A **3-2-1-Go countdown** with a reminder of the controls starts every game. A soft **"missed"** cue now shows when something gets away for free. |
| 2 | Match with the real world | Fine. Cat-themed language and pictures throughout. | — |
| 3 | User control and freedom | "Back to start menu" threw away the game with no warning. | **Exit game** now asks **"Exit this game?"** first, with "Keep playing" selected. |
| 4 | Consistency and standards | The keys did different things on each screen. On the landing page, 1–6, E, M and H were shortcuts, while 1 and 0 swat in the game. | The landing page no longer has letter or number shortcuts (Tab and Enter work as usual). **Arrow keys** now swat too. |
| 5 | Error prevention | Swatting quickly at the end could skip the game-over screen by accident. | "Play again" now shows as greyed out for a moment instead of silently ignoring the first press. |
| 6 | Recognition rather than recall | Nowhere showed what to catch and what to avoid, or what brass knuckles and snacks were. Yellow butterflies looked like bees. | A **How to play** screen (on the landing page and in the menu) shows every item with its picture and points. The **first bee, knuckles and snack** in each game get a label above them. Butterflies are no longer yellow. |
| 7 | Flexibility and efficiency | The loading screen held everyone for 2.6 seconds, every time. | Loading now takes 1.4 seconds, and **any click or key skips it**. |
| 8 | Aesthetic and minimalist design | Fine. | — |
| 9 | Help users recover from errors | Game over showed only the score, not why you lost. | Game over now shows **caught, got away, bee stings and best streak**. |
| 10 | Help and documentation | None. | The **How to play** screen. |

## Game UX best practices

- **Pause when you look away.** The game now also pauses when the browser tab is hidden, not just when the window loses focus.
- **Onboarding.** The countdown, first-time labels and How to play cover new players without a forced tutorial.
- **Feedback for every action.** Swats, catches, misses, stings and power-ups all show something on screen, make a sound, and are announced to screen readers.
- *Not changed:* there is no way to choose your own controls. The two-key design (plus arrows and tapping) is simple enough. Worth revisiting if players ask.

## WCAG 2.1 (level AA)

| Criterion | What we found | What changed |
|---|---|---|
| 1.1.1 Non-text content | Emoji and decorative pictures were read aloud. The paw pictures had no text alternative. | Decorative emoji and pictures are hidden from screen readers. Each cat button is named, for example "Nora: Tortoiseshell". |
| 1.3.1 Info and relationships | The cat cards and difficulty buttons weren't grouped. | Each set is a labelled group, and the selected one is marked as pressed. |
| 1.4.1 Use of color | The selected difficulty was shown mostly by color. | The selected difficulty also shows a ✓. |
| 1.4.3 Contrast (text) | Menu buttons had white on light blue at **3.8:1** (3.1:1 on hover). AA needs 4.5:1. | Darker blue: **5.6:1** (6.6:1 on hover). All other text was measured and passes (4.6:1 to 13.5:1). |
| 1.4.4 Resize text | The page blocked pinch-zoom (`user-scalable=no`). | Zoom is allowed again. The game area itself still ignores pinch, so it doesn't interfere with tapping. |
| 1.4.11 Non-text contrast | Switches in the "off" position were **1.9:1** against the menu. | Switches have a light border (11.9:1), and the "on" color is darker green (4.2:1). |
| 2.1.1 Keyboard | Everything worked from the keyboard. | Arrow keys added as alternatives to 1 and 0. |
| 2.1.4 Character key shortcuts | Single-letter shortcuts (E, M, H, 1–6) were always on, on the landing page. | Removed. Single keys only act during gameplay. |
| 2.2.1 Timing adjustable | Easy has a 2-minute time limit. | *Not changed.* A timed round in a real-time game is allowed under WCAG's "real-time" exception, and the game stands still whenever the menu is open, and pauses by itself when you switch away. |
| 2.2.2 Pause, stop, hide | The landing page had constant animation (bouncing logo, drifting yarn, items crossing the rug) with no way to stop it. | A **Reduce motion** switch in the menu stops it all. It's on automatically when the device asks for reduced motion. |
| 2.3.1 Three flashes | The brass-knuckles glow flickered about 3 times a second as it ran out. | It now pulses gently, about once a second, and not at all with Reduce motion. Screen shake is also turned off by Reduce motion. |
| 2.4.3 Focus order | Opening a dialog didn't keep focus inside it, and closing it didn't return focus to where you were. | Dialogs move focus in, make the page behind them non-interactive, and return focus to the button that opened them. Esc closes the top dialog. |
| 2.4.7 Focus visible | Visible gold focus outline. | Paw pictures now also show their claws when a card gets keyboard focus, not only on mouse hover. |
| 2.5.3 Label in name | Fine. | Every button's spoken name matches its visible text. |
| 4.1.2 Name, role, value | Switches had a role and state, but no accessible name. | Switches are now named "Background music", "Sound effects" and "Reduce motion". |
| 4.1.3 Status messages | Nothing that happened in the game reached screen readers. | Screen readers now hear the start of each game, lives lost (and why), bee-proof starting and ending, extra lives, streaks of 5, the last 60, 30 and 10 seconds on Easy, and game over with the score. |
| 1.4.2 Audio control | Music could be turned off. | — |
| 3.1.1 Language of page | Set (`lang="en"`). | — |

## Known limits

- **The game itself is visual.** A blind player can use the menus and hear what's happening, but can't tell *where* things are on the rug, so the core game isn't fully playable without sight. Making it fully playable would take a separate audio-only mode, for example sounds placed left or right for each item, which is a bigger design project.
- **Not tested with real assistive technology.** These checks used the browser's accessibility tree and measured contrast. A pass with VoiceOver (Mac and iPhone) and a real keyboard-only session would be the next step.
