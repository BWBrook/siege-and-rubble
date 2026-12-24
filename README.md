# Siege and Rubble

A 3D tabletop siege game for two players sharing one computer or phone, in the
style of a 1980s plastic miniatures set. Take turns to skid discs across the
living-room rug from a crossbow, or lob them from a catapult, at the other
side's fort.

- Each soldier you knock over scores 10, and the leader 20.
- The enemy's treasure lies under their tower. Clear the tower away and land a
  disc on the gold square to score 30 and end the game at once.
- The game also ends if one side has nobody left standing.
- The higher total wins, so a good lead in figures can beat the treasure.

## Play

You need [Node.js](https://nodejs.org) 22 or later.

```sh
git clone https://github.com/BWBrook/siege-and-rubble.git
cd siege-and-rubble
npm install
npm run dev
```

Open the address it prints, usually http://localhost:5173. The page reloads by
itself when you save a change to the code.

`npm run build` packs the whole game into one file, `dist/index.html`, which
you can open by double-clicking it.

Each shot takes two separate actions: aim, then power.

| Action | Mouse or touch | Keyboard |
| --- | --- | --- |
| Aim | Drag on the scene, or use the arrow buttons for fine changes | Arrow keys |
| Fire | Pull the power handle down, then let go | Hold Space, then let go |
| Cancel a pull | Push the handle back up | Escape |
| Choose a weapon | Buttons | 1 crossbow, 2 catapult |
| Look at the enemy fort | Button | V |

Each weapon remembers its last aim, and a mark on the power track shows how hard
you last fired it, so you can correct from shot to shot. Figures behind walls
show as bright outlines, and white pointers pick out the last two.

A figure is out if it is lying down, or leaning a long way, when the rubble
settles. One that lands on its feet is still in the game.

## Customise

[`src/config.ts`](src/config.ts) holds the team names and colours, the fort
layout, the weapons, the points and the rules. For example, add a figure or a wall by adding
a line to `FORT`, or make the game harder by setting `aimGuide` to `0`.

## How the code fits together

| File | Job |
| --- | --- |
| `src/config.ts` | Everything you are likely to want to change |
| `src/layout.ts` | Turns a fort description into blocks, tower drums and figures |
| `src/ballistics.ts` | Launch speed and the aiming guide |
| `src/input.ts`, `drag.ts` | Mouse, touch and keyboard control |
| `src/sim.ts` | The physical world, using [Rapier](https://rapier.rs) |
| `src/match.ts` | Turns, points and how the game ends |
| `src/view.ts`, `models.ts`, `room.ts` | Drawing, using [Three.js](https://threejs.org) |
| `src/hud.ts`, `sound.ts`, `main.ts` | Controls, messages, sounds and the main loop |

`npm test` runs the physics and rules without a browser. It checks, among other
things, that the forts stand up by themselves, so run it after changing a layout.

## Credits

Inspired by *Crossbows and Catapults*, the 1980s tabletop game. This is an
independent project with its own name, code and artwork, and is not connected
with that game's owners.
