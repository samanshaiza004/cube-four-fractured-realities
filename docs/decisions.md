# Design Decision Log

Last updated: 2026-12-04

## D-001 — One authoritative pure competition module

**Status:** Accepted.

`CubeCompetition` owns serializable run state and legal transitions. The renderer submits actions and renders returned state/events. The headless harness calls the same API. Explicit state inputs/outputs make replay and save/load possible. AI policies are separate and propose actions; the simulation validates them.

Initial API: `createCircuit(seed, rules)`, `applyPreparation(state, choice)`, `advancePreparation(state, ticks, plannedActionsByTick)`, `beginTournament(state)`, `resolveTournament(state, actions)`, and `chooseChampion(state)`. Transition functions return `{state, events}`. Rejected choices return the original state reference and an `ActionRejected` event.

## D-002 — Shared limited resource economy

**Status:** Accepted.

Recruit and loot nodes have stable IDs in one shared world list. A node can be claimed once. A contestant must be in range and below the squad cap. Claiming does not depend on player identity.

## D-003 — Tournament scoring experiment

**Status:** Proposed for M1; tune from multi-seed runs.

- If one eligible squad remains, it wins immediately.
- At the fixed round limit, compare **remaining squad HP ratio**: sum of current HP across the lead and living/knocked-out companions divided by the squad's total maximum HP. This avoids rewarding a larger recruited party merely for containing more HP.
- Exact tournament ties compare the lead's remaining HP ratio, then use a seed-specific tie order established at circuit creation.
- Each tournament winner gets 3 standings points; each squad that survives the match gets 1 survival point. Circuit champion order is tournament wins, standings points, cumulative tournament HP ratio, lives remaining, then the same seed-specific tie order.
- If every contestant has zero lives at circuit end, Henry keeps the goblet and `chooseChampion` returns no champion.

**Open question:** Should the player's leadership/character story weigh anything in the final tie? Initial experiment keeps standings mechanical.

## D-004 — Knockouts, lives, and recovery experiment

**Status:** Proposed for M1; test attrition and comeback outcomes.

- Five lives are shared across exploration and the three tournaments.
- A squad knockout costs one life once. It is out for the rest of that tournament; other squads continue resolving.
- A contestant with zero lives is permanently eliminated.
- At a circuit boundary, a contestant that survived restores 10% max HP to the lead and each non-KO companion. A knocked-out contestant that has another life revives with the lead at 50% max HP and companions at 30%. Knocked-out companions return at 30%; eliminated contestants do not recover.
- During preparation, a clinic may be used once per contestant per phase. No in-match passive regeneration. Medic skill charges and healing items are finite.

**Open questions:** Are these percentages enough to make repeated participation viable without erasing attrition? Should exploration knockouts respawn immediately or rejoin only at the next phase?

## D-005 — Squad turn and action economy experiment

**Status:** Proposed for M1/M2.

One submitted lead command per active contestant per round resolves alongside automatic companion tactics. This makes a four-squad, sixteen-fighter field one readable round rather than sixteen sequential menus. Companions have persistent individual HP, skills, role, resistance, and finite special-use counts. The lead knockout removes that whole squad from the current match.

**Open questions:** Does the lead need to be the only knockout condition? Should companions be directly targetable from the first iteration, or should UI selection focus on rival leads while companion targeting is tactical/automatic?

## D-006 — First pacing configuration

**Status:** Proposed for M1.

Default to 60 preparation ticks and five tournament rounds, both configurable through rules. A tick is simulation time, not wall-clock time. The browser maps it to an exploration timer; dev tools can advance it deterministically.

**Open question:** Does a one-minute exploration period create enough useful resource decisions in the compact district?

## D-007 — Current technology and asset scope

**Status:** Accepted.

Keep the existing vanilla Three.js renderer, original low-poly models, Frisco tower, and compact district. Add no game framework or map expansion for M1. Reuse the current angular combat UI, adapting its enemy/party status and command flow to squads.

## D-008 — Apply recovery rates by unit role

**Status:** Accepted and regression-tested.

At a tournament boundary, a knocked-out lead revives using `knockoutLeadRecovery` (50% by default). Companions recover using `knockoutCompanionRecovery` (30% by default). A surviving unit receives the configured survivor recovery; a knocked-out companion in a surviving squad returns at the companion knockout rate. The first implementation accidentally used the companion rate for a downed lead; the regression test observed 30 HP instead of 50 and now checks both lead and companion recovery independently.

## D-009 — Prevent target-card collisions in short landscape layouts

**Status:** Accepted; browser revalidated after the fix.

At 844×390, the projected Saman and Kevin cards overlapped by about 19×18 CSS pixels despite fitting within the viewport. In short landscape layouts, the interface now resolves overlapping target-card bounds horizontally, then keeps the group within the viewport. The browser playtest runner checks both overflow and pairwise card collisions. Post-fix rendered captures at 844×390, 1280×720, and 1920×1080 show no target-card collisions or viewport overflow.

## D-010 — Transport-independent multiplayer session seam

**Status:** Accepted for M1.5; user approved before session tests or implementation.

Keep `CubeCompetition` as the single authoritative rules engine. A pure `CubeRoomSession` owns room membership/controller assignments, authoritative competition state, per-connection protocol cursors, pending tournament commands, and reconnection ownership. Its public interface is `createSession`, `receive`, `advance`, and `snapshotFor`. `receive` derives the acting contestant from trusted transport connection identity and a session token; the untrusted envelope cannot nominate a contestant or supply elapsed time, health, damage, or inventory. `advance` accepts only host-owned monotonic clock progress and fills missing/disconnected commands through the existing AI policy. `snapshotFor` returns committed state and never exposes pending rival commands or other clients' resume tokens.

The protocol is versioned and sequence-numbered. Exact duplicate request IDs replay their prior acknowledgement; conflicting or stale requests reject without mutating simulation state. State transitions and domain events remain serializable and deterministic. Movement intent is validated and advanced at a host-controlled fixed step; rendered movement snapshots are separately rate-limited and interpolated.

## D-011 — PeerJS as the first host-authoritative network adapter

**Status:** Accepted for prototype after user approval; no service deployed.

The room creator's browser is the sole simulation authority. PeerJS supplies WebRTC signaling and browser data connections; it does not validate game commands or hold room state. The short room code identifies the host peer, but join tokens and seat ownership are still validated by the host. A guest disconnect hands its contestant to AI and permits token-based reconnection. Host disconnection ends the authority for that room; M1.5 will document this limitation and will not claim host migration.

PeerJS Cloud signaling is authorized for the initial adapter. No TURN relay or managed backend is authorized. Symmetric-NAT and blocked-network cases may fail without TURN, so different-network testing is required before Internet-reliability claims. Same-profile tabs, a separate Firefox application on local HTTP, and a separate Firefox application against the PR's HTTPS preview all reached host `Room ready` but failed to open the guest's reliable protocol channel; every host stayed at 1/4. This reproduces the failure across browser contexts and page security schemes, but does not identify whether ICE/TURN, network policy, browser isolation, or another cause is responsible. A host-ready signaling event is not evidence of an open peer data channel. Cloudflare Durable Objects remain a possible later managed-authority adapter; they require a Worker deployment and are outside the current authorization.

## D-012 — Rotate deterministic preparation action priority

**Status:** Accepted for M1.5.

At each host-controlled preparation step, apply available human and AI actions in the circuit's seeded contestant tie order rotated by the authoritative tick. This removes the fixed implementation bias that applied every human claim before every AI claim while keeping identical runs reproducible. This order does not establish strategic fairness by itself; test contested-resource outcomes and revise from evidence.

## D-013 — Lock tournament intent after first accepted submission

**Status:** Accepted for M1.5.

Each contestant may queue one action per tournament round. A later distinct action from the same seat is rejected without advancing its sequence or replacing its hidden pending action. This makes the command deadline meaningful and prevents a participant from silently changing a submitted action after seeing that other squads have responded. Pending command contents remain private until resolution.
