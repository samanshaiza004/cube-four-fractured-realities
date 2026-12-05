# Browser Playtest Log

## M1.5 baseline — 2026-12-04

- Working branch: `codex/multiplayer-m15`, based on `e386872` (`Record production and touch playtest evidence`); repository was clean before this milestone's documentation and implementation work.
- Baseline verification: `node --test test/competition.test.cjs` passed all 36 existing simulation tests, including deterministic circuit creation, contested unique-resource claims, bounded movement, tournament resolution, persistence, and complete circuits.
- Browser tooling: `scripts/playtest-browser.cjs` is available, but `playwright`, `playwright-core`, and `@playwright/test` are not installed in this checkout. Previous accepted M1 browser screenshots and real-control traces are in this log's later entries; they were captured through the desktop browser rather than that runner.
- No multiplayer UI, session code, transport, or test had been added at this baseline point. No PeerJS room, TURN relay, or Cloudflare service was provisioned.

## M1.5 implementation playtest — 2026-12-04

**Environment:** rebuilt `site/index.html` served at `http://127.0.0.1:8123/` in two separate Codex in-app browser tabs. This was two pages in one browser profile, not separate browser contexts, devices, or networks. Both pages used the rendered room controls; no debug state hooks were used for the join attempt.

**Host path:** clicked `Create Room`; code `9RVH7FUS` appeared with `Room ready`, one human seat, and three AI seats. Clicked `Start Match`; the host entered Vice with four contestants and five lives. Clicked the visible `Recruit Ikora Rey` world prompt. The game displayed `Resource claimed.` and rendered the companion beside the lead. This validates the host-only plus AI-filled path and one real preparation action, not a multiplayer circuit.

**Guest path:** in the second tab, clicked `Join Room`, entered the exact host code `9RVH7FUS`, and submitted. The host remained at `Players · 1/4`. The guest did not receive an authoritative roster; after the deadline, the UI showed `Connection timed out`, `Could not open the room command channel. Check the code and network, then retry.`, neutral `Host not reached` / `Roster unavailable` seats, and a `Retry connection` control. This is a reproduced multiplayer failure. It does not identify the cause. PeerJS documents that its Cloud server provides signaling while data normally flows directly over WebRTC, and that symmetric NAT or blocked signaling ports can prevent connection; TURN may be required for some paths. No TURN service was configured or approved.

**Iteration:** an initial browser run exposed duplicate top-level transport bindings in the generated production page. A new build-output test first failed with `Identifier 'PROTOCOL_LABEL' has already been declared`; the build now scopes the two transport scripts, and the production inline scripts compile together. A later review found the handshake was coupled to whichever PeerJS channel opened first and could stop retrying before the reliable command channel was ready. The adapter now announces peers only after the reliable protocol channel opens, and the guest handshake retries until an authoritative snapshot/rejection or a bounded timeout. The retest still timed out before the command channel opened, so no successful guest join is claimed. The guest now gets neutral placeholders and an actionable retry state instead of a false `You · host` roster.

**Simulation fairness corrections:** a new test reproduced fixed human-before-AI ordering for simultaneous recruit claims; preparation actions now follow a deterministic rotated seeded tie order. Another regression showed a contestant could overwrite a queued tournament command in the same round; the first accepted intent now stays locked until resolution.

**Independent reviews using the recorded source and browser evidence:**

- **Game design:** scarce shared resources and persistent parties make the competition legible; the action deadline currently allows up to 30 seconds and needs a pacing/fairness experiment. Suggested measuring wait time, late inputs, perceived agency, and whether players can explain match outcomes.
- **Creative direction:** the lobby card is readable, but `Start Match` visually dominates the invite code while the host is alone. A share-first lobby hierarchy is the highest-value presentation test after connection works.
- **QA/protocol:** flagged the peer-level callback race, missing bounded timeout, and same-round action replacement. The callback/timeout and replacement issues have regression coverage; the external browser connection is still failing and needs an environment with a working ICE path to diagnose further.

**Console:** host page showed no JavaScript errors; only the existing Three.js r150 deprecation warning for the legacy `build/three.js` script. The guest's final error-level console list was not captured separately.

**Validation:** `./build.sh` completed. `node --test test/*.test.cjs` passed 78/78 at the time of the browser pass; a further tournament-action locking regression was then added and passed in the focused room-session suite. Re-run the complete suite after final rebuild. `node --check src/game.js` and `git diff --check` pass for the integrated browser code.

**Unvalidated:** successful two-human-plus-two-AI or four-human roster, a complete multiplayer circuit, cross-device/different-network connectivity, TURN-relayed paths, host-disconnection behavior, and physical-device controls. Current screenshots were emitted inline in the task transcript; they are not stored in the repository.

## Offline single-player regression after M1.5 integration — 2026-12-04

Opened the rebuilt page without a room code. `Draw a lead & enter Vice` drew Nathan, `Drop into Vice` entered the normal offline preparation phase, and clicking the visible `Claim Spare Ammo Case` prompt showed `Claimed Spare Ammo Case.` The HUD retained the 60-second preparation, four contestants, and five-life state. This confirms the ordinary offline browser entry and one resource claim still work after the multiplayer integration. The capture was emitted inline and is not stored in the repository.

**Console:** zero errors; the existing Three.js r150 deprecation warning was the only warning.

**Final automated validation:** `./build.sh`; `node --test test/*.test.cjs` — 79/79; `node --check src/game.js`; `git diff --check`.

## Baseline — 2026-12-04, current main build

**Environment:** existing local browser tab at `http://127.0.0.1:8765/`; Three.js/WebGL game; existing run state had progressed to Act IV. Captured screenshots in the Codex browser task at 1920×1080, 1280×720, and 844×390 (mobile landscape). The game's prior state was paused before inspection and was left paused afterward. The images are visible in the task transcript; they are not yet exported into this repository.

**Steps:** resumed the existing run, reached the Reality Engine, opened Tournament 1, selected Spare Ammo Case and Chie, then entered the match.

**Observed findings:**

1. **High — Preparation is not world-based.** The run requires the Act I–IV chain before the tournament. Prep is a full-screen modal with one loot pick and one recruit pick; the city is visible only as a dim background. This cannot express contesting resources across Vice.
2. **High — Rivals do not share progression.** Tournament 1 shows rival parties and `+3 ATK` gear despite those parties being absent from the preparation choice and world. This is artificial rival strength.
3. **High — Companions are not combatants.** The player and rivals' companions are text-only lists; the rendered scene shows only the protagonist and three lead opponents.
4. **Medium — Tournament supports the useful core premise.** Enemy intents can point at other rivals, and the angular command menu, cover positions, target cards, and lead powers provide a UI foundation.
5. **Medium — Mobile exploration is legible at 844×390.** The HUD and minimap remain visible, although the baseline screenshot is an already-progressed run rather than a clean start. Mobile combat still needs an after-change review.

**Console:** not inspected in this baseline pass. Capture console errors during the first integrated browser run.

**Next experiment:** use `CubeCompetition` as the single persistent state source, replace linear story gating with timed Vice prep, and render all four contestants and their acquired companions from that state.

## Integrated competition run — 2026-12-04

**Environment:** rebuilt `site/index.html`, served locally at `http://127.0.0.1:8765/` and opened in the Codex in-app browser. Started with `?dev=1&seed=602`; the string seed normalized to `2258359339`. The player draw was Nathan. Captured the rendered battle UI at **1920×1080**, **1280×720**, and **844×390** mobile landscape. The captures were emitted inline in the Codex task transcript; the browser screenshot bytes were not exported into the repository.

**Steps:** advanced preparation, used the rendered `Read` command once, then used the development round/clock controls to finish two reproducible complete circuits. Both reached `phase: complete` after all three tournaments. The dev controls were hidden for the UI captures. The visible 844×390 layout check measured all target cards inside the viewport: Ethan x70.6–290.0, Saman x433.1–644.1, Kevin x625.0–836.0; the command composition and player status also fit within the viewport.

**First circuit result:** Ethan took Henry the Goblet with 2 tournament wins, 8 points, and 4 lives. Kevin placed second with 1 win, 4 points, and 3 lives; Nathan placed third with 0 wins, 1 point, and 3 lives. Saman was eliminated with no lives remaining. The second run reproduced the same result and standings.

**Observed:** the player command button changed the authoritative tournament state; rival squads continued resolving after the player was out; preparation and tournament phases alternated through all three cycles; the results screen reported Ethan as circuit champion. The command list, target intentions/HP, status composition, and city battlefield remained visible in the three captured viewport sizes.

**Console:** 0 errors, 0 page errors. The only console output was the existing Three.js r150 deprecation warning for the legacy `build/three.js` script. No gameplay exception was observed.

**Limits:** this validates one deterministic run twice and the tested UI sizes, not general balance. The 100-seed default experiment still shows a substantial Saman advantage. The first report does not isolate the causal effect of party role composition; that comparison remains open. The standalone Playwright runner has syntax/help coverage but Playwright is not installed in this checkout, so these browser results came from the actual rendered game through CUA rather than the headless runner.

**Next experiment:** compare controlled party role compositions and protagonist outcomes with the same authoritative simulation before accepting M1 balance evidence. Preserve the observed lead asymmetry as an open balance issue rather than tuning around one seed.

## Independent critic pass and corrections — 2026-12-04

Three separate Luna 6 reviewers assessed the source, reports, and captured browser evidence as game designer, creative director, and QA engineer. The critics did not claim to personally play the browser.

- **Game design:** the competitive loop and rival intentions are visible, but the two complete circuits used the same accelerated policy and only one rendered player command was exercised (`Read`). No evidence yet shows how different human choices change outcomes. The next useful gameplay check is a paired action-policy comparison, followed by a small human playtest of fairness, score comprehension, and decision impact.
- **Creative direction:** the city/Cube palette and target intent cards are coherent, but the lead remains small in the overhead frame and the floating overlays still read as panels over the arena. A 844×390 bounds check showed the Saman and Kevin cards intersecting by approximately 19×18 CSS pixels. The short-landscape layout now shifts overlapping target cards apart, and the browser runner asserts both overflow and pairwise card collisions; this requires a post-fix browser capture before acceptance.
- **QA:** tournament knockout recovery used the companion rate for a downed lead. A regression first failed at `30 !== 50`; the fix now applies the configured 50% lead and 30% companion rates separately. The five-rule balance batch also had no committed command; `scripts/simulate-circuits.cjs --variants` now reproduces it.

The full-circuit composition experiment intentionally omits hostile preparation encounters to isolate party combat. The seed-602 browser run exhausted Saman's lives across tournament and preparation knockouts, so its life result is not directly comparable to the composition batch's no-hostile policy.

**Post-review validation — 2026-12-04:** rebuilt the corrected page and ran the complete seeded circuit in the rendered browser. At 844×390, `Read` exposed Ethan's Gun weakness and the tournament advanced; at 1280×720, the keyboard `Enter` command on `Read` produced the same transition. Two circuits with seed 602 and the same Read action completed with matching state: Ethan took Henry the Goblet (2 wins, 8 points, 4 lives), Kevin placed second (1 win, 4 points, 3 lives), Nathan placed third (0 wins, 0 points, 2 lives), and Saman was eliminated. A same-seed run without an executed player command also completed, with Nathan retaining 1 point and one additional life; this is preliminary evidence that the command path affects the run, not a controlled balance claim.

Captured the corrected battle scene at **1920×1080**, **1280×720**, and **844×390**. The mobile target cards measured approximately Ethan x42–261, Saman x404–615, and Kevin x625–836; all stayed inside the viewport and none intersected. At 1280×720 and 1920×1080, DOM rectangle checks found no pairwise card intersections or viewport overflow. Captures were emitted inline in the Codex task transcript rather than written to repository files. The completed circuit result was also captured at 1280×720.

**Console:** zero errors; one existing Three.js r150 warning that the legacy `build/three.js` script is deprecated and should move to ES modules or an alternative before r160. No gameplay exception was observed.

**Assessment:** the KO recovery regression, persistent rule/composition runners, and target-card collision fix are validated in the corrected build. M1's complete-loop exit evidence is now satisfied. Keep the Saman lead skew, action-policy impact measurement, and camera scale as open balance/presentation questions for later milestones. The player command/control check demonstrates the UI can resolve a real action on both touch and keyboard, but it does not establish overall strategic fairness.

## Production and touch-control preparation — 2026-12-04

**Production route:** opened the built page without `?dev=1`. `Draw a lead & enter Vice` selected a protagonist, followed by one short Henry circuit handoff and `Drop into Vice`; the game then started its live 60-second preparation in the shared city. A visible `Recruit Ikora Rey` prompt was clicked in the world; the status changed to `Recruited Ikora Rey.`, the prompt closed, and the companion appeared beside the lead. This confirmed the production pointer path applies the shared simulation action rather than a development-only shortcut.

**Touch-control route:** at 844×390, enabled `Touch controls`, drew Ethan, entered Vice, and used the `Recruit Yukari Takeba` prompt. The HUD reported the recruitment and the companion rendered alongside the lead. A drag on the virtual movement stick changed the actor's facing and the scene framing. These interactions used the browser's touch-control mode with pointer automation; they were not run on a physical handset. The prior W-key hold and Frisco Dojo prompt test also confirmed travel to the training node, and `Enter` completed training (lead reached level 2, HP maximum 108, currency dropped by $10).

**Console:** no errors; the same existing Three.js r150 legacy-script deprecation warning was the only warning. The production and touch-mode captures were emitted inline in the Codex task transcript and are not saved as repository image files.

## M1.5 cross-browser HTTPS retry — 2026-12-04

**Environment:** host in an in-app browser on the PR's automatic Netlify deploy preview (`https://deploy-preview-2--phenomenal-swan-028b12.netlify.app/`); guest in the separate Firefox application/profile, on the same workstation and network. The preview is not production.

**Steps and result:** created room `SBSNWW97`; the host displayed `Room ready` and `Players · 1/4`. In Firefox, used the rendered Join Room form and submitted the exact code. The guest entered `Connecting`, then showed `Connection timed out` and `Could not open the room command channel. Check the code and network, then retry.` The host stayed at `1/4`; no guest roster or seat was received. This reproduces the same pre-handshake failure over HTTPS in a separate browser application. A second separate-Firefox attempt against the local HTTP host (`586EGYCR`) produced the same channel-open timeout.

**Interpretation limits:** the visible timeout is before the guest can send the reliable join command, so the session layer did not receive or reject it. `Room ready` confirms PeerJS signaled host readiness, not a working WebRTC data channel. These tests still use one workstation and network; they do not establish cross-device or different-network behavior and do not identify whether the failure is ICE/network policy, browser context, or another transport issue. No TURN service was configured. The HTTPS preview came from the PR's automatic preview check; no production deployment or external service was provisioned.

**Next evidence needed:** collect PeerJS peer/data-channel error events from a browser/network where the channel can open, then complete two-human-plus-two-AI and four-human circuits and test a separate device/network. Keep M1.5 in progress until those paths are demonstrated.
