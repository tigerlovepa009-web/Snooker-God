# Pocket Alignment, Open Brass Ring & Twin Ball-Runner Rail Plan

Refines all six pocket assemblies so each cream leather shield centers cleanly over its pocket opening and woven net, opens the bottom brass collector ring for unobstructed ball drop-through, and replaces the narrow three-rod bundle with a functional wide-spaced twin ball-runner rail system. All other table geometry, dragon inlays, green baize cushions and bed, 22 snooker balls, turned legs, lighting, camera presets, and burgundy backdrop remain locked.

## User Review & Critical Decisions

> [!IMPORTANT]
> This plan implements the mechanical pocket assembly from the updated reference photos while keeping all non-pocket table components unchanged. Source files will not be modified until you approve this plan.

- **Confirmed Ground Truth (Pocket Shield & Ring)**: Each leather shield centers symmetrically over its pocket opening and net without sideways overhang, and the brass ring at the base of the net is an open hoop (no closed cup or floor disc) so balls drop cleanly through.
- **Confirmed Ground Truth (Twin Runner Rails)**: A dual-rail system replaces the three closely spaced rods, using two parallel dark-metal rails spaced ~3.5–4.0 cm apart (~3.7 cm center-to-center, narrower than a 52.5 mm ball) attached to the left and right sides of the open brass ring.
- **Locked Elements**: Camera framing, burgundy backdrop, studio lighting, rosewood dragon rails, baulk/D-zone markings, 22 balls, and 6 turned legs remain untouched.

## 1. Overview & Core Concept

- **What It Delivers**: Mechanically accurate snooker pocket hardware across all four corner pockets and two middle pockets where balls fall through an open woven net and open brass ring directly onto a twin-rail chute that guides them cleanly into the under-frame bracket.
- **Key Functional Fix**: Eliminates the horizontal misalignment between the outer leather shield and recessed net (especially at the middle pockets and corner wing edges), removes the blocking bottom cap inside the brass ring, and widens the runner rail spacing from a narrow three-rod cluster to a true ball-cradling twin track.

## 2. Visual Geometry & Hardware Design

### Step 1 — Pocket Alignment, Leather Shield & Open Brass Ring
- **Centered Leather Shield**: Trim and center each cream leather shield symmetrically around the pocket mouth arc and woven net so its left and right flanks align directly with the net width and never overhang sideways past the net silhouette. Preserve the smooth upper hood-to-shield bevel, upper saddle-stitch seam, scalloped central arch, and subtle bottom-hem stitching.
- **Net-to-Shield Alignment**: Adjust the upper net flare and outward drape offset at both corner and middle pockets so the braided white diamond net emerges directly behind the leather shield's inner face and fills the arched window edge-to-edge without any dark gap between shield and net.
- **Open Brass Ring**: Replace the closed brass cylinder cup and dark bottom floor disc with an open-center circular brushed-brass torus ring (`~0.165–0.175` unit radius, ~60 mm inner diameter > 52.5 mm ball diameter) so a dropped ball passes straight through and top-down views read naturally through the net into dark under-table shadow.

### Step 2 — Wide-Spaced Twin Metal Ball-Runner Rails
- **True Twin-Rail Track (~3.5–4.0 cm Spacing)**: Remove the third middle rod and replace the narrow stacked rods with two parallel dark gunmetal-steel runner rails separated horizontally by ~0.21 scene units (~3.7 cm center-to-center, leaving ~3.4 cm inner gap to cradle 52.5 mm balls without letting them drop through).
- **Left/Right Ring Mounting**: Anchor the two rails via left and right brass ferrules symmetrically on opposite sides/underside of the open brass ring, dropping vertically first for ball drop clearance before bending smoothly 90° into a parallel side-by-side run beneath the upper rail overhang.
- **Widened Brass Mounting Bracket**: Extend the angled flat brass L-bracket bolted under the upper walnut trim with a matching wide horizontal brass receiver crossbar/yoke and twin end nuts that clamp both wide-spaced rails flush outside the dark cabinet apron wall.

### Step 3 — Lock Unchanged Parts & Visual Verification
- **Strict Preservation**: Keep cushion geometry, pocket throat mouths on the slate bed, golden dragon rail carvings, ball placements, 6 turned legs, HUD controls, studio lighting, and burgundy room backdrop untouched.
- **Verification**: Validate dimension invariants, build compilation, and live WebGL multi-angle screenshots covering corner pocket close-up, middle pocket side/front alignment, top-down open ring view, and full D-zone framing.

## 3. Key Product Decisions & Trade-Offs

- **Twin Rail Horizontal Separation (`~3.7 cm`)**:
  - *Chosen Approach*: Place the two rails side-by-side at equal elevation (or slight apron-hugging clearance) spaced `~0.21` units apart between the cabinet wall and outer rail overhang.
  - *Why*: Matches real snooker ball-runner mechanics where a 52.5 mm ball rests naturally between two parallel tracks without clipping the under-frame cabinet.
  - *Alternatives Considered*: Keeping three vertically staggered rods (rejected because the center rod obstructs the ball path and narrow spacing cannot cradle a ball).
- **Open Torus Brass Ring vs. Shallow Collar Band**:
  - *Chosen Approach*: Use a clean single open circular brass torus ring with small left/right mounting ferrules, removing the solid bottom cap entirely.
  - *Why*: Matches the real pocket hardware in the reference photo and allows unobstructed vertical ball clearance from the net onto the twin rails below.

## 4. Technical Architecture & Alignment Strategy

```
  [Upper Leather Hood & Saddle-Stitched Shield]  <-- centered over pocket mouth
                      │
          [Braided White Diamond Net]             <-- fills arch edge-to-edge
                      │
        ╭───( Open Circular Brass Ring )───╮       <-- open center (> 52.5 mm ball)
        │ [Brass Ferrule]   [Brass Ferrule]│       <-- mounted left & right
        ▼                                  ▼
   ═══[ Rail 1 ]═══════════════════════[ Rail 2 ]═══  <-- ~3.7 cm parallel span
        │                                  │
        └────────[ Wide Brass Yoke ]───────┘
                          ▲
               [Angled Brass L-Bracket]           <-- bolted under upper trim
```

- **Spatial Clearance Invariants**:
  - Ball diameter = `0.2952` units (`52.5 mm`); twin rail center separation = `~0.210` units (`~3.73 cm`); rail tube radius = `0.0145` units (~0.181 clear inner channel).
  - Both parallel rails remain outside the dark cabinet apron wall (`±5.46`) and inside the outer rosewood rail overhang (`±5.94`), preventing cabinet intersection on both straight runs and corner chamfers.
- **Acceptance Checks (Post-Approval)**:
  - Unit tests pass without regressions to table dimensions or ball placements.
  - Build and typecheck pass cleanly with zero browser console errors.
  - Multi-angle browser captures confirm centered shields over nets, open brass rings with visible pass-through, and wide parallel twin rails anchored into angled brass brackets on all corner and middle pockets.
