# M1 Party Composition Experiment

Date: 2026-12-04
Status: controlled combat experiment; no balance change accepted

## Question

Do distinct three-companion role mixes change combat results, tournament survival, and tournament wins under the authoritative `CubeCompetition` rules?

This report was rerun after the tournament knockout recovery regression was fixed; these results use the corrected 50% lead / 30% companion recovery rates.

## Method

- Ran seeds 1–100 for each of three variants: 300 complete circuits and 900 tournaments total with the persistent `scripts/simulate-party-compositions.cjs` harness.
- Each seed is paired across all variants. `createCircuit(seed)` therefore gives each variant the same randomized player lead, lead order, and seeded tie order.
- The assigned player gets the listed party. The three rivals keep the same fixed, three-companion parties in every variant:
  - Ryuji, Yukari, Makoto
  - Chie, Morgana, Ichiban
  - Undyne, Saeko, Namba
- All four parties are built in the initial 60-tick preparation period. The player gets the focal party; the three rival parties are assigned to the other contestants in the original contestant order. The setup policy moves each contestant at legal walking speed toward its assigned unique recruit and claims that recruit with `applyPreparation` only when in range. Decisions are applied in `state.tieOrder`. All 12 recruits are unique and the exact intended rosters were obtained for all 100 seeds in all variants before the preparation clock expired; the harness rejects the run on any failed claim.
- After Tournament 1, the parties persist. The later preparation windows advance with no additional actions, keeping equipment, training, and new recruitment out of this combat comparison.
- All three tournaments resolve through `beginTournament`, `CubeCompetitionAI.planTournamentActions`, and `resolveTournament`. An action rejection or incomplete roster fails the run rather than being counted as a result.
- The fixed rival rosters and the player's party all have three companions; only the player's role mix changes. No separate combat implementation or modified stats were used.

The focal parties were:

| Variant | Player companions | Roles |
| --- | --- | --- |
| Balanced | Guardian, Toriel, Yosuke | 1 Striker, 1 Medic, 1 Trickster |
| Striker-heavy | Guardian, Ikora, Sans | 2 Strikers, 1 Trickster |
| Medic-heavy | Guardian, Ghost, Toriel | 1 Striker, 2 Medics |

Reproduce the full-circuit experiment with:

```sh
node scripts/simulate-party-compositions.cjs --mode circuits --start 1 --seeds 100 --summary-only
```

The script runs the current `src/competition.js` and `src/competition-ai.js`, uses legal movement and recruit claims, and reports the full summary plus paired-seed comparisons. Reproduce the separate lead × composition cross-check with:

```sh
node scripts/simulate-party-compositions.cjs --mode cross-check --start 1 --seeds 100 --summary-only
```

## Results

| Player party | Circuit champions / 100 | Tournament wins / 300 | Mean tournament wins per circuit | Tournament survival rate | Knockouts per circuit | Lives remaining after circuit | Mean normalized remaining squad HP | Damage dealt over circuit | Companion heals |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Balanced | 21 | 56 | 0.56 | 18.7% | 2.44 | 2.56 | 0.737 | 196.62 | 291 |
| Striker-heavy | 16 | 48 | 0.48 | 16.0% | 2.52 | 2.48 | 0.714 | 141.28 | 0 |
| Medic-heavy | 16 | 50 | 0.50 | 16.7% | 2.50 | 2.50 | 0.728 | 146.69 | 363 |

Tournament survival here means the player's squad remained active at the end of the match. In this batch, surviving and winning were identical: the matches ended with one squad active. A knocked-out squad can still receive a higher score rank than another knocked-out squad because surviving companion HP contributes to scoring; score rank should not be read as survival.

For paired seed outcomes, balanced versus striker-heavy had more player tournament wins in 13 seeds, the same number in 82, and fewer in 5. Balanced versus medic-heavy was better in 15 seeds, tied in 76, and worse in 9. Striker-heavy versus medic-heavy was better in 12 seeds, tied in 74, and worse in 14. Lead assignments were identical across the paired variants (Ethan 28, Saman 22, Kevin 32, Nathan 18 seeds).

No contestant was permanently eliminated in these circuits. With three tournaments and no hostile preparation encounters, a contestant can lose at most three of the five starting lives; the average lives remaining therefore reflects match KOs rather than elimination pressure.

## Interpretation

The party mix changed outcomes under these controlled conditions, but the corrected recovery results do not show a clear winner by role mix. The balanced roster won 56 tournaments, striker-heavy 48, and medic-heavy 50. Paired comparisons were mostly ties, and the direction changed by matchup. These differences are real in this setup but too small and confounded to justify role tuning.

The Medic-heavy squad generated 363 companion heals, while the Striker-heavy squad generated none. Healing did not yield a clear survival advantage: Medic-heavy survived 16.7% of matches versus 16.0% for Striker-heavy. The current encounter cadence, targets, and scoring do not show that healing reliably improves survival. Balanced parties dealt the most total damage, so role count alone does not explain output; the chosen characters' skills and interactions matter.

The differences are evidence that party composition affects the current combat simulation, not proof that these role mixes are balanced or that the same ordering will hold against human choices. Absolute win rates also depend on the player's random lead and the three fixed rival rosters.

## Cross-check: lead × party composition

A separate one-tournament matrix varied both the focal lead and its party profile over seeds 1–100: 4 leads × 3 profiles × 100 seeds = 1,200 matches. The same three disjoint rival teams were held fixed in each matched seed. All four leads used the shared tournament AI policy; the random player flag did not control an action. This setup used `circuitTournaments: 1` and `preparationTicks: 3`. It made legal recruit claims, but directly placed the fixture contestant at each selected recruit node before claiming, so it isolates combat and does not validate travel or contested recruitment.

| Focal lead | Striker party wins / survival | Striker mean squad HP ratio | Medic party wins / survival | Medic mean squad HP ratio | Balanced party wins / survival | Balanced mean squad HP ratio |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Ethan | 0% | 0.7093 | 0% | 0.6732 | 0% | 0.6894 |
| Saman | 89% | 0.8840 | 83% | 0.8047 | 89% | 0.8820 |
| Kevin | 0% | 0.7093 | 0% | 0.6732 | 11% | 0.7021 |
| Nathan | 35% | 0.7387 | 22% | 0.6755 | 27% | 0.7125 |

The profiles in this matrix were Strikers `[Chie, Ryuji, Makoto]`, Medics `[Yukari, Morgana, Saeko]`, and Balanced `[Yukari, Chie, Yosuke]`. The other three leads used the same fixed teams in original contestant order: `[Ghost, Ichiban, Namba]`, `[Toriel, Ikora, Sans]`, and `[Guardian, Undyne]`. Every comparison uses unique recruit identities. Match survival and tournament win are identical in this one-match circuit because the match ends with one active squad.

This cross-check is reproduced with `--mode cross-check` in `scripts/simulate-party-compositions.cjs`. It makes lead asymmetry the clearest signal: Saman wins 83–89% across all three profiles, while Ethan wins none. Party profiles do change some lead outcomes—Kevin wins 11% with the balanced profile and zero with the other two—but the lead gap is much larger and more consistent than the role-profile effect. Mean squad HP ratios show the same pattern. This is a warning about current lead skills/stats and AI matchup behavior, not a conclusion about human-controlled balance.

## Limits and next decision

- Each role mix uses specific companions, and those characters have different HP, power, skill types, resistances, and finite skill uses. This tests real recruit packages, not an isolated causal effect of abstract role labels.
- Rivals use the same fixed parties in every run, and the controlled setup policy does not let them independently decide which resources to pursue. The experiment tests combat consequences after legal recruitment, not the full competitive preparation economy.
- The battle AI is the current single policy; it does not model a human adapting to two Medics or targeting a vulnerable party member.
- One 100-seed window is a useful reproducible check, not a balance verdict. The exact random lead distribution is somewhat uneven, though it is identical across paired variants.
- Five lives cannot be exhausted by tournament KOs alone in a three-tournament circuit. Permanent elimination needs preparation risk or more than three possible KOs to matter.

**Next decision:** keep the current role rules for now. Prioritize a focused diagnosis of lead skill damage, weakness matchups, and AI targeting; the lead gap is the clearest result across both checks. After that, repeat composition testing with multiple character combinations per role mix and rival policies that respond to the actual parties. Separately review whether the five-life pool is intended to be consumed during preparation, or whether tournament knockouts should have a different recovery/return rule so the life mechanic can affect a three-match circuit.
