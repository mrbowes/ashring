# Side-scroller prototype

A side-view version of Ashring, to compare with the top-down game. Open it from the title screen (**Try the side-scroller prototype**) or at `side.html` (locally http://localhost:5173/side.html).

## What's in it

- **The world** is a long hall seen from the side. You start in the middle of the 50 ring. A gate on each side leads out into the 60 ring; the gates to the 70 ring are sealed in the prototype. Each run makes a new layout from a seed.
- **Flat levels with cover:** stone blocks to hide behind and step up on, pillars to jump over, and ledges you can jump up through and drop down from (down + jump).
- **Movement:** run, jump (hold for a higher jump; there's a short grace period after running off an edge and a buffer before landing), slide (low and fast, so arrows and bolts pass over you), sprint.
- **Combat:** swords and maces strike the way you face; with a mouse you face the pointer. Bows and staves aim freely with the mouse or the right stick. Arrows arc and stick in walls. Block (right-click or LT) and the timed parry work as in the main game.
- **Monsters:** skeletons and goblins in the 50 ring; goblins, skeleton archers and rotting zombies in the 60 ring, plus a miniboss on each side. They patrol, notice you when they can see you, chase, hop up steps and ledges, and show a red mark as they wind up a blow. Archers keep their distance and lob arrows at you.
- **The same rules:** hit and dodge chances, damage, armor, skills rising with use (capped by ring), stats rising with use, magic weapons and armor with outlines, fire/ice/poison, potions, score for kills, turning to ash when you die.
- **Not in it yet:** saving (skills gained here aren't kept), weapon specials and bonus abilities, boons, AI rivals and other players, the rings past 60, the map, and the character sheet.

## Controls

| | Keyboard and mouse | Controller |
|---|---|---|
| Run | A / D | Left stick |
| Jump | Space or W | A |
| Drop off a ledge | S + jump | Down + A |
| Slide | C | B |
| Aim (bow and staff) | Mouse | Right stick |
| Attack | Click | RT |
| Block, tap to parry | Right-click | LT |
| Sprint | Shift | L3 |
| Pick up | G | X |
| Health / mana potion | Q / F | LB / D-pad up |
| Pause | Esc | Menu |

Keys follow the same bindings system as the main game but are saved separately for the prototype.

## Art

The prototype uses the same Aseprite files as the main game, drawn 1:1, so side-on character art made for the main game works here unchanged:

- `player`, `player-<class>`, the monster names, their `.armor` layers and the animation tags (`idle`, `walk`, `jump`, `slide`, `block`, `attack-<weapon>`, `hurt`, `death`; monsters also `windup` and `stun`).
- The `hand` slice positions the weapon; weapons use `grip` and the `swing` tag.
- `fx-*`, `proj-*`, `item-*` as in the main game.

Extra slots, only for the side view (all optional):

| File | What | Size |
|---|---|---|
| `side-wall-50`, `side-wall-60` | Back wall of each ring, tiled. Each frame is a variant. | 64 × 32 |
| `side-block` | Stone blocks and pillars, tiled | 16 × 16 |

## Tuning

Feel numbers are in one place, `SIDE` at the top of `shared/side/sim.js` (run speed, acceleration, jump grace times, slide length, melee reach, arrow speed and drop, monster speed, sight range, how many monsters). Jump height and gravity are in `shared/side/level.js`, along with the ring lengths.

## Code

- `shared/side/level.js`: level generation and platform physics.
- `shared/side/sim.js`: the rules for one player and the monsters, reusing `shared/constants.js`, `magic.js` and `scores.js`.
- `client/side.html`, `client/src/side/main.js`: drawing, sound, input and menus. Built-in sprites come from `client/src/sprites.js`, now shared with the main game.
