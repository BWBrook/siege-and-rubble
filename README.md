<p align="center">
  <img src="docs/images/banner.jpg" alt="Siege and Rubble: a blue toy fort bursts apart as a yellow disc skids into its wall, sending a soldier flying" width="100%">
</p>

<p align="center">
  <b>Two forts. One living-room rug. Knock the other one down.</b><br>
  A 3D tabletop siege game for two players, in the spirit of 1980s plastic miniatures.
</p>

<p align="center">
  <a href="https://bwbrook.github.io/siege-and-rubble/"><img src="docs/images/play-now.png" alt="Play now" width="240"></a><br>
  <sub>Free, in your browser, on a computer, phone or handheld. Nothing to install.</sub>
</p>

<p align="center">
  <a href="#play-it">Play it</a> ·
  <a href="#how-to-win">How to win</a> ·
  <a href="#controls">Controls</a> ·
  <a href="#make-it-your-own">Make it your own</a> ·
  <a href="#under-the-hood">Under the hood</a>
</p>

Take turns to fire chunky plastic discs at your opponent's fort. Every block,
tower drum and soldier is a real physical object, so walls sag, towers topple
and no two shots bring down quite the same rubble.

<p align="center">
  <img src="docs/images/gameplay.webp" alt="Three shots from a match: a crossbow breaks open the blue fort, a catapult knocks soldiers off the yellow one, and a last disc skids onto the treasure" width="720">
</p>

## Pick your weapon

<table>
  <tr>
    <td width="50%"><img src="docs/images/crossbow.jpg" alt="The crossbow, loaded with a yellow disc"></td>
    <td width="50%"><img src="docs/images/catapult.jpg" alt="The catapult, with its arm pulled back"></td>
  </tr>
  <tr>
    <td valign="top"><b>Crossbow.</b> Fast, flat and brutal. Skids a disc across the rug to smash the wall out from under the defenders.</td>
    <td valign="top"><b>Catapult.</b> Slow, high and sneaky. Lobs a tumbling disc over the wall to pick off whoever is hiding behind it.</td>
  </tr>
</table>

## Play it

**[Play it in your browser](https://bwbrook.github.io/siege-and-rubble/).** All you
need is somebody to beat. Pass the mouse or phone back and forth between shots.

To run your own copy, which you can then [customise](#make-it-your-own), you need
[Node.js](https://nodejs.org) 22 or later:

```sh
git clone https://github.com/BWBrook/siege-and-rubble.git
cd siege-and-rubble
npm install
npm run dev
```

Open the address it prints, usually http://localhost:5173.

**Want a copy to keep?** `npm run build` packs the whole game into one file,
`dist/index.html`. Double-click it to play.

## How to win

| Target | Points |
| --- | ---: |
| Soldier knocked over | 10 |
| Leader knocked over | 20 |
| Disc on the enemy's treasure | 30, and the game ends at once |

The treasure is a gold square hidden under the enemy's tower, so you have to
clear the tower away before you can land on it. The game also ends when one side
has nobody left standing.

**The higher total wins, however the game ends.** Grab the treasure while you are
too far behind and you hand your opponent the victory.

A figure is out if it is lying down, or leaning a long way, when the rubble
settles. One that lands on its feet fights on.

<p align="center">
  <img src="docs/images/result.jpg" alt="The final tally: Amber wins by 90 points to 50 after landing on the treasure on shot 5" width="720">
</p>

## Controls

Every shot is two separate actions: **aim**, then **power**.

| Action | Mouse or touch | Keyboard | Controller |
| --- | --- | --- | --- |
| Aim | Drag on the scene, or use the arrow buttons for fine changes | Arrow keys | Left stick, or the D-pad for fine changes |
| Fire | Pull the power handle down, then let go | Hold Space, then let go | Squeeze RT for power and press A, or hold A, then let go |
| Cancel a pull | Push the handle back up | Escape | B, or let go of RT |
| Choose a weapon | Buttons | 1 crossbow, 2 catapult | LB crossbow, RB catapult |
| Look at the enemy fort | Button | V | Y |
| Start, or play again | Button | Enter | A or Start |
| Sound on or off | Button | | Select |

<table>
  <tr>
    <td width="74%"><img src="docs/images/desktop.jpg" alt="Aiming the catapult on a computer, with scores at the top and the power handle on the right"></td>
    <td width="26%"><img src="docs/images/phone.jpg" alt="Aiming the crossbow on a phone held upright"></td>
  </tr>
  <tr>
    <td align="center">On a computer</td>
    <td align="center">On a phone</td>
  </tr>
</table>

Buttons are named as on an Xbox controller. Pass one controller back and forth, or
connect one each.

<details>
<summary><b>Steam Deck and other Linux handhelds</b></summary>

These steps have not been tried on every device, so please open an issue if one
needs changing.

1. In desktop mode, install Chromium from the app store.
2. Let it see the controller by running this once in a terminal:

   ```sh
   flatpak override --user --filesystem=/run/udev:ro org.chromium.Chromium
   ```

3. In Steam, choose **Add a Non-Steam Game** and pick Chromium. Open the new
   entry's properties and add this to the end of its launch options:

   ```
   --kiosk --force-device-scale-factor=2 https://bwbrook.github.io/siege-and-rubble/
   ```

   The `2` makes the text big enough for a small 1080p screen. Try `1.25` on a Steam Deck.
4. Go back to gaming mode, choose a **Gamepad** layout for it in the controller
   settings, and play.

</details>

**Tips for new besiegers**

- Each weapon remembers its last aim, and a mark on the power track shows how
  hard you last fired it. Miss, nudge, fire again.
- Figures behind walls show as bright outlines, and white pointers pick out the
  last two.

## Make it your own

[`src/config.ts`](src/config.ts) holds the team names and colours, the fort
layout, the weapons, the points and the rules. While `npm run dev` is running,
the page reloads each time you save. Some things to try:

- **Build a bigger fort:** add a wall, tower or figure with one more line in `FORT`.
- **Play on the moon:** turn `gravity` down in `WORLD`.
- **Take off the training wheels:** set `aimGuide` to `0` to hide the aiming dots.
- **Raise the stakes:** change what the treasure is worth in `RULES`.

Run `npm test` after changing a layout. It checks, among other things, that the
forts still stand up by themselves.

## Under the hood

Written in TypeScript, with [Three.js](https://threejs.org) for the drawing,
[Rapier](https://rapier.rs) for the physics and [Vite](https://vite.dev) for the
build. The models and the rug are all made in code.

<details>
<summary><b>How the code fits together</b></summary>

| File | Job |
| --- | --- |
| `src/config.ts` | Everything you are likely to want to change |
| `src/layout.ts` | Turns a fort description into blocks, tower drums and figures |
| `src/ballistics.ts` | Launch speed and the aiming guide |
| `src/input.ts`, `drag.ts` | Mouse, touch and keyboard control |
| `src/pad.ts` | Game controller control |
| `src/sim.ts` | The physical world |
| `src/match.ts` | Turns, points and how the game ends |
| `src/view.ts`, `models.ts`, `room.ts` | Drawing the scene |
| `src/hud.ts`, `sound.ts`, `main.ts` | Controls, messages, sounds and the main loop |

`npm test` runs the physics and rules without a browser.

</details>

## Credits

Inspired by *Crossbows and Catapults*, the 1980s tabletop game. This is an
independent project with its own name, code and artwork, and is not connected
with that game's owners.

Released under the [MIT License](LICENSE).
