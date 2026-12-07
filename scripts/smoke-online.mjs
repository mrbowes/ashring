// Checks a live game server by joining two test players and watching them for a few seconds.
// Usage: npm run smoke -- https://ashring.fly.dev   (defaults to http://localhost:2567)
import { Client } from '@colyseus/sdk';

const url = process.argv[2] || 'http://localhost:2567';
const say = (ok, msg) => console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`);
const build = name => ({ name, guest: true, cls: 'brawler', skills: { swords: 50, macing: 50 }, stats: { str: 50, dex: 25, speed: 25 }, wep: 'sword' });

async function join(name) {
  const t0 = Date.now(), room = await new Client(url).joinOrCreate('ashring', build(name));
  const p = { room, name, ms: Date.now() - t0, snaps: 0, world: null, last: null };
  room.onMessage('world', m => { p.world = m; });
  room.onMessage('snap', m => { p.snaps++; p.last = m; });
  room.onMessage('board', m => { p.board = m; });
  return p;
}

console.log(`Testing ${url}`);
let a, b, failed = false;
try {
  a = await join('SmokeA'); say(true, `player A joined room ${a.room.roomId} in ${a.ms} ms (first join can take a few seconds while Fly wakes the server)`);
  b = await join('SmokeB'); say(true, `player B joined room ${b.room.roomId} in ${b.ms} ms`);
} catch (e) {
  say(false, `could not join: ${e.message || e}`); process.exit(1);
}
const check = (ok, msg) => { say(ok, msg); if (!ok) failed = true; };
check(a.room.roomId === b.room.roomId, 'both players are in the same room (if not, Fly is running more than one machine: run `fly scale count 1`)');

await new Promise(r => setTimeout(r, 400)); // let the first snapshots arrive
// Walk A in a circle for 3 seconds while B stands still.
let ang = 0;
const timer = setInterval(() => { ang += .15; a.room.send('in', { mx: Math.cos(ang), my: Math.sin(ang), sp: 0, at: 0, bl: 0, a: ang, tx: 0, ty: 0 }); }, 50);
const start = a.last?.h?.find(h => h[13] === a.world?.name);
await new Promise(r => setTimeout(r, 3000));
clearInterval(timer);
a.room.send('board'); await new Promise(r => setTimeout(r, 500));

check(!!a.world && Number.isInteger(a.world.seed), `server sent the world (seed ${a.world?.seed}). A missing seed means Fly is running an older server: run \`fly deploy --ha=false\``);
check(a.snaps > 40 && b.snaps > 40, `snapshots arriving (A ${a.snaps}, B ${b.snaps} in ~3.5 s; about 70 expected)`);
const aInB = b.last?.h?.find(h => h[13] === a.world?.name), now = a.last?.h?.find(h => h[13] === a.world?.name);
check(!!aInB, 'player B can see player A');
check(!!start && !!now && Math.hypot(now[1] - start[1], now[2] - start[2]) > 20, 'player A moved when it sent input');
check((a.last?.m?.length || 0) > 0, `monsters visible near spawn (${a.last?.m?.length || 0})`);
check((a.board?.wipe?.length || 0) >= 2, `leaderboard lists ${a.board?.wipe?.length || 0} entries (players and rivals)`);

await a.room.leave(); await b.room.leave();
console.log(failed ? '\nSome checks failed.' : '\nMultiplayer server looks healthy.');
process.exit(failed ? 1 : 0);
