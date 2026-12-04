# CUBE: The Four Fractured Realities

A single-player JRPG battle royale in a district of Vice. Each run draws Ethan, Saman, Kevin, or Nathan at random. Steal a taxi, get through a police roadblock, and follow Brendan's radio calls toward the Reality Engine. Then prepare for three five-turn tournaments for Henry the Goblin's goblet. Loot and train between tournaments, field up to three companions, and carry five lives across the circuit. A knockout costs one life and ends that match; the squad with the most health wins. Most tournament wins take Henry the Goblet, with cumulative health as the tiebreaker.

Party recruits and their moves draw from Persona 3, Persona 4, Persona 5, Like a Dragon, Destiny 2, and Undertale. Loot can improve attack, defense, party support, health, ammo, or Cube powers.

Play the local build by serving the `site/` directory, for example with `python3 -m http.server 8000 -d site` and opening `http://localhost:8000`. The production URL is https://cube.carnival.science.

## Controls

| | Desktop | Touch |
| --- | --- | --- |
| Walk or drive | WASD | Left stick |
| Look | Click the street, then move the mouse. Arrow keys also work. | Drag the street |
| Interact | E or click the prompt | Tap the prompt |
| Enter or exit a car | F | Vehicle button |
| Sprint / handbrake | Shift / Space | Hold Sprint / Brake |
| Battle | Select a target, a position, and a command | Tap the same controls |
| Pause | Esc or Pause | Pause |

Move once per turn. A successful weakness hit grants one extra action that turn. Your companions act automatically during tournaments. Gun attacks deal less damage to a target in cover, and strikes require close range. Heal before your turn ends if the enemy's next attack could finish you.

## Project layout

- `src/head.html` contains the menus, HUD, and battle controls.
- `src/game.js` contains exploration, vehicles, encounters, and the storm.
- `src/three.html` and `src/models.html` contain the renderer library and Vice assets.
- `site/` contains the files Netlify publishes.

Run `./build.sh` after editing source and commit the generated `site/index.html` alongside the changes. Netlify publishes `site/` as it is.
