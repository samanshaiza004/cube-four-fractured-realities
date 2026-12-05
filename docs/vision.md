# CUBE Development Vision

## Player fantasy

Build a four-person JRPG squad in a compact Frisco-inspired city while three rivals make their own choices under the same clock and resource rules. Then take that squad into a short, readable tournament where companions act as real combatants and the surviving squad carries its health, lives, gear, and history into the next cycle.

The player is randomly assigned Ethan, Saman, Kevin, or Nathan. Henry the Goblin's three-tournament circuit is the frame for a competitive party-building story; Henry's Goblet is the prize.

## Creative pillars

1. **Shared competition:** the four protagonists draw from the same limited recruit, loot, shop, and training economy. No tournament-only rival bonuses or party generation.
2. **Preparation is play:** spend a timed period moving through Vice, reading the district, and choosing which resource to contest.
3. **A squad, not a stat bonus:** up to three persistent companions have health, a role, a skill, resistances, and simple tactical behavior. They appear in the scene and fight as units.
4. **Survival has memory:** five lives, contestant health, companion health, inventory, equipment, progression, locations, and standings persist across the circuit.
5. **Fractured urban identity:** retain the existing Three.js Vice district, Frisco water tower, Cube powers, cover, vehicles, police risk, and angular neon combat UI.
6. **Readable speed:** resolve a squad turn as one player command plus concise companion tactics. A full field may contain sixteen combatants, but the player should read only the information needed to choose.

## Core loop

`draw a lead → explore and contest shared resources → resolve a squad tournament → apply attrition and recovery → repeat twice → award Henry the Goblet`

Preparation is a fixed, configurable 60 simulation ticks in the first experiment. Three tournaments each resolve for up to five rounds. If only one active squad remains, the match ends early. Otherwise the match winner is the squad with the highest remaining-health ratio at the round limit.

## Boundaries

- `CubeCompetition` owns all serializable gameplay state and legal-action outcomes.
- A separate policy module chooses AI actions; player and AI actions use the same validators.
- Three.js, DOM, audio, camera, and animation project simulation state and domain events. They do not decide progression, damage, lives, or scoring.
- Seed and random-generator state live in the circuit. There is no unseeded randomness or wall-clock dependency in simulation.
- Keep the current city footprint and roster scale. Reuse existing character and world content before adding new content.

## Active goal

**M1: Persistent competition simulation and complete preparation/tournament loop.** M1 must be reproducible through headless runs and playable in the actual browser before the project moves on to content expansion or polish.
