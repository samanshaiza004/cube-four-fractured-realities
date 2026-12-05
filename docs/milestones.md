# Milestone Tracker

Last updated: 2026-12-04

## M1 — Persistent competition simulation and complete loop (complete)

- [x] Agree and establish the pure `CubeCompetition` seam.
- [x] Seeded circuit creation assigns exactly one player among four unique persistent leads.
- [x] Create a shared catalog of unique companion and loot resources.
- [x] Enforce unique recruit claims, contestant range, and the three-companion cap.
- [x] Add persistent equipment, shops, training, rest, vehicles, and travel.
- [x] Add a distinct AI policy layer and contested timed preparation decisions.
- [x] Add party combatants, tactical squad turns, knockouts, five-life accounting, recovery, and three-tournament scoring.
- [x] Replace the linear intro and modal-only prep with Vice exploration between tournaments.
- [x] Wire all four visible contestants and their acquired squads into the existing Three.js scene and combat UI.
- [x] Add dev-only seeded start, state inspection, and deterministic time controls.
- [x] Run reproducible complete seeded circuits and contention, life, scoring, and healing checks.
- [x] Correct role-specific knockout recovery and add a regression test for lead 50% / companion 30% recovery.
- [x] Persist the five-configuration balance runner and paired party-composition harness.
- [x] Re-run complete browser circuits after the recovery correction and confirm target cards do not collide on mobile landscape.
- [x] Capture post-correction evidence at 1920×1080, 1280×720, and 844×390; record console status.
- [x] Record initial balance findings and unresolved questions.
- [x] Compare protagonist and party-role composition outcomes with controlled, reproducible experiments; confirm the observed differences and record policy/lead confounds.

**Exit evidence:** 36 passing behavioral tests; 500 reproducible headless circuits across five rule configurations; 300 reproducible party-composition circuits plus a 1,200-match lead/composition cross-check. Two complete post-correction browser circuits used the same seed and the same `Read` command path and reproduced the same champion and standings. A third no-command run completed in the same browser. The production start route was played through into preparation and recruited a visible companion with pointer input. The 844×390 touch-control mode recruited another companion through its prompt and responded to a virtual-stick drag. Target-card bounds were collision-free and within the viewport at 1920×1080, 1280×720, and 844×390. The captures are visible inline in the task transcript, not exported as repository files. Touch was simulated through the browser's touch-control UI and pointer automation, not tested on a physical handset. The lead skew and experimental limits are recorded in `docs/reports/m1-balance-experiment.md` and `docs/reports/m1-party-composition.md`. M4 remains responsible for balance tuning; no balance changes were accepted from this single AI policy.

## M1.5 — Private browser multiplayer (in progress; network join blocked)

- [x] Compare PeerJS/WebRTC with Cloudflare Durable Objects before selecting an initial transport.
- [x] Agree the transport-independent `CubeRoomSession` test seam and authorize PeerJS Cloud signaling for the first network adapter.
- [x] Implement deterministic room/session state, unique human contestant ownership, AI-filled seats, protocol versioning, sequence checks, idempotency, and redacted snapshots.
- [x] Implement host-validated movement, shared phase transitions, tournament deadlines, AI fallback, and token reconnection in the session model.
- [x] Implement and test the offline in-memory transport module and the PeerJS WebRTC adapter.
- [x] Add private room creation/join UI, host start, AI-filled seats, guest retry feedback, and host-authoritative game integration.
- [x] Preserve the offline single-player start path and run a real browser exploration/resource-claim check plus the full regression suite.
- [x] Record browser evidence and independent game-design, creative-direction, and QA reviews.
- [x] Document PeerJS TURN and host-disconnection limitations.
- [ ] Get an authoritative roster snapshot into a second browser client. Same-profile tabs, a separate Firefox app on local HTTP, and a separate Firefox app against the PR's HTTPS preview all timed out before the reliable protocol channel opened; each host stayed at 1/4.
- [ ] Validate a complete two-human-plus-two-AI circuit and a four-human-slot circuit with actual controls.
- [ ] Test on different devices and networks before making reliability claims.

**Validation so far:** `./build.sh` succeeds; `node --test test/*.test.cjs` passes 79/79; `node --check src/game.js` and `git diff --check` pass. The ordinary offline start route drew Nathan, entered Vice, and claimed the Spare Ammo Case through the rendered prompt. In a room, the host started with three AI contestants and submitted a real preparation recruitment action. Guests submitted the correct room code through a second tab and a separate Firefox application, on both local HTTP and the PR's HTTPS preview, but each hit the command-channel timeout and received no seat or snapshot. Hosts stayed at 1/4. The updated lobby reports this failure without showing a false roster. This does not establish successful multiplayer or identify TURN as the cause. Browser captures and console findings are recorded in `docs/playtest-log.md`; captures are visible in the task transcript and are not stored as image files.

**Initial baseline:** the existing `node --test test/competition.test.cjs` suite passed 36/36 on `codex/multiplayer-m15` at `e386872`. The standalone Playwright package is not installed in this checkout; this milestone used the Codex browser Playwright controls for rendered-game interaction.

## M2 — Real party-based JRPG combat

- [ ] Make roles, skills, weaknesses, resistances, cover, and Cube powers create distinct tactical choices.
- [ ] Keep the 16-combatant maximum readable and quick to resolve.
- [ ] Exercise all four leads and a broad mix of party compositions in simulations and browser play.

## M3 — Competitive urban sandbox

- [ ] Contested recruitment, equipment, shops, and training in the existing district.
- [ ] Vehicle traversal advantage and police/hostile risk have visible, measurable consequences.
- [ ] NPCs, item nodes, and contestant locations agree between simulation and scene.

## M4 — Balance, progression, replayability, pacing

- [ ] Compare lead and role-composition outcome distributions across reproducible seed batches.
- [ ] Test defensive, healing-heavy, aggressive, and resource-denial policies for exploits or dominant strategies.
- [ ] Tune preparation length, match length, recovery, item scarcity, and circuit scoring from evidence.

## M5 — Presentation and accessibility

- [ ] Preserve the current fractured-neon character-centric combat redesign.
- [ ] Verify command clarity, turn/intent feedback, camera states, touch, keyboard, resize, and reduced motion.
- [ ] Capture before/after evidence at 1920×1080, 1280×720, and mobile landscape.

## M6 — Narrative and final polish

- [ ] Integrate persistent outcomes into character dialogue and Henry's circuit framing.
- [ ] Tune audio, brief event motion, and the final goblet outcome after the full loop is stable.
