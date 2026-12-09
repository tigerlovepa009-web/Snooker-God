# Play Mode Vertical Camera Elevation (Crouch-to-Peek Control)

Adds smooth, bounded vertical camera tilt in Play Mode so players can seamlessly lift their viewpoint from low cue-level aiming (~11°) up to a clear ~35° standing peek to inspect pocket mouths, cut angles, and ball clusters—and drop back down to line up the shot—without breaking Play Mode lock or triggering free OrbitControls.

---

## User Review & Confirmed Decisions

> [!IMPORTANT]
> All three UX interaction preferences below were confirmed during discovery and will be implemented directly as specified.

- **Confirmed Decision 1 — Elevation Range (~35° Peek)**: Vertical pitch is bounded between a low eye-level crouch (`~11°`) behind the cue ball and an elevated standing peek (`~35°`), keeping the cushions, pockets, and cue alignment cleanly visible without ever swinging overhead or dipping under the table.
- **Confirmed Decision 2 — Gesture & Keyboard Mapping**: Dragging **down** on the viewport lifts the camera higher (`+pitch`) to peek at pockets and angles, while dragging **up** lowers the camera back toward cue eye-level (`-pitch`), paired with continuous `ArrowUp` / `ArrowDown` keyboard control.
- **Confirmed Decision 3 — Persistent Height Memory**: The player's selected vertical viewing height is preserved across shot cycles (`aiming → shooting → rolling → aiming`) so subsequent shots automatically resume at the chosen elevation.

---

## 1. Overview & Core Concept

- **What It Does**: Extends Play Mode's behind-the-ball camera rig with a bounded vertical arc (`playPitch`) anchored along the current aim axis (`aimAngle`). Moving the pointer or pressing vertical arrow keys pivots the camera smoothly along a vertical arc behind the cue ball while maintaining an unobstructed view of the aim line and target pockets.
- **Target Experience**: Mirrors real-world snooker stance adjustment—players crouch low behind the cue stick to sight fine potting lines, then stand slightly taller (~35°) to verify pocket openings ("รูตรงไหน") and nearby ball spacing before pulling back the shot bar.
- **Key Value**: Solves pocket occlusion at low aiming angles while strictly preserving Play Mode's locked camera discipline (no accidental camera panning or wandering around the room).

---

## 2. User Experience & Interaction Design

### Key User Flows

1. **Entering Play Mode**: The camera initializes behind the cue ball at the player's current Play Mode pitch (starting at a balanced default ~17.5° / comfortable cue-level stance).
2. **Peeking & Aiming on the Viewport**:
   - **Horizontal drag (`dx`) / `ArrowLeft` & `ArrowRight`**: Rotates `aimAngle` left and right around the cue ball.
   - **Vertical drag (`dy`) / `ArrowUp` & `ArrowDown`**:
     - Dragging **downward** (`dy > 0`) or pressing **`ArrowUp`** smoothly raises the camera toward **~35°**, expanding the forward look-ahead along the aim line so pocket mouths, jaw knuckles, and object-ball gaps come into clear view.
     - Dragging **upward** (`dy < 0`) or pressing **`ArrowDown`** lowers the camera back toward **~11°** eye-level right behind the cue tip for precise line-up.
3. **Pulling & Shooting**: Touching or dragging the right-side vertical power bar remains isolated from camera tilt (`stopPropagation`), ensuring shot charging never shifts the camera unexpectedly.
4. **Post-Shot Return**: After all balls settle, the camera returns smoothly to the behind-the-cue aiming stance using the **exact remembered `playPitch`** from before the shot.

### Visual & HUD Restraint

- Zero extra floating panels, angle readouts, or mode clutter on the 3D canvas—the viewport stays 100% clean and unobstructed, matching the existing dark minimal HUD.
- On-demand rendering and smooth `THREE.MathUtils.damp` / direct pointer responsiveness maintain crisp 60 FPS interaction on GPUs and safe paced updates on software WebGL.

---

## 3. Key Product Decisions & Trade-Offs

- **Spherical Pitch Arc vs. Simple Vertical Y-Offset**
  - *Chosen Approach*: Compute camera position on a calibrated spherical elevation arc (`radius × cos(pitch)` back, `radius × sin(pitch)` high) with progressive look-ahead (`3.6 → 5.2` units down the aim line as pitch increases).
  - *Why*: Simply raising camera `Y` at fixed horizontal distance causes the aim line and cue tip to drift toward the bottom edge of the screen. A spherical arc with progressive forward look-ahead keeps both the cue ball and distant pocket mouth balanced near the visual center across the entire `11°–35°` sweep.
  - *Alternatives Considered*: Temporarily unlocking `OrbitControls` with `maxPolarAngle`—rejected because it allows unintended pan/zoom drift and conflicts with the dedicated Play Mode aim drag.

- **Gesture Sensitivity & Clamp Boundaries**
  - *Chosen Approach*: Map vertical viewport drag at a calm `~0.0038 rad/px` sensitivity and clamp strictly to `[0.19 rad (~11°), 0.62 rad (~35.5°)]`, while keeping the right-side shot bar exclusively bound to shot power.
  - *Why*: Diagonal finger swipes on touchscreens or mice naturally tilt and rotate slightly together without sudden jumps, and hard angle clamps guarantee the camera never clips into the table bed or flips overhead.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & State Flow

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         Play Mode Input Layer                           │
│  ┌───────────────────────────────┐  ┌────────────────────────────────┐  │
│  │ Canvas Pointer Drag (aiming)  │  │ Window Keyboard (aiming)       │  │
│  │ • dx ──▶ aimAngle             │  │ • ArrowLeft/Right ──▶ aimAngle │  │
│  │ • dy ──▶ playPitch (clamped)  │  │ • ArrowUp/Down    ──▶ playPitch│  │
│  └───────────────┬───────────────┘  └───────────────┬────────────────┘  │
└──────────────────┼──────────────────────────────────┼───────────────────┘
                   └────────────────┬─────────────────┘
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                     Play Camera Pose Kinematics                         │
│  computePlayCameraPose(cueBall, aimAngle, isRolling, aspect, pitchRad)  │
│  • Clamps pitchRad ∈ [11°, 35.5°] (persists across shots)               │
│  • Spherical arc behind cueBall + progressive look-ahead down aim line  │
│  • Rolling state transitions to wider follow view, then restores pitch  │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                       Three.js Render & Shot Loop                       │
│  • Updates camera position & controls.target seamlessly                 │
│  • Keeps right-side shot pull bar strictly isolated from viewport drag  │
│  • Coalesced requestRender() loop (GPU + Software WebGL safe)           │
└─────────────────────────────────────────────────────────────────────────┘
```

### Key State & Validation Strategy

- **Persistent State (`playPitch`)**: Initialized at `0.305 rad (~17.5°)` and mutated only by vertical drag (`dy`) or `ArrowUp` / `ArrowDown` while `appMode === 'play' && playPhase === 'aiming'`; untouched by `shooting`, `rolling`, or cue ball respotting.
- **Pure Kinematics Verification**: Extend automated unit tests to verify:
  1. `playPitch` bounds clamping (`11°` minimum floor, `35.5°` maximum ceiling).
  2. Monotonic increase in camera elevation (`position.y`) and forward look-ahead reach as `playPitch` rises toward `35°`.
  3. Alignment invariant: camera always stays behind the cue ball opposite `aimAngle` and above the table rail height.
- **End-to-End Browser Verification**: Verify in Play Mode via headless Chromium that dragging down/pressing `ArrowUp` elevates the view, dragging up/pressing `ArrowDown` lowers it, taking a shot and settling preserves the elevated pitch, and zero console errors occur.
