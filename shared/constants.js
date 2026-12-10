// Shared game data and math. Used by the browser client and the game server.
import { weaponName, armorName } from './magic.js';
export const TAU=Math.PI*2;
export const rnd=(a,b)=>b===undefined?Math.random()*a:a+Math.random()*(b-a);
export const ri=(a,b)=>Math.floor(a+Math.random()*(b-a+1));
export const pick=a=>a[Math.floor(Math.random()*a.length)];
export const clamp=(v,a,b)=>v<a?a:v>b?b:v;
export const hyp=Math.hypot;
export const angDiff=(a,b)=>{let d=(a-b)%TAU;if(d>Math.PI)d-=TAU;if(d<-Math.PI)d+=TAU;return d};
export const hash=(i,j)=>{const s=Math.sin(i*127.1+j*311.7)*43758.5453;return s-Math.floor(s)};
export const ZL=[50,60,70,80,90,100];
export const RAD=[0,700,1500,2400,3400,4500,5700];
export const WH=14,DOORW=64,WALLH=66,TILE=56;
export const ZNAME=['The Ossuary','Goblin Warrens','Drowned Crypt','Iron Catacombs','The Hellforge','Throne of Ruin'];
export const ZFLOOR=[['#2b2b2b','#303030','#262626','#343434'],['#2f2a2a','#342d2d','#292525','#383030'],['#352626','#3c2929','#2e2121','#422c2c'],['#3b1f1f','#432323','#341b1b','#4a2626'],['#421819','#4c1b1c','#3a1415','#541e1f'],['#4a0f12','#560f14','#3f0b0e','#601218']];
export const ZWALL=[null,['#4a4a4a','#6a6a6a'],['#504242','#725a5a'],['#563939','#7a4d4d'],['#5c2f2f','#804141'],['#5f2324','#86302f'],['#5a1418','#80202a']];
export const ZCOUNT=[28,45,55,62,66,66];
// Doorways in each wall (wall 1 is between the 50 and 60 rings). Bigger rings get more.
export const DOORS=[0,2,2,3,3,4];
// One cover obstacle per this many square units of floor.
export const OBS_DENSITY=60000;
// Cover obstacles by ring. Each ring is stranger and more grotesque than the last.
export const ZOBS=[
 [{k:'pillar',r:[20,28]},{k:'tomb',r:[16,22]},{k:'bones',r:[18,26]},{k:'column',r:[22,30]}],
 [{k:'pillar',r:[20,28]},{k:'cage',r:[20,26]},{k:'sarc',r:[22,30]},{k:'tomb',r:[16,22]}],
 [{k:'ribs',r:[26,36]},{k:'altar',r:[22,30]},{k:'fleshpillar',r:[20,28]},{k:'cage',r:[20,26]}],
 [{k:'spike',r:[16,22]},{k:'maiden',r:[20,26]},{k:'hooks',r:[22,28]},{k:'ribs',r:[26,36]}],
 [{k:'eyestalk',r:[20,28]},{k:'tumor',r:[24,36]},{k:'teeth',r:[22,30]},{k:'spike',r:[16,22]}],
 [{k:'heart',r:[28,40]},{k:'faces',r:[22,30]},{k:'spine',r:[20,28]},{k:'eyestalk',r:[20,28]},{k:'tumor',r:[24,36]}],
];
export const SKILLS=['swords','macing','archery','magery','healing','sight'];
export const SKN={swords:'Swords',macing:'Macing',archery:'Archery',magery:'Magery',healing:'Healing',sight:'Sight'};
export const SKD={swords:'better on flesh',macing:'better on armor',archery:'ranged weapons',magery:'staves and spells',healing:'potions and regen',sight:'vision range'};
export const STATS=['str','dex','int','luck','speed'];
export const STN={str:'Strength',dex:'Dexterity',int:'Intelligence',luck:'Luck',speed:'Speed'};
export const STD={str:'melee, defense, regen',dex:'accuracy, dodge, stamina',int:'mana, spell defense',luck:'crits, dodge, mana regen',speed:'move speed, dodge shots'};
export const WP={
 sword:{skill:'swords',melee:1,cd:.42,range:74,arc:1.9,dmg:[10,16,24,34],names:['Shortsword','Broadsword','Master Katana','Grandmaster Runeblade'],sp:'Whirlwind'},
 mace:{skill:'macing',melee:1,cd:.62,range:68,arc:1.5,dmg:[13,20,30,43],names:['Iron Club','War Mace','Master Warhammer','Grandmaster Maul'],sp:'Earthshatter'},
 bow:{skill:'archery',cd:.5,range:650,dmg:[9,14,21,30],names:['Shortbow','Heavy Crossbow','Repeating Crossbow','Grandmaster Longbow'],sp:'Volley'},
 staff:{skill:'magery',cd:.55,range:560,dmg:[9,15,23,33],names:['Gnarled Staff','Greater Staff','Master Staff','Archmage Staff'],sp:'Fire Nova'}};
export const WTYPES=['sword','mace','staff','bow'];
// Base tiers are told apart by their metal; blue, purple and gold mean magic (see magic.js).
export const TIER_REQ=[0,75,90,100],TIER_N=['Basic','Greater','Master','Grandmaster'],TIER_C=['#a39c8e','#c9ced6','#e6e1d4','#fff1d0'];
export const wname=w=>weaponName(w);
export const MT={
 skeleton:{name:'Skeleton',hp:26,dmg:6,spd:80,rad:13,pal:'bone',blood:'#d8cfb6'},
 goblin:{name:'Goblin',hp:18,dmg:5,spd:118,rad:11,pal:'gob',scale:.8,flesh:1},
 archer:{name:'Skeleton Archer',hp:22,dmg:7,spd:78,rad:13,pal:'bone2',ranged:1,range:360,blood:'#d8cfb6'},
 zombie:{name:'Rotting Zombie',hp:46,dmg:9,spd:58,rad:14,pal:'zomb',flesh:1},
 orc:{name:'Orc Brute',hp:58,dmg:12,spd:92,rad:16,pal:'orc',scale:1.15,armor:3,flesh:1},
 ghoul:{name:'Ghoul',hp:40,dmg:11,spd:135,rad:13,pal:'ghoul',flesh:1},
 knight:{name:'Hollow Knight',hp:64,dmg:14,spd:82,rad:15,pal:'knight',armor:8,blood:'#8a8a8a'},
 wraith:{name:'Wraith',hp:44,dmg:13,spd:125,rad:13,pal:'wraith',ranged:1,range:330,magic:1,float:1,blood:'#4dff9e'},
 troll:{name:'Cave Troll',hp:150,dmg:22,spd:72,rad:22,spr:'beast',pal:'troll',scale:1.5,flesh:1},
 imp:{name:'Fire Imp',hp:36,dmg:12,spd:140,rad:11,spr:'beast',pal:'imp',scale:.8,ranged:1,range:340,magic:1,flesh:1,blood:'#2b0a08'},
 demon:{name:'Pit Fiend',hp:190,dmg:28,spd:88,rad:24,spr:'beast',pal:'demon',scale:1.7,armor:6,flesh:1,blood:'#2b0a08'},
 dk:{name:'Death Knight',hp:170,dmg:30,spd:92,rad:18,pal:'dk',scale:1.3,armor:14,blood:'#5a0a10'}};
export const ZMOBS=[['skeleton','goblin','skeleton'],['goblin','archer','zombie'],['zombie','orc','ghoul','archer'],['knight','wraith','orc','archer'],['troll','imp','knight','demon'],['demon','dk','wraith','troll']];
export const BOSSPRE=['Bonelord','Gutripper','The Hollow','Ironmaw','Ashen','Vile','Grand'];
export const PRESET={
 brawler:{name:'Brawler',d:'Swords and maces on raw strength.',skills:{swords:50,macing:50},stats:{str:50,dex:25,speed:25},wep:'sword'},
 mage:{name:'Mage',d:'Staves, spells and a healer\'s touch.',skills:{magery:50,healing:50},stats:{int:50,luck:25,speed:25},wep:'staff'},
 archer:{name:'Archer',d:'Bows and crossbows, sharp eyes.',skills:{archery:50,sight:50},stats:{dex:50,luck:25,speed:25},wep:'bow'},
 custom:{name:'Custom',d:'Spend 100 skill and 100 stat points. Max 50 in any one.',skills:{},stats:{},wep:'sword'}};
export const BOTNAMES=['Grimwald','Mordrek','Sable','Ashka','Vexor','Ilsa the Pale','Corvin','Hask'];


export const zoneIdx=r=>{for(let i=5;i>0;i--)if(r>=RAD[i])return i;return 0};
export const zoneOf=e=>zoneIdx(hyp(e.x,e.y));
export const DIFF=[{n:'Normal',m:1},{n:'Hard',m:1.5},{n:'Brutal',m:2.2}];
export const BOT_PALETTES=6;
export const sightLen=h=>320+h.skills.sight*4.5;
export const coneHalf=h=>.62+h.skills.sight*.003;
export const hitChance=(h,w)=>clamp(.1+h.skills[WP[w.type].skill]*.0075+h.stats.dex*.0015,.05,.98);
export const dodge=(t,proj)=>{const s=t.stats;return Math.min(.4,s.dex*.001+s.luck*.0015+s.speed*(proj?.0018:.0006))};
export const topSkills=h=>SKILLS.slice().sort((a,b)=>h.skills[b]-h.skills[a]).slice(0,2).map(s=>SKN[s]+' '+h.skills[s].toFixed(1)).join(', ');
export const itemLabel=it=>it.k==='w'?wname(it.w):it.k==='potH'?'Health potion':it.k==='potM'?'Mana potion':armorName(it.v,it.mg);
export const RAB={chain:{name:'Chain Lightning',c:'#9fd8ff'},nova:{name:'Blood Nova',c:'#e0313f'},blink:{name:'Shadow Step',c:'#a37bff'},blades:{name:'Spectral Blades',c:'#7dffd2'}};
export const BOONS=[
 {id:'might',cat:'Performance',name:'Butcher\'s Might',d:'+20% damage until the wipe.',w:3,f:h=>h.buffs.might++},
 {id:'haste',cat:'Performance',name:'Frenzy',d:'Attack 12% faster until the wipe.',w:2,f:h=>h.buffs.haste++},
 {id:'fleet',cat:'Performance',name:'Grave Runner',d:'Move 10% faster until the wipe.',w:2,f:h=>h.buffs.fleet++},
 {id:'repair',cat:'Armor',name:'Smith\'s Mercy',d:'Fully repair your armor.',w:2,f:h=>h.armor=h.armorMax},
 {id:'armorup',cat:'Armor upgrade',name:'Riveted Plates',d:'+3 hits of armor durability, fully repaired.',w:2,f:h=>{h.armorMax+=3;h.armor=h.armorMax}},
 {id:'pots',cat:'Supplies',name:'Apothecary\'s Satchel',d:'+3 health potions and +2 mana potions.',w:2,f:h=>{h.potH+=3;h.potM+=2}},
 {id:'manaT',cat:'Temp buff',name:'Moonwell',d:'Triple mana regeneration for 3 minutes.',w:2,f:h=>h.buffs.manaT=180},
 {id:'regenT',cat:'Temp buff',name:'Troll Blood',d:'Quadruple health regeneration for 3 minutes.',w:2,f:h=>h.buffs.regenT=180},
 ...Object.keys(RAB).map(id=>({id:'ab_'+id,cat:'Temp ability · R',name:RAB[id].name,d:{chain:'Lightning that leaps between up to 6 enemies.',nova:'Explode in blood around you and heal for each enemy caught.',blink:'Teleport toward the cursor and blast where you land.',blades:'Six ghost blades orbit you for 8 seconds.'}[id]+' 8 uses.',w:1,f:h=>{h.rAb={id,n:8};h.rCd=0}}))];
export const BOON_BY_ID=Object.fromEntries(BOONS.map(b=>[b.id,b]));
