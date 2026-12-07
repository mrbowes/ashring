# Aseprite sources

Put your `.aseprite` files here, named after the slot they replace (`skeleton.aseprite`, `player.aseprite`,
`weapon-sword-2.aseprite`, ...). Then run `npm run art` to export them into `client/art/`.

A layer named **Armor** is exported separately as `<name>.armor.png`, drawn only while that character's armor holds.

Full list of slots, sizes and animation tags: `docs/ART_GUIDE.md`.
