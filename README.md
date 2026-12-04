# CUBE: The Four Fractured Realities

An open-world battle royale that runs in the browser. Twenty players drop from a party blimp over the neon city of Vice. You loot chests, build cover, steal cars and outrun the shrinking reality storm. Last one standing holds the Cube.

Play: https://cube.carnival.science

## Playing

Use a desktop browser with a keyboard and mouse. Click the game to capture the mouse, and press Esc to pause.

| Keys | Action |
| --- | --- |
| WASD, Shift, Space | Move, sprint, jump / skydive / glide |
| Mouse | Look, shoot (left), aim down sights (right) |
| 1–6, R | Pickaxe and item slots, reload |
| Q, then Z / X / C | Build mode: wall, floor, ramp (10 scrap each) |
| E / F | Open chests, pick up, shop / enter or exit vehicles |
| M, Esc | Map, pause |

Crew: Ethan, Saman, Kevin, Nathan and Brendan.

## Project layout

- `src/head.html`: page markup and styles (`__COVER__` is replaced with the poster).
- `src/game.js`: the game itself (weapons, building, vehicles, police, storm, bots, HUD).
- `src/three.html`: three.js r160, inlined.
- `src/models.html`: the city, cars and crew models.
- `site/`: what Netlify serves (`index.html` is built, plus `poster.jpg`).

After editing anything in `src/`, rebuild with:

```sh
./build.sh
```

Commit `site/index.html` along with your source changes. Netlify publishes `site/` as it is, with no build step.
