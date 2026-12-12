# Ashring art guide

How to replace the built-in characters, monsters, weapons, effects and scenery with your own Aseprite art.

## How it works

```
art-src/skeleton.aseprite   →  npm run art  →  client/art/skeleton.png + skeleton.json  →  bundled into the game
```

- You draw in Aseprite and save `.aseprite` files in `art-src/`. These are your editable sources.
- `npm run art` exports each one as a sprite sheet (PNG) plus Aseprite's JSON data (frames, tags and slices) into `client/art/`.
- The game picks up every sheet in `client/art/` automatically. **The file name decides what it replaces.** Anything you haven't drawn yet keeps using the built-in art, so you can replace things one at a time.
- Players can't change the art. It only comes from the repo.

## Your workflow (Windows)

One-time setup:

1. Install **[GitHub Desktop](https://desktop.github.com/)** and sign in. Then **File → Clone repository → mrbowes/ashring**. It suggests `Documents\GitHub\ashring`, which is fine.
2. Install **[Node.js](https://nodejs.org/)**, the LTS version.
3. In GitHub Desktop, choose **Repository → Open in Command Prompt** (or PowerShell), then run:
   ```
   npm install
   ```

Each time you work on art:

1. In GitHub Desktop, create a branch (**Branch → New branch**), for example `art-skeleton`.
2. Start the game locally:
   ```
   npm run dev:client
   ```
   Open http://localhost:5173 and play Solo. Leave this running.
3. Draw in Aseprite and save into `art-src/` (for example `art-src/skeleton.aseprite`).
4. In a second Command Prompt, run:
   ```
   npm run art
   ```
   (or `npm run art skeleton` for one file). The browser reloads with your art.
5. When you're happy, commit in GitHub Desktop (both `art-src/` and `client/art/` files), push, and open a pull request.
6. Cloudflare posts a **preview link** on the pull request, so you can try it before it goes live. Merge to publish.

`npm run art` looks for Aseprite in the usual install folders, your Steam libraries and the Windows registry. If it still says it can't find it, tell it where Aseprite is, once:

1. Find `Aseprite.exe`. (Steam: right-click Aseprite in your library → **Manage → Browse local files**.)
2. Shift + right-click `Aseprite.exe` → **Copy as path**.
3. In PowerShell in the repo folder, type `Set-Content .aseprite-path ` (with a space at the end), paste, and press Enter:
   ```
   Set-Content .aseprite-path "C:\Program Files\Aseprite\Aseprite.exe"
   ```

That saves the path in `.aseprite-path`, which stays on your computer (it isn't committed).

**Without the script:** use Aseprite's **File → Export Sprite Sheet** with these settings, and save the PNG and JSON into `client/art/` with the slot's name:

- Layout: **Sheet type: By Rows** (any layout works)
- Sprite: **Layers: Visible layers**, Frames: All frames
- Borders: no trim, no padding
- Output: **Output File ✓** (`name.png`), **JSON Data ✓** (`name.json`), **Array**, Meta: **Tags ✓ Slices ✓**

For an armor layer, export twice: once with the Armor layer hidden (`name.png`), then once with only the Armor layer visible (`name.armor.png`).

## Rules for every sprite

- **Scale:** draw 1:1. One art pixel becomes one game pixel, which is 2–3 screen pixels depending on window size. Don't upscale your art. One art pixel is about 2.5 world units, so a character (14 units wide in the game rules) is about 12 px across the body.
- **Facing:** draw characters and monsters side-on, **facing right**. The game mirrors them to face left.
- **Background:** transparent.
- **Feet:** the character's feet go at the **bottom centre** of the canvas. If they aren't there, add a slice named `feet` and set its pivot (see Slices).
- **All frames the same canvas size.** The base sheet and its armor layer must also match.
- **Frame timing:** set frame durations in Aseprite (the timeline's Frame Properties). The game uses them as they are.
- **Look:** the game is dark, lit by torchlight, and tinted from grey (the 50 ring) to blood red (the 100 ring). Keep strong silhouettes and a dark 1 px outline so sprites read against the floor. Very dark colours vanish, so check in the game.
- **Templates:** `art-templates/` has today's built-in art as PNGs at in-game size. Open one in Aseprite as a reference layer to match proportions. `art-templates/example/` has a small animated example (player with an armor layer, a skeleton and a sword) in the exact export format.

## Animation tags

Name your Aseprite tags exactly as below. Missing tags fall back to the next one in the list, then to `idle`. A sheet with no tags at all just loops all its frames.

**Characters** (the player and rivals):

| Tag | When it plays | Plays |
|---|---|---|
| `idle` | Standing still | Loops |
| `walk` | Moving (sprint uses the same tag) | Loops |
| `attack-sword`, `attack-mace`, `attack-bow`, `attack-staff` | Attacking with that weapon; falls back to `attack` | Once |
| `attack` | Attacking with any weapon | Once |
| `block` | Holding right click | Loops |
| `jump` | In the air | Once, holds the last frame |
| `slide` | Sliding; falls back to `jump`, then `walk` | Loops |
| `hurt` | Just took damage (about 0.12 s) | Once |
| `death` | Dying (turning to ash). The last frame stays on the ground as the ash pile. Without this tag the game crumbles your idle frame into ash itself. | Once |

**The death animation (turning to ash).** Characters turn to ash when they die. Until you draw a `death` tag, the game does it for you from your idle frame: the body flares orange, greys, and crumbles from the head down into a pile. To draw your own:

- Add a `death` tag to the character's file (player.aseprite, and rival.aseprite for the other characters). Keep it on the same canvas as the other animations, feet at the bottom centre.
- Aim for **1–2.4 seconds** in total, using frame durations (for example 10–16 frames at 80–150 ms). The camera holds on your death for the tag's length plus 0.6 s (at least 1.5 s, at most 3 s), then the death screen opens.
- A sequence that reads well in the dark: 1–2 frames of the body flaring bright orange, 2–3 frames greying from the outside in with a few orange ember pixels, then several frames crumbling **from the head down**, with the ash falling and heaping at the feet.
- The **last frame is the ash pile**. It stays on the ground for about 40 seconds and then fades, so make it a low mound a little wider than the feet. A couple of dull orange pixels in it look like dying embers.
- Draw the falling ash as pixels inside the canvas; anything outside it is cut off. If the pile is wider than the body, widen the whole canvas (every animation shares it).
- The Armor layers are hidden during `death`. Draw any armor you want in the crumble on the main layers of those frames, or leave the Armor layers' `death` frames empty.
- The game adds the ember light and the crumbling sound, so you only draw the sprite.

**Monsters:**

| Tag | When it plays | Plays |
|---|---|---|
| `idle` | No target | Loops |
| `walk` | Moving | Loops |
| `windup` | The 0.3 s warning before a melee hit; make it readable, since players dodge on it | Once |
| `attack` | The swing (about 0.45 s after the windup), or firing for ranged monsters | Once |
| `hurt` | Just took damage | Once |
| `stun` | Stunned by Earthshatter or a parry; falls back to `hurt` | Loops |
| `death` | Dying; the last frame stays as the corpse | Once |

If a sheet has a `hurt` tag, the game won't flash the sprite white when it's hit; your animation is used instead. Without `death`, the corpse is the first frame, darkened and laid on its side.

## Slices

Add slices in Aseprite with the Slice tool, then set a **pivot** in Slice Properties. Slices can move per frame (Aseprite keys).

| Slice | On | Meaning |
|---|---|---|
| `feet` | Characters, monsters | The point that stands on the ground. Default: bottom centre. |
| `hand` | Characters | Where the weapon is held. Move it per frame to make attacks swing. Default: chest height, in front. |
| `grip` | Weapons | The point of the weapon that sits in the hand. Default: left edge, centre. |

## Armor layers

Characters and armored monsters can have armor drawn separately, on a layer named **Armor** in the same file. `npm run art` exports it as `<name>.armor.png`, which is drawn on top of the body only **while armor lasts**. When the player's armor pips run out, or a monster's armor is broken, it disappears.

For magic armor (characters only), add more layers to the same file, all optional:

| Layer | Exported as | Shown when wearing |
|---|---|---|
| `Armor` | `<name>.armor` | Plain armor, and any magic armor you haven't drawn |
| `Armor-r1` | `<name>.armor-r1` | Magic armor (blue) |
| `Armor-r2` | `<name>.armor-r2` | Rare armor (purple) |
| `Armor-r3` | `<name>.armor-r3` | Legendary armor (gold) |

The game always adds a 1-pixel outline in blue, purple or gold around magic armor, so you don't need to draw one. You can still use the colour in your armor itself (gold trim on the legendary set, say).

Give every armor layer the same tags and frame count as the body. Hide the armor layers while you work on the body; the export takes care of separating them.

## Slots

### Characters

| File name | What | Template size |
|---|---|---|
| `player` | The player, any class | 26 × 34 |
| `player-brawler`, `player-mage`, `player-archer`, `player-custom` | The player for one class (used instead of `player` if present) | 26 × 34 |
| `rival` | The AI rivals and other players | 26 × 34 |

A canvas of about **32 × 40** gives room for animation.

### Monsters

| File name | Monster | Rings | Template size | Notes |
|---|---|---|---|---|
| `skeleton` | Skeleton | 50 | 26 × 34 | |
| `goblin` | Goblin | 50, 60 | 21 × 27 | Small, fast |
| `archer` | Skeleton Archer | 60–80 | 26 × 34 | Ranged: `attack` is firing |
| `zombie` | Rotting Zombie | 60, 70 | 26 × 34 | Slow |
| `orc` | Orc Brute | 70, 80 | 30 × 39 | Armored |
| `ghoul` | Ghoul | 70 | 26 × 34 | Very fast |
| `knight` | Hollow Knight | 80, 90 | 26 × 34 | Heavily armored |
| `wraith` | Wraith | 80, 100 | 26 × 34 | Floats (the game bobs it); ranged magic |
| `troll` | Cave Troll | 90, 100 | 45 × 51 | Huge |
| `imp` | Fire Imp | 90 | 24 × 27 | Ranged fire |
| `demon` | Pit Fiend | 90, 100 | 51 × 58 | Huge, armored |
| `dk` | Death Knight | 100 | 34 × 44 | Heavily armored |

Draw monsters at the size they should appear. Minibosses use the same art at 1.5× with a red glow. For armored monsters, an Armor layer looks great when the armor breaks.

### Weapons

| File name | What |
|---|---|
| `weapon-sword`, `weapon-mace`, `weapon-bow`, `weapon-staff` | That weapon type, all tiers |
| `weapon-sword-0` … `weapon-sword-3` (same for mace, bow, staff) | One tier: 0 Basic, 1 Greater, 2 Master, 3 Grandmaster. Used instead of the type's file if present. |
| `weapon-sword-r1` … `weapon-sword-r3` (same for the others) | Magic, Rare or Legendary version, any tier |

- Draw the weapon **pointing right**, with a `grip` slice where the hand holds it.
- The game rotates it toward the mouse and through melee swings, and flips it when aiming left.
- Suggested sizes: sword about 22 × 7, mace 20 × 9, bow 10 × 22 (the bow's belly toward the right), staff 26 × 7.
- The same art is used for weapons lying on the ground.
- Multiple frames loop (for example a glowing rune blade).
- **Magic versions:** `weapon-<type>-r1`, `-r2`, `-r3` (any tier), or `weapon-<type>-<tier>-r<rarity>` for one tier. The game looks for the most specific name first: `weapon-sword-2-r3`, then `weapon-sword-r3`, then `weapon-sword-2`, then `weapon-sword`. Magic weapons always get a blue, purple or gold outline, and elemental ones a fire, ice or poison glow, so plain art works for them too.
- **Your own swing:** give a melee weapon a tag named `swing`. While attacking, the game plays it across the swing (about 0.17 s, so 3–6 frames), pointed at the target, **instead of** rotating the weapon through the arc. Draw the blade sweeping from behind (top of the canvas) to in front (bottom), keeping the `grip` slice on the hand.

### Projectiles

`proj-arrow` (arrows and bolts from crossbows), `proj-bolt` (staff magic), `proj-fire` (Fire Nova and fire imps), `proj-orb` (wraith magic).

- Draw them **pointing right**, centred on the canvas. They're rotated to their direction and loop.
- Arrows about 12 × 3, orbs about 8 × 8.

### Effects (drawn on the floor)

These are square sprites drawn flat on the ground, stretched to the effect's size. The frames play once across the effect's lifetime, so frame durations don't matter. A canvas of 48–96 px square works.

| File name | Effect | Size in game | Lasts |
|---|---|---|---|
| `fx-arc` | Melee swing trail. Draw it as an arc opening to the right; it's rotated to the swing. | Weapon reach | 0.14 s |
| `fx-spin` | Whirlwind (sword special) | 110–250 radius | 0.4 s |
| `fx-shock` | Earthshatter (mace special) | 140–320 radius | 0.5 s |
| `fx-blast` | Fire Nova explosion | 60–90 radius | 0.3 s |
| `fx-nova` | Blood Nova | 210 radius | 0.5 s |
| `fx-puff` | Shadow Step departure and arrival | 50–90 radius | 0.4 s |
| `fx-parry` | Parry burst | 190 radius | 0.45 s |
| `fx-fire` | Fire weapon burst | 55–75 radius | 0.45 s |
| `fx-ice` | Ice weapon burst | 55–75 radius | 0.45 s |
| `fx-poison` | Poison weapon burst | 55–75 radius | 0.45 s |

**Status effects** loop on a character while it lasts, anchored at the feet like a character (draw them on a canvas the size of a character, about 32 × 40, with the effect around the body and a transparent middle):

| File name | Shown while |
|---|---|
| `status-burn` | Burning (3 s) |
| `status-poison` | Poisoned (5 s) |
| `status-chill` | Slowed by ice (2–3 s) |

The game also washes the body in orange, green or pale blue while the effect lasts, so keep these light: a few flames, bubbles or ice shards.

### Items

| File name | Item |
|---|---|
| `item-potion-health` | Health potion |
| `item-potion-mana` | Mana potion |
| `item-armor` | Armor drop |
| `item-armor-r1` … `item-armor-r3` | Magic, rare and legendary armor drops (else `item-armor` with an outline) |

Anchored at the bottom centre. About 10 × 12.

### Cover obstacles

`obs-<kind>`, one sheet per kind. **Each frame is a variant** and the game picks one per obstacle. If the sheet has an `idle` tag it animates instead, each obstacle starting at a different point; that's good for the beating heart.

| File name | Rings | Size (collision radius) |
|---|---|---|
| `obs-pillar`, `obs-column`, `obs-tomb`, `obs-bones` | 50, 60 | 16–30 |
| `obs-cage`, `obs-sarc` | 60, 70 | 20–30 |
| `obs-ribs`, `obs-altar`, `obs-fleshpillar` | 70, 80 | 20–36 |
| `obs-spike`, `obs-maiden`, `obs-hooks` | 80, 90 | 16–28 |
| `obs-eyestalk`, `obs-tumor`, `obs-teeth` | 90, 100 | 20–36 |
| `obs-heart`, `obs-faces`, `obs-spine` | 100 | 20–40 |

The collision radius is in world units. The base of the sprite should be about that many pixels wide; for example, a radius-24 pillar is about 24 px wide at the bottom. Obstacles go see-through when the player walks behind them.

### Floor and walls

| File name | What | Size |
|---|---|---|
| `tile-floor-50` … `tile-floor-100` | Floor of each ring | Square, 28 × 28 recommended |
| `tile-wall-60` … `tile-wall-100` | Brick face of the wall on the inner side of that ring (60 = the 50/60 wall) | 32 × 32 |
| `tile-wall-edge` | The outer wall of the 100 ring | 32 × 32 |

Each frame is a variant, picked at random per tile. Repeat a plain frame several times to make it more common than a detailed one. Tiles must repeat seamlessly.

## Not replaceable yet

The HUD and title screen, blood and gibs, torches, Chain Lightning, Spectral Blades and the glowing monster eyes (eyes only glow on built-in art; draw your own bright eye pixels). Ask if you want any of these opened up.

## Checklist before a pull request

- [ ] The file name matches a slot in this guide, in lower case.
- [ ] It faces right, has a transparent background, and the feet are at the bottom centre (or a `feet` slice).
- [ ] Tags are named as above; the Armor layers (if any) have the same frames as the body.
- [ ] Checked in the game in **both views** (press V) and in a dark ring and a red ring.
- [ ] `art-src/*.aseprite` and the exported `client/art/*` files are both committed.
