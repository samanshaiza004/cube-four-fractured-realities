# M1 Balance Experiment 001

Date: 2026-12-04
Status: exploratory; no balance change accepted

## Question

Does the current shared AI policy produce broadly comparable lead outcomes, and do tournament length or survivor recovery materially change those outcomes?

## Method

- Simulated seeds 1–100 for each configuration using `simulateBatch` from `scripts/simulate-circuits.cjs`.
- Each circuit starts four leads, assigns one player slot, and runs all four contestants through the same AI preparation and tournament policy. The player slot is also AI controlled in this harness.
- Each seed completes three tournaments with shared resource claims, persistent parties/equipment, knockout lives, recovery, and scoring enabled.
- Configurations use the same seed range. Only the listed rule changes differ.
- The default configuration uses 60 preparation ticks, five maximum rounds per tournament, and 10% survivor recovery. The other runs changed only `roundsPerTournament` or `survivorRecovery`.
- Tournament win rate by lead is mean tournament wins across that lead's 100 contestant-runs (0–3 wins per contestant). Champion counts are final circuit champions out of 100 circuits.
- Match duration counts are the tournament round on which the match ended, observed in a second seeded run over the same 100-seed range.

Reproduce all five paired configurations with:

```sh
node scripts/simulate-circuits.cjs --variants --start 1 --seeds 100 --summary-only
```

The persistent runner evaluates the default rules, 3-round and 7-round caps, 0% survivor recovery, and 20% survivor recovery. All variants use the same 100 seeds.

## Results

| Configuration | Ethan champions | Saman champions | Kevin champions | Nathan champions | Mean tournament wins: Ethan / Saman / Kevin / Nathan | KOs per circuit | Avg companions per contestant | Avg equipped items per contestant | Avg lives remaining |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: |
| Default, 5 rounds, 10% recovery | 7 | 56 | 26 | 11 | 0.27 / 1.46 / 0.62 / 0.65 | 9.84 | 3.00 | 1.75 | 2.54 |
| 3 rounds, 10% recovery | 14 | 55 | 16 | 15 | 0.39 / 1.43 / 0.57 / 0.61 | 9.29 | 3.00 | 1.75 | 2.68 |
| 7 rounds, 10% recovery | 7 | 56 | 26 | 11 | 0.27 / 1.46 / 0.62 / 0.65 | 9.84 | 3.00 | 1.75 | 2.54 |
| 5 rounds, 0% survivor recovery | 11 | 55 | 22 | 12 | 0.29 / 1.44 / 0.56 / 0.71 | 9.82 | 3.00 | 1.75 | 2.55 |
| 5 rounds, 20% survivor recovery | 12 | 49 | 24 | 15 | 0.29 / 1.36 / 0.65 / 0.70 | 9.84 | 3.00 | 1.75 | 2.54 |

All configurations completed three tournaments in all 100 circuits and produced a champion in every circuit. After the recovery correction, the 300 default matches ended after rounds 1–5 respectively 2, 35, 196, 62, and 5 times. No default-policy match needed more than five rounds, so raising the cap to seven did not affect this batch. With a three-round cap, the corresponding counts were 1, 39, and 260.

## Interpretation

The largest signal is lead asymmetry: Saman won 56 of 100 default circuits and averaged 1.46 tournament wins, while Ethan won 7 and averaged 0.27. This is strong evidence that the current lead skills, target selection, combat resolution, or their interaction with the AI policy need investigation. It does not establish that Saman is always dominant for a human player; this is a single deterministic AI policy and a 100-seed sample.

The tested recovery settings changed some placements but did not remove the lead skew. The three-round cap shortened many matches and reduced average knockouts slightly, but changed the overall champion distribution only modestly. The seven-round cap added no rounds in this sample because all default-policy matches concluded by round five.

Every contestant averaged the three-companion limit after preparation. This suggests the current 60-tick policy and resource layout do not create enough recruitment scarcity in these simulations to keep parties differentiated. Average equipped items (1.75) show some item acquisition, but this alone does not establish useful gear diversity or meaningful denial.

## Limits and next experiment

- The agent policy is deterministic and shared across competitors; it does not model human adaptation, player mistakes, or a range of opponent styles.
- This batch measures one seed window, not a confidence interval or a broad estimate of all possible random runs.
- Champion counts combine tournament combat and circuit scoring, so they do not isolate the source of Saman's advantage.
- Average party size and item count do not measure composition diversity, item value, or whether contested nodes affect winner outcomes.
- This batch is not a defensive/healing exploit test. Finite healing charges and recovery rules have focused unit coverage, but strategic policy comparisons remain outstanding.

Next, log per-lead damage taken/dealt, weakness hits, squad composition, resource claims, and elimination round; then compare several independently defined policies (aggressive, defensive, healer-priority) over a larger seed range. Keep the current rules until that evidence identifies a focused change.
