# Implementation Plan — In-Game Table Inspection View Mode Toggle

Refining the in-game View Mode behavior so players can freely inspect ball positions on the table during an active match using the bottom-left icon button, with toggle-in and toggle-out support on the exact same button.

## Proposed Changes

### 1. In-Match Inspection View Toggle Logic
- Update the click handler for `#viewModeIconBtn` (located at bottom-left above the spin pad):
  - When playing a match (`appScreenState === 'playing'` and `appMode === 'play'`), tapping the button switches `appMode` to `'view'`, enabling free OrbitControls around the 3D table to inspect ball placements.
  - Tapping the same button *again* while in inspection view switches `appMode` back to `'play'`, instantly restoring the player's cue aiming pose.

### 2. Match State & Turn Continuity
- Ensure that entering table inspection mode (`appMode === 'view'`) during a live match does not freeze or disrupt match clocks, turn rules, or bot turns (allowing game rules and opponent turns to progress normally in the background).
- Update button active state (`is-active` class and `aria-pressed`) to accurately reflect whether free inspection view is currently active.

### 3. UI Feedback & Ergonomics
- The View Mode eye icon button remains fixed at the bottom-left corner (`#cueSpinTriggerWrap`), providing a persistent, thumb-accessible toggle for inspecting the table at any time during a frame.

## Verification Plan

### Automated Tests
- Run `npx --yes tsx --test src/orientationGuard.test.ts src/snookerMath.test.ts src/playerSystem.test.ts src/careerStats.test.ts` to ensure all core tests pass.
- Run `compile_applet` and `lint_applet` to verify zero build errors.

### Visual & Interactive Verification (Playwright)
- Load app, start a local or AI match.
- Tap the bottom-left View Mode eye icon -> verify camera transitions to free inspection mode and button highlights.
- Tap the same button again -> verify camera returns to aim mode and button unhighlights.
