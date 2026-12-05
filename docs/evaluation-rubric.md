# Evaluation Rubric

Use evidence and reproduction steps. Do not turn the rubric into an unsupported overall score.

## Simulation correctness

- Same seed, rules, and action sequence produce byte-for-byte equivalent serializable state and equivalent events.
- Four unique contestants begin with one randomly assigned player; every competitor uses the same action validators and shared resource IDs.
- Unique claims have a single owner; invalid actions leave state and resources untouched; party size never exceeds three.
- Health, lives, location, items, gear, companions, progression, and standings persist across phases. Rivals receive no artificial tournament regeneration or equipment.
- Each knockout consumes exactly one life for every contestant. A knocked-out squad leaves only the current match; remaining squads continue. Zero lives means permanent elimination.
- A circuit alternates preparation and tournament phases for three matches, then chooses a champion using the documented tie rules.

## Strategic health

- Defensive turns and healing can change survival, but cannot extend a match beyond its round limit or create infinite resources.
- A Medic has finite per-match healing uses; Guard trades the lead's command for temporary damage reduction; clinics and consumables have phase/resource limits.
- No protagonist or single role composition wins every seed batch by construction. Report the number of seeds, win rates, completion rate, knockout distribution, party roles, and health remaining.
- A lead or composition difference is only meaningful if the effect repeats across more than one seed and is large enough to change decisions. Preserve raw outcomes, not just a claim of balance.

## Browser playability

- Boot reaches an actionable Vice scene without a mandatory story chain or a menu-only preparation gate.
- The player can move, interact with available resources, understand the preparation timer, and enter a match.
- The same four contestants remain visible and their world, party, and standings state matches the simulation.
- Combat communicates whose squad acts, selected rival, team health, target intent, available action, action result, knockout, and match end.
- A full party fight resolves quickly; the center/lower playfield stays available for spatial reading.
- Desktop keyboard/pointer and mobile touch work; viewport changes, pause, reduced motion, and focus changes do not strand controls.
- Record screenshots, actions, resulting state, and console errors for each browser pass.

## Scope and quality

- Prefer fixing the highest-impact observed weakness over adding more content.
- Do not grow the map, add a large character roster, or spend on cinematic polish before M1's complete loop is playable and validated.
- Any dependency or third-party asset addition must include provenance and a concrete need.
