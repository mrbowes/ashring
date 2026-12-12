# Ashring gameplay rules

This is the design source of truth for how Ashring plays. Change the rules here first, then update the code to match.

Most numbers live in two files:
- `shared/constants.js` holds rings, weapons, monsters, classes, boons and the formulas for hit chance, dodge and sight.
- `shared/sim.js` holds everything else: damage, skill gain, spawning, loot and the AI.

Where this document gives a formula, the code uses the same one. Every change that alters a rule should update both.

---

> **Online rooms are switched off for now** (`ONLINE_ENABLED` in `client/src/config.js`) while single-player is polished. Everything below applies to Solo; the online rules are unchanged and come back when the switch is turned on.

## 1. The loop

Players join a room of up to 50 people. Everyone starts in the 50 ring at the center of a circular crypt and fights outward through harder rings. Skills and stats rise slowly as you use them, and they persist on your profile. Every 2 hours the world wipes. Gear, potions, boons and kills reset, but skills and stats stay.

There is no win condition. It's a sandbox until the next wipe, ranked by the leaderboard.

## 2. The world

| Ring | Name | Outer edge (world units) | Monsters |
|---|---|---|---|
| 50 | The Ossuary | 700 | 28 |
| 60 | Goblin Warrens | 1500 | 45 |
| 70 | Drowned Crypt | 2400 | 55 |
| 80 | Iron Catacombs | 3400 | 62 |
| 90 | The Hellforge | 4500 | 66 |
| 100 | Throne of Ruin | 5700 | 66 |

- A wall separates each pair of neighbouring rings.
- Each wall has doorways about 128 units wide, spread around it at random every wipe. Bigger walls have more: **2** between the 50/60 and 60/70 rings, **3** at 70/80 and 80/90, and **4** at 90/100. Torches mark them, and you can see their glow from far off.
- The outer wall of the 100 ring has no doors.
- **The 50 ring is a safe zone.** Players can't hurt each other there. Monsters still attack.
- Monsters stay inside the ring they spawned in. A doorway is an escape route.
- **Vision:** you see a cone in front of you plus a small pool of light around you. Everything else is dark.
  - Cone length is 320 + 4.5 × Sight.
  - Cone half-angle is 0.62 + 0.003 × Sight radians, about 36° at Sight 0.
  - The light around you has a radius of about 135.
  - Monsters' eyes glow in the dark.
- **Look of each ring:** colour shifts from pure grey to deep blood red as you go out.
  - 50: grey stone, bones and skulls.
  - 60: grey with red stains and smears.
  - 70: reddish stone with dark veins and bone.
  - 80: deeper red, drain grates oozing blood, teeth.
  - 90: flesh growing over the floor, pustules, red veins.
  - 100: blood pools, watching eyes, dripping ceilings, and the whole screen pulses like a heartbeat.
  - Blood drips from above from the 80 ring outward.
- **Cover obstacles:** every ring is scattered with obstacles you can hide behind, about one per 60,000 square units of floor, placed fresh every wipe.
  - They block movement, arrows, bolts and spells for everyone. Fire Nova fireballs burst on them.
  - Each ring has its own, stranger the deeper you go:
    - 50: pillars, broken columns, tombstones, bone piles.
    - 60: blood-stained pillars, cages with skeletons, sarcophagi, tombstones.
    - 70: giant ribcages, bloody altars, stone pillars overgrown with flesh, cages.
    - 80: impaled corpses on spikes, iron maidens, meat-hook racks, ribcages.
    - 90: fleshy stalks covered in eyes, pulsing tumors, mounds of teeth, spikes.
    - 100: giant beating hearts, pillars of screaming faces, spine obelisks, eyestalks, tumors.
  - Doorways and the spawn area are always kept clear, and obstacles leave walking gaps between them.
  - The same layout is built from one random seed on the server and in every browser.
- **Wipe:** every 2 hours the doors and obstacles move, all monsters and items are cleared, everyone respawns in the 50 ring, and the per-wipe leaderboard resets.

## 3. Characters

- **Profile or guest.** Profiles keep skills and stats. Guests lose everything when they leave. Whether guests should keep progress is still open.
- **Creation:** 100 skill points and 100 stat points, with a maximum of 50 in any one. The server clamps any build that breaks these rules.

| Class | Skills | Stats | Starting weapon |
|---|---|---|---|
| Brawler | Swords 50, Macing 50 | Str 50, Dex 25, Speed 25 | Shortsword |
| Mage | Magery 50, Healing 50 | Int 50, Luck 25, Speed 25 | Gnarled Staff |
| Archer | Archery 50, Sight 50 | Dex 50, Luck 25, Speed 25 | Shortbow |
| Custom | Any split | Any split | Any |

- **Starting loadout:** a Basic weapon of your choice (sword, mace, staff or bow), 2 health potions, 1 mana potion, and armor that lasts 6 hits.

## 4. Skills (0–100)

| Skill | Used for | Notes |
|---|---|---|
| Swords | Swords | +30% damage against flesh monsters |
| Macing | Maces | +35% damage against armored monsters. Strips armor 3× faster. |
| Archery | Bows and crossbows | |
| Magery | Staves | Spells ignore most monster armor |
| Healing | Potions and regeneration | Each point adds 0.7 health per potion and 0.012 HP/s regeneration |
| Sight | Vision | Longer and wider sight cone |

**Effect of a weapon skill:**
- Hit chance = 10% + 0.75% × skill + 0.15% × Dex, kept between 5% and 98%.
- Damage multiplier = 0.4 + skill / 100.
- Weapon skill also scales special attacks (section 7).

**Gaining skills:**
- Each attack on a target is a chance to gain **+0.1**. Misses count too.
- Chance = 35% × (1 − skill / 115), doubled against bosses and players.
- **Healing** gains when you drink a health potion (double chance), and every 6 s while you're below 95% health (half chance).
- **Sight** gains every 4 s while a monster is in your vision cone (30% of the normal chance).
- **Ring cap:** you can't raise a skill above the level of the ring you're standing in. Going from 70 to 71 needs the 80 ring. Reaching 100 needs the 100 ring. The game tells you once per skill and ring when you've hit the cap.
- From 50 to 100 is roughly 5,000 attacks, meant to take hours.

## 5. Stats (0–100)

| Stat | Effects |
|---|---|
| Strength | Melee damage ×(1 + Str/180), max health, physical defense, health regen, max stamina |
| Dexterity | Hit chance, dodge, max stamina, stamina regen, bow damage ×(1 + Dex/220) |
| Intelligence | Max mana, staff damage ×(1 + Int/180), spell defense, health and mana regen |
| Luck | Crit chance, dodge, mana regen |
| Speed | Move speed, dodging, especially against projectiles |

**Gaining stats:** each event below is a chance to gain +0.1. The maximum is 100.

| Activity | Chance per event |
|---|---|
| Melee hit (sword or mace) | Str 5%, Dex 2% |
| Staff attack | Int 5%, Luck 2% |
| Bow attack | Dex 5%, Luck 2% |
| Every 320 units moved | Speed 25% (50% while sprinting), Dex 8% |

## 6. Derived numbers

| | Formula |
|---|---|
| Max health | 80 + 1.2 × Str |
| Max mana | 30 + 1.4 × Int |
| Max stamina | 60 + 0.5 × Dex + 0.3 × Str |
| Health regen per second | 0.25 + 0.007 × Str + 0.004 × Int + 0.012 × Healing |
| Mana regen per second | 1.4 + 0.05 × Int + 0.02 × Luck |
| Stamina regen per second | 10 + 0.15 × Dex. None while sprinting. |
| Move speed | 150 + 1.3 × Speed units/s |
| Crit chance | 3% + 0.3% × Luck. Crits do double damage. |
| Dodge | 0.1% × Dex + 0.15% × Luck + Speed × (0.18% against projectiles, 0.06% against melee). Max 40%. |
| Physical defense | Damage × (1 − 0.2% × Str), up to −30% |
| Spell defense | Damage × (1 − 0.25% × Int), up to −35% |

## 7. Weapons

**Tiers.** Each tier needs that weapon's skill:

| Tier | Skill needed |
|---|---|
| Basic | Anyone |
| Greater | 75 |
| Master | 90 |
| Grandmaster | 100 |

You can see a weapon you can't wield, but you can't pick it up.

| Type | Tiers | Base damage by tier | Attack time | Reach | Cost per attack |
|---|---|---|---|---|---|
| Sword | Shortsword, Broadsword, Master Katana, Grandmaster Runeblade | 10 / 16 / 24 / 34 | 0.42 s | 74, 109° arc | 6 stamina |
| Mace | Iron Club, War Mace, Master Warhammer, Grandmaster Maul | 13 / 20 / 30 / 43 | 0.62 s | 68, 86° arc | 6 stamina |
| Bow | Shortbow, Heavy Crossbow, Repeating Crossbow, Grandmaster Longbow | 9 / 14 / 21 / 30 | 0.50 s | 650 | 3 stamina |
| Staff | Gnarled Staff, Greater Staff, Master Staff, Archmage Staff | 9 / 15 / 23 / 33 | 0.55 s | 560 | 4 mana |

**Weapon levels.** A weapon can carry a level, shown as +1, +2 and so on. Each level adds 15% damage. Weapons level up when you kill a player or a miniboss, and some drop already levelled.

**Damage of one hit:**

base damage × (0.4 + skill/100) × (1 + 0.15 × weapon level) × (1 + 0.2 × Might stacks) × stat bonus, then the flesh or armor bonus, then ×2 on a crit.

**Specials (E).** One per weapon type. Each costs 25 stamina, or 25 mana for staves, and always hits.
- Cooldown = max(3, 7 − tier) seconds.
- Power = max(0.5, skill/50)² × (1 + 0.6 × tier). Power is 1 at skill 50 with a Basic weapon and about 11 at 100 with Grandmaster, so specials get extremely strong late on.

| Special | Weapon | Effect |
|---|---|---|
| Whirlwind | Sword | Hits everything within 110 + 35 × tier + 0.4 × skill, for 1.6 × power |
| Earthshatter | Mace | Radius 140 + 45 × tier + 0.5 × skill, 1.8 × power. Strips monster armor and stuns them for 1.2 + 0.4 × tier s. |
| Volley | Bow | 5 + 3 × tier arrows in a 57° fan, each 0.9 × power, each passing through 1 + tier enemies |
| Fire Nova | Staff | 8 + 5 × tier fireballs in all directions. Each explodes (radius 60 + 10 × tier) for 1.2 × power. |

## 8. Armor

- **Your armor** lasts a number of hits: 6 at the start, and armor drops raise it, giving the 5–10 hits per level from the original design. While it holds, incoming damage is ×0.55 and each hit uses one. It shows as pips above the health orb.
- **Monster armor** is shown as a grey bar.
  - While it lasts, physical hits do 50% damage and remove 1 point.
  - Maces do 80% damage and remove 3 points.
  - Spells do 80% damage and don't remove armor.
  - At 0 the monster shows "armor broken" and takes full damage.

## 9. Movement

| Action | Key | Rules |
|---|---|---|
| Move | WASD or left stick | Relative to the screen |
| Sprint | Shift | ×1.6 speed. Uses 20 stamina/s. |
| Jump | Space | 10 stamina. About 0.65 s in the air. **Melee attacks miss you in the air.** You pass over monsters. |
| Slide | C or X | 15 stamina, 0.9 s cooldown. A 0.36 s dash at 2.7× base speed. **Projectiles pass over you.** You pass through monsters and can't attack. |
| Block | Hold right click or LT | See below. You move at half speed, can't attack, sprint, jump or slide. |

**Blocking and parrying**
- Starting a block costs 8 stamina. Holding it drains 6 stamina a second, and you don't regain stamina while blocking. You need at least 5 stamina to start.
- A block covers hits from in front of you, within about 72° either side of where you aim. That includes monster swings, arrows and spells, and other players' attacks.
- **Blocked hit:** you take 20% of the damage and your armor isn't used, but you lose stamina equal to half the hit's full damage.
- **Guard break:** if a hit or the drain takes your stamina to 0, your guard breaks. You can't block for 0.8 s.
- **Parry:** if a hit lands within **0.22 s** of you starting the block, you parry it.
  - You take no damage and get 10 stamina back.
  - Every enemy within 190 units, in all directions, is thrown back 120 units and takes double the hit's damage (at least 20), increased by your Strength. Monsters are stunned for 0.6 s and their swings are cancelled.
  - Enemy arrows and spells within that radius are turned around and fly back at double strength.
  - One block can parry only one hit. Tapping again costs another 8 stamina, so spamming drains you.

## 10. Monsters

| Ring | Monsters |
|---|---|
| 50 | Skeleton, Goblin |
| 60 | Goblin, Skeleton Archer, Rotting Zombie |
| 70 | Rotting Zombie, Orc Brute, Ghoul, Skeleton Archer |
| 80 | Hollow Knight, Wraith, Orc Brute, Skeleton Archer |
| 90 | Cave Troll, Fire Imp, Hollow Knight, Pit Fiend |
| 100 | Pit Fiend, Death Knight, Wraith, Cave Troll |

| Monster | Health | Damage | Traits |
|---|---|---|---|
| Skeleton | 26 | 6 | Bone, not flesh |
| Goblin | 18 | 5 | Fast, small, flesh |
| Skeleton Archer | 22 | 7 | Ranged (360) |
| Rotting Zombie | 46 | 9 | Slow, flesh |
| Orc Brute | 58 | 12 | Armor 3, flesh |
| Ghoul | 40 | 11 | Very fast, flesh |
| Hollow Knight | 64 | 14 | Armor 8 |
| Wraith | 44 | 13 | Floats, ranged magic (330) |
| Cave Troll | 150 | 22 | Huge, flesh |
| Fire Imp | 36 | 12 | Fast, ranged fire (340), flesh |
| Pit Fiend | 190 | 28 | Huge, armor 6, flesh |
| Death Knight | 170 | 30 | Armor 14 |

**Scaling by ring.** Ring 50 = 0 through ring 100 = 5.
- Health ×(1 + 0.5 × ring).
- Damage ×(1 + 0.35 × ring).
- Armor ×(1 + 0.25 × ring).

**Difficulty** multiplies the damage monsters deal:

| Setting | Damage |
|---|---|
| Normal | ×1 |
| Hard | ×1.5 (online rooms use Hard) |
| Brutal | ×2.2 |

**Behaviour:**
- Monsters notice you within 360 + 40 × ring units. Bosses notice you 120 units farther.
- Melee monsters wind up for 0.3 s before swinging, shown as a red ring and a lunge. They attack every 0.85 s.
- Ranged monsters keep their distance and shoot every 1.25 s.
- Monsters that are hit keep chasing their attacker.
- Monsters respawn every 2 s until their ring is full again, never close to a player.

**Minibosses:**
- Every 30 s there's a 45% chance one appears in a random ring that doesn't already have one, and its arrival is announced.
- They have 6× health, 1.6× damage, 2× armor, a bigger body and a red aura.
- They always drop a weapon at +1, or +2 in the 80 ring and beyond, with better tier odds. They also drop a health and a mana potion, plus armor in the 60 ring and beyond.

## 11. Loot

| Drop (normal monster) | Chance |
|---|---|
| Potion | 12% (70% health, 30% mana) |
| Weapon | 5.5%. Random type. Levelled +1 8% of the time, +2 2%. |
| Armor (60 ring and beyond) | 2.5%. Lasts 5 + ring index (+0–1) hits. |

| Tier odds | Normal monster | Miniboss |
|---|---|---|
| Greater (70 ring and beyond) | 25% | 60% |
| Master (90 ring and beyond) | 12% | 40% |
| Grandmaster (100 ring) | 4% | 25% |

- **G** picks up potions and armor, or swaps your weapon for the one on the ground.
- Magic armor is always put on, and your old armor drops so you can swap back. Plain armor replaces weaker plain armor; otherwise it repairs 3 hits of what you wear (magic included).
- Weapon base tiers are told apart by their metal (dull iron to bright steel). Blue, purple and gold mean magic (below).
- **Potions:** Q drinks health for 30 + 0.7 × Healing. F drinks mana for 30 + 0.3 × Int. They share a 0.8 s cooldown.

## 11b. Magic weapons and armor

Any weapon or armor that drops can be magic. Magic gear is rarer the further out you go, and **never drops in the 50 ring**. Magic properties are rolled at random when the item drops. Rings are counted from the centre: ring 1 is the 50 ring (the safe zone), ring 2 the 60 ring, and so on.

| Rarity | Outline | Share of weapon and armor drops | First ring |
|---|---|---|---|
| Magic | Blue | 20% | 60 (ring 2) |
| Rare | Purple | 10% | 70 (ring 3) |
| Legendary | Gold | 5% | 80 (ring 4) |

Closer in than a rarity's first ring, a roll for it gives an ordinary item. Minibosses roll three times and keep the best.

**Weapons**

| | Magic (blue) | Rare (purple) | Legendary (gold) |
|---|---|---|---|
| Power (damage) | +5–12% | +5–12% | +20–35% |
| Speed (swing, cast, draw) | +5–10% | +5–10% | +15–25% |
| Stat bonus | +2–8 to 1–2 stats | | +1–20 to one stat |
| Skill bonus | | | +1–20 to one skill |
| Element | | Fire, Ice or Poison | Fire, Ice or Poison |

**Elements** go off on 30% of hits (Rare) or 45% (Legendary), including arrows, bolts and specials:
- A burst around the target for 50% of the hit's damage (Legendary 80%), radius 55 (Legendary 75). Others caught in it take 70% of that.
- **Fire:** then burns for 3 s at 22% of the hit's damage a second (Legendary 35%).
- **Poison:** then poisons for 5 s at 16% a second (Legendary 26%). Slower than fire, more in total.
- **Ice:** then slows by 40% for 2–3 s.
- Burning and poison **don't stack**: a new one replaces the old only if it's stronger, and restarts the clock either way. Kills by burning or poison count for whoever set them.

**Armor**

| | Magic (blue) | Rare (purple) | Legendary (gold) |
|---|---|---|---|
| Defense (less damage per hit while it holds) | 3–6% | 5–9% | 12–20% |
| Walk speed | +3–6% | +4–8% | +10–16% |
| Stat bonus | +2–8 to 1–2 stats | | |
| Regeneration | | Health +0.6–1 a second, or mana +1–2 a second | Health +2–3.5 a second, or mana +3–5 a second |

- Magic armor works **only while it holds**. When its hits run out it shatters and its magic stops; mending it (boons, killing a miniboss or player, patching with armor scraps) brings the magic back.
- Bonuses to stats and skills apply while the item is worn. They can take a value past 100. They're never saved to your profile, and skill gains and ring caps count your skill without them.
- Names: *Rare Broadsword of Flame*, *Legendary Armor of Mending* (health) or *of Insight* (mana). The character sheet (I) lists everything your gear does, and walking up to an item shows its properties.
- **What you see:** magic loot has its outline and a pillar of coloured light. A character wearing armor shows it (plain steel, or tinted with a blue, purple or gold outline for magic), so you can tell what someone's wearing. Magic weapons carry their outline, and elemental ones glow fire orange, ice blue or poison green. Burning, poisoned and chilled characters are washed in that colour, with flames, bubbles or frost.
- Dying drops your weapon and, if it's magic, your armor.

## 12. Boons (roguelite upgrades)

- After **8 kills** you choose 1 of 3 random boons. Monsters and players both count.
- Each later boon needs 4 more kills than the last: 8, 12, 16 and so on.
- Boons last until you die or the world wipes.

| Boon | Category | Effect | Weight |
|---|---|---|---|
| Butcher's Might | Performance | +20% damage (stacks) | 3 |
| Frenzy | Performance | Attack 12% faster (stacks) | 2 |
| Grave Runner | Performance | Move 10% faster (stacks) | 2 |
| Smith's Mercy | Armor | Full armor repair | 2 |
| Riveted Plates | Armor upgrade | +3 armor hits, full repair | 2 |
| Apothecary's Satchel | Supplies | +3 health, +2 mana potions | 2 |
| Moonwell | Temp buff | ×3 mana regen for 3 min | 2 |
| Troll Blood | Temp buff | ×4 health regen for 3 min | 2 |
| Chain Lightning, Blood Nova, Shadow Step, Spectral Blades | Temp ability on R | 8 uses (below) | 1 each |

**Temporary abilities (R).**
- Each has 8 uses and a 2.5 s cooldown.
- Power = 1 + (best weapon skill − 50) / 25.

| Ability | Effect |
|---|---|
| Chain Lightning | Jumps between up to 6 enemies (270 units apart), each hit (30 + 0.4 × Int) × power |
| Blood Nova | Explosion of radius 210 for (40 + 0.5 × Str) × power. Heals you 6% of max health per enemy hit. |
| Shadow Step | Teleport up to 300 toward the cursor, then blast radius 90 for 25 × power |
| Spectral Blades | 6 blades orbit you for 8 s. Each hits for 10 × power every 0.2 s. |

## 13. PvP, kills and death

- PvP is on everywhere outside the 50 ring, and both players must be outside it.
- **Attack announcements.** Every attack between players is announced to the whole room in red, with the attacker's coordinates. Each attacker and target pair is announced at most once every 6 s. Kills are announced too.
- **Killing a player or a miniboss** fully heals you, fully repairs your armor and raises your weapon one level.
- **When you die:**
  - You **turn to ash**: your body flares like an ember, greys, and crumbles from the head down into a pile of ash with a scorch mark. Other characters do the same; monsters leave bodies.
  - The camera stays on your ashes for about 2.4 s (or your death animation's length plus 0.6 s, between 1.5 and 3 s) while the HUD fades and the dark closes in. Then the death screen opens.
  - Your weapon and all your potions (and magic armor) drop around where you fell, for anyone to take.
  - You respawn in the 50 ring with a Basic weapon of your choice, 2 health potions, 1 mana potion and 6-hit armor.
  - You lose your boons and temporary abilities.
  - You keep your skills, stats and progress toward the next boon.
  - The death screen also has a give-up button with a random line ("Get me out of here!", "Please, no more!") that takes you back to the main menu.
- **AI rivals** are adventurer bots that fight monsters and may attack you outside the safe zone. If you hit them, they hold a grudge. Solo has 6. Online rooms have 4 by default, set with the server's `BOTS` setting.

## 14. Score and leaderboard

**Score** is earned by killing, and resets when the world wipes. Dying doesn't cost points. Rivals (AI or real) score the same way.

| Kill | Points |
|---|---|
| Monster | Its base points × the ring multiplier |
| Miniboss | 5 × that |
| Another player | 5 × their total skill points (a fresh character with 100 is worth 500; one with everything at 100 is worth 3,000) |

- Base points: Skeleton, Goblin 10 · Skeleton Archer, Rotting Zombie 15 · Orc Brute, Ghoul 25 · Hollow Knight, Wraith, Fire Imp 40 · Cave Troll 75 · Pit Fiend 100 · Death Knight 120.
- Ring multiplier: 50 ×1 · 60 ×1.5 · 70 ×2 · 80 ×3 · 90 ×4.5 · 100 ×6. A Death Knight in the 100 ring is 720; a Death Knight miniboss is 3,600.
- Killing the **same player again** in one wipe is worth half as much each time, down to an eighth, so farming one victim doesn't pay.
- The points float up from the kill in gold. The HUD shows your score under the wipe timer.

**Leaderboard:** the top 10 scores anyone has reached in a single wipe. It persists between wipes.
- Each character gets one entry per wipe; a good later wipe adds a second entry. Your entry updates as you score, and is final when the wipe ends.
- Each entry shows rank, name, top three skills (at the time) and score. Ties go to whoever got there first.
- The title screen shows the top 3 with a link to the full top 10, in an arcade high-score style. In the game, the leaderboard panel (Tab) has **This wipe** (everyone in the world, by score) and **Top 10**.
- You're told when you reach the board or climb on it; taking #1 is announced to everyone.
- Guests appear on the board under their guest name.
- **Solo:** the leaderboard is kept on this device, and the AI rivals' runs count too.
- **Online:** the server keeps it. It is saved with the server status on the website, so it survives the server restarting. (A proper database comes with Firebase.)

## 15. Controls

Keyboard and mouse, or a controller (Xbox, PlayStation, Switch Pro, Steam Deck and other standard controllers). Every action can be rebound under **Controls** on the title screen or in the Esc menu. Bindings are saved in the player's browser. Esc (or the controller's Menu button) and 1–3 for boons are fixed.

Moving with the mouse is the default for now (for testing). Switch to WASD under **Controls → Move with**; each way of moving keeps its own key bindings.

| Action | Keyboard and mouse | Controller |
|---|---|---|
| Move | Hold right-click: walk toward the pointer (a quick click walks to that spot). Optional: WASD. | Left stick |
| Aim | Mouse | Right stick |
| Attack (hold to keep attacking) | Left click | RT / R2 |
| Block (hold). Tap just before a hit lands to parry. | Shift (right-click when moving with WASD) | LT / L2 |
| Weapon special | E | Y / △ |
| Temporary ability from a boon | R | RB / R1 |
| Jump | Space | A / ✕ |
| Slide | C (C or X when moving with WASD) | B / ○ |
| Sprint | X (Shift when moving with WASD) | Press left stick (L3) |
| Pick up or swap | G | X / □ |
| Health potion | Q | LB / L1 |
| Mana potion | F | D-pad up |
| Character sheet | I | View / Share |
| Leaderboard | Tab | D-pad down (press again for all time, again to close) |
| Map of doorways you've found | M | D-pad left |
| Switch between top-down and isometric | V | D-pad right |
| Menu and settings | Esc | Menu / Options |

**Controller aim:** free twin-stick aim. When the right stick is let go, you face where you walk (or keep your last aim; a setting). **Aim assist** (on by default, can be turned off) gives a light pull toward the nearest enemy within about 15° of the stick and within weapon reach: it snaps on inside about 7° and pulls 60% of the way beyond that. Rivals count only outside the 50 ring. A reticle shows where you aim and turns orange on a target.

**Controller in menus:** D-pad or left stick moves, A chooses, B goes back, LB/RB switch tabs, right stick scrolls. Names are typed with an on-screen keyboard. **Vibration** (Chrome and Edge) on taking damage, parrying and dying; can be turned off.

## 16. Presentation

- **View:** top-down by default, with isometric as an option.
- **Style:** a dark, low-resolution pixel look, torchlight, film grain and a vignette.
- **Gore setting:**
  - Off: no blood.
  - Normal: spatter and pools.
  - Ultra: gibs, blood fountains, screen splatter and "GIBBED!" pop-ups.
- **Music:** a looping gothic chiptune with a low drone. Your heartbeat sounds at low health.
- **Hit feel:** brief hit-stop on your hits and kills, screen shake, and blood trails from wounded creatures.
- **Art:** every character, monster, weapon, projectile, effect, item, obstacle and tile can be replaced with Aseprite sprite sheets in `client/art/`, with animations. See `docs/ART_GUIDE.md`. Players can't change it in the game.

## 17. Open design questions

- Should guests keep progress, or be able to upgrade to a profile?
- Should there be a cap on total skill points, as in Ultima Online's 700, to force specialization?
- Should rooms have names, a room list, or a way to pick a ring-50 friend group?
- What should the end of a 2-hour wipe reward, if anything?
- How should animation frames work for custom art (walk, attack, death)?
