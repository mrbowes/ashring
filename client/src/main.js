// Ashring browser client: rendering, input, sound and UI.
// Solo runs the shared simulation in the page; Online sends input to the game server and draws its snapshots.
import { Client } from '@colyseus/sdk';
import {
  TAU, rnd, ri, pick, clamp, hyp, angDiff, hash, ZL, RAD, WH, DOORW, WALLH, TILE, ZNAME, ZFLOOR, ZWALL, SKILLS, SKN, SKD, STATS, STN, STD,
  WP, WTYPES, TIER_REQ, TIER_N, TIER_C, wname, MT, PRESET, ZOBS, zoneIdx, zoneOf, sightLen, coneHalf, hitChance, dodge, topSkills, itemLabel, RAB, BOON_BY_ID,
} from '../../shared/constants.js';
import { createSim } from '../../shared/sim.js';
import { hofRecord, hofClean } from '../../shared/scores.js';
import { RAR_C, RAR_N, ELEM, describeMagic, cleanMagic, armorName } from '../../shared/magic.js';
import { humanMove, startJump, startSlide, buildGeo, queryObs, mulberry32 } from '../../shared/geo.js';
import { ONLINE_ENABLED } from './config.js';
import { createInput } from './input.js';
import { art, firstArt, resolveTag, frameAt, slicePoint, drawFrame, SHEETS } from './art.js';

const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store={get(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
const SERVER_URL=import.meta.env.VITE_SERVER_URL||`${location.protocol==='https:'?'https':'http'}://${location.hostname||'localhost'}:2567`;
const HAS_SERVER=ONLINE_ENABLED&&!!import.meta.env.VITE_SERVER_URL||ONLINE_ENABLED&&['localhost','127.0.0.1'].includes(location.hostname);
const settings=Object.assign({gore:1,music:true,sfx:true,shake:true,fast:false,view:'top',diff:1,aimAssist:true,rumble:true,stickAim:'move',moveMode:'mouse',mode:HAS_SERVER?'online':'solo'},store.get('db.settings',{}));
if(!settings.v3){settings.view='top';settings.v3=1;store.set('db.settings',settings)}
// A build with no game server (the Claude artifact, or a plain file) can only play Solo.
if(!HAS_SERVER)settings.mode='solo';
const saveSettings=()=>store.set('db.settings',settings);
let MODE='solo',sim=null,net=null;

/* ---------- pixel sprites ---------- */
const HUM=["....oooo....","...ohhhho...","...oehheo...","...ohhhho...","....oddo....","..obbbbbbo..",".oabbbbbbao.",".oabbbbbbao.",".oabbccbbao.",".ohobbbboho.","...obbbbo...","...ollllo...","...ollllo...","...ol..lo...","...ol..lo...","..ooo..ooo.."];
const BEAST=[".o..........o.",".ho........oh.","..hooooooooh..","...ohhhhhho...","...ohehheho...","...ohhtthho...",".oobbbbbbbboo.","oaabbbbbbbbaao","oaabbbbbbbbaao","oaobbbbbbbboao","oho.bbccbb.oho","....bbbbbb....","...olllllllo..","...oll...llo..","...oll...llo..","..oooo...oooo."];
// Built-in armor, drawn over the body like an Aseprite Armor layer: helm, pauldrons, breastplate, tassets.
const HUM_ARMOR=["............","...bbbbbb...","............","............","............","..bb....bb..",".bb.bbbb.bb.","...bbbbbb...","....b..b....","............","............","............","............","............","............","............"];
const mk=(h,e,b,a,c,l,t,o)=>({h,e,d:h,b,a,c,l,t:t||'#eeeeee',o:o||'#110b09'});
const PAL={
 bone:mk('#e6dcc2','#ff3322','#cdbf9f','#e6dcc2','#5a4a36','#cdbf9f'),
 bone2:mk('#e6dcc2','#ff3322','#7a6446','#e6dcc2','#3a2c1c','#cdbf9f'),
 gob:mk('#76a03e','#ffd11a','#5a3f24','#76a03e','#2d2014','#4a3520'),
 zomb:mk('#7f9676','#e8e870','#48503e','#7f9676','#2a2a22','#3b3a32'),
 orc:mk('#557f3c','#ff5520','#6b6f75','#557f3c','#3e2a1a','#3e3226'),
 ghoul:mk('#a4aba3','#ff2a2a','#3a3338','#a4aba3','#1e1a1c','#4a4248'),
 knight:mk('#808a95','#ff3b1a','#8d96a1','#6b737c','#5a1e1e','#5a626c'),
 wraith:mk('#2c2540','#6dffb0','#3b3152','#2c2540','#1a1528','#3b3152',null,'#07060c'),
 dk:mk('#2c2c36','#ff2020','#3c3c4a','#2c2c36','#8a1010','#2c2c36'),
 troll:mk('#6e8a66','#ffcc00','#5f7a58','#6e8a66','#3b2a1a','#4c6347','#f2ecd8'),
 imp:mk('#c2392e','#ffee55','#8e2620','#c2392e','#2a0d0a','#7a1e18'),
 demon:mk('#611616','#ffae00','#401010','#611616','#1a0606','#2e0a0a'),
 p_brawler:mk('#d9a87e','#1a1010','#8c1d1d','#d9a87e','#3a2412','#3d3027'),
 p_mage:mk('#d9a87e','#1a1010','#2b3f92','#d9a87e','#c9a23a','#2a2a3a'),
 p_archer:mk('#d9a87e','#1a1010','#2f5a2a','#d9a87e','#5a3a1a','#3d3027'),
 p_custom:mk('#d9a87e','#1a1010','#5a4a6a','#d9a87e','#2a1a12','#3d3027')};
// Armor metal: plain steel, then tinted for magic, rare and legendary.
['#8d96a1','#7d93bd','#9a7fb8','#d2a94a'].forEach((c,i)=>PAL['arm'+i]=mk(c,c,c,c,c,c));
const BOTPAL=['#6b3d8f','#8f6b1d','#1d6b6b','#5c5c5c','#8f3d5c','#3d5c8f'];
BOTPAL.forEach((c,i)=>PAL['bot'+i]=mk('#c9966e','#1a1010',c,'#c9966e','#2a1a12','#33281f'));
const SPR={};
function rgbOf(hex){const n=parseInt(hex.slice(1),16);return[n>>16,n>>8&255,n&255]}
function shade(hex,f){const[r,g,b]=rgbOf(hex);return`rgb(${Math.min(255,r*f)|0},${Math.min(255,g*f)|0},${Math.min(255,b*f)|0})`}
const GRIME={bone:'#6a1a14',bone2:'#5a1410',gob:'#4a0c0a',zomb:'#3a4a1a',orc:'#5a0a0a',ghoul:'#6a0a0a',knight:'#6a3412',dk:'#5a0808',troll:'#4a0a0a',imp:'#2a0606',demon:'#1a0404',p_brawler:'#3a1a0e',p_mage:'#1a1a2e',p_archer:'#2a2010',p_custom:'#2a1a1e'};
function sprite(tpl,pal,mode,keys){
 const k=tpl+pal+(mode||'');if(SPR[k])return SPR[k];
 const T=tpl==='beast'?BEAST:tpl==='harm'?HUM_ARMOR:HUM,p=PAL[pal],w0=T[0].length,h0=T.length,at=(x,y)=>x<0||y<0||x>=w0||y>=h0?'.':T[y][x];
 const w=w0*2,h=h0*2,E=[];for(let y=0;y<h;y++)E.push(new Array(w).fill('.'));
 for(let y=0;y<h0;y++)for(let x=0;x<w0;x++){const P=at(x,y),A=at(x,y-1),B=at(x+1,y),C=at(x-1,y),D=at(x,y+1);E[2*y][2*x]=(C===A&&C!==D&&A!==B)?A:P;E[2*y][2*x+1]=(A===B&&A!==C&&B!==D)?B:P;E[2*y+1][2*x]=(D===C&&D!==B&&C!==A)?C:P;E[2*y+1][2*x+1]=(B===D&&B!==A&&D!==C)?D:P}
 const c=document.createElement('canvas');c.width=w+2;c.height=h+2;const g=c.getContext('2d'),solid=(x,y)=>x>=0&&y>=0&&x<w&&y<h&&E[y][x]!=='.'&&E[y][x]!=='o',seed=[...pal].reduce((a,ch)=>a+ch.charCodeAt(0),0);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const ch=E[y][x];if(ch==='.')continue;let col=p[ch]||p.b;if(mode==='w'){g.fillStyle='#fff';g.fillRect(x+1,y+1,1,1);continue}
  let f=1.1-y/h*.32;const n=hash(x*1.7+seed,y*3.1+seed*.3);
  if(ch!=='o'&&ch!=='e'){if(!solid(x,y-1))f+=.24;if(!solid(x+1,y))f-=.3;if(!solid(x-1,y))f+=.08;if(!solid(x,y+1))f-=.12;f+=(n-.5)*.18;if(GRIME[pal]&&n>.88&&'bla'.includes(ch))col=GRIME[pal]}
  if(mode==='d')f*=.36;g.fillStyle=ch==='e'&&mode!=='d'?col:shade(col,f);g.fillRect(x+1,y+1,1,1)}
 const id=g.getImageData(0,0,c.width,c.height),dd=id.data,o=new Uint8ClampedArray(dd),CW=c.width,CH2=c.height,nb=(x,y)=>x>=0&&y>=0&&x<CW&&y<CH2&&dd[(y*CW+x)*4+3]>0;
 for(let y=0;y<CH2;y++)for(let x=0;x<CW;x++){const q=(y*CW+x)*4;if(dd[q+3])continue;if(nb(x-1,y)||nb(x+1,y)||nb(x,y-1)||nb(x,y+1)){o[q]=5;o[q+1]=2;o[q+2]=3;o[q+3]=235}}
 id.data.set(o);g.putImageData(id,0,0);return SPR[k]=c}
// One-colour silhouette of a canvas or image, for rarity outlines.
const SIL=new WeakMap();
function silhouette(img,c){let m=SIL.get(img);if(!m)SIL.set(img,m={});if(m[c])return m[c];const k=document.createElement('canvas');k.width=img.width;k.height=img.height;const g=k.getContext('2d');g.drawImage(img,0,0);g.globalCompositeOperation='source-in';g.fillStyle=c;g.fillRect(0,0,k.width,k.height);return m[c]=k}
// Draws img at (x,y,w,h) with a one-art-pixel outline in colour c (u = screen pixels per art pixel).
function drawOutlined(img,x,y,w,h,c,u){if(c){const o=silhouette(img,c);for(const [dx,dy] of [[-u,0],[u,0],[0,-u],[0,u]])ctx.drawImage(o,x+dx,y+dy,w,h)}ctx.drawImage(img,x,y,w,h)}
// What armor a character shows: null for none, else 0 plain, 1–3 magic rarity.
const armorLook=h=>h.arLvl!==undefined?(h.arLvl?h.arLvl-1:null):h.armor>0?(h.amg?.r||0):null;
const statusOf=e=>e.stBits!==undefined?{burn:e.stBits&1,poison:e.stBits&2,chill:e.stBits&4}:{burn:!!e.burn,poison:!!e.poison,chill:e.chill>0};
// A colour wash over burning, poisoned or chilled bodies.
const statusTint=e=>{const S=statusOf(e);return S.burn?'#ff7a1a':S.poison?'#6dff3a':S.chill?'#9fe6ff':null};
const gearColor=w=>w.mg?RAR_C[w.mg.r]:TIER_C[w.tier];
function spriteDims(spr,sc){const u=PIX*sc*(spr.height>=16&&spr.height<=48?1:34/spr.height);return[spr.width*u,spr.height*u,u]}
const humanKeys=h=>h.isPlayer?['player-'+h.cls,'player']:['rival'];
/* textures */
let TEX=null,WTEX=null,GRAIN=null;
function mkTex(z,v){const S=28,c=document.createElement('canvas');c.width=c.height=S;const g=c.getContext('2d'),base=rgbOf(ZFLOOR[z][v]),id=g.createImageData(S,S),d=id.data,Rr=i=>hash(z*97+v*13+i*1.7,i*7.3+v*3.1),split=8+(Rr(0)*12|0);
 for(let y=0;y<S;y++)for(let x=0;x<S;x++){const sx2=y<14?split:(split+11)%S;let f=.84+hash(x*1.3+v*31+z*7,y*2.1+v*17)*.28;
  if(x===0||y===0||y===14||x===sx2)f=.4;else if(x===1||y===1||y===15||x===sx2+1)f*=1.2;else if(x===S-1||y===13||y===S-1||x===sx2-1)f*=.78;
  const q=(y*S+x)*4;d[q]=Math.min(255,base[0]*f);d[q+1]=Math.min(255,base[1]*f);d[q+2]=Math.min(255,base[2]*f);d[q+3]=255}
 g.putImageData(id,0,0);const px=(x,y,col)=>{g.fillStyle=col;g.fillRect(x,y,1,1)};
 const nc=Rr(1)*3|0;for(let q=0;q<nc;q++){let x=Rr(q+2)*S|0,y=Rr(q+5)*S|0;const L=5+(Rr(q+9)*10|0);for(let t=0;t<L;t++){px(x,y,'rgba(0,0,0,.6)');x=(x+Math.round(Rr(q*31+t)*2-1)+S)%S;y=(y+(Rr(q*17+t)>.5?1:0))%S}}
 g.fillStyle='rgba(0,0,0,.2)';for(let q=0;q<4;q++)g.fillRect(Rr(q+20)*S|0,Rr(q+24)*S|0,2+(Rr(q+28)*4|0),1+(Rr(q+30)*3|0));
 const red=z/5;if(Rr(40)>.82-red*.5){g.fillStyle=`rgba(${80+red*40|0},6,10,${.35+red*.4})`;const bx=Rr(41)*20|0,by=Rr(42)*20|0,n=8+red*16;for(let q=0;q<n;q++)g.fillRect(bx+(Rr(q+43)*(8+red*8)|0)-red*4,by+(Rr(q+53)*(6+red*6)|0)-red*3,1+(Rr(q+63)*3|0),1+(Rr(q+73)*2|0))}
 const vein=(n,col)=>{for(let q=0;q<n;q++){let x=Rr(q+150)*S|0,y=Rr(q+160)*S|0;for(let t=0;t<14+(Rr(q+170)*14|0);t++){px(x,y,col);if(Rr(q*7+t+180)>.8)px(x+1,y,col);x=(x+(Rr(q*13+t)>.5?1:0)+S)%S;y=(y+Math.round(Rr(q*19+t)*2-1)+S)%S}}};
 if(z>=2)vein(z-1,z>=4?'#7a1820':'#4a1016');
 if(v===3){const cx=8+(Rr(80)*12|0),cy=8+(Rr(81)*12|0);
  if(z===0){g.fillStyle='#a8a8a6';g.fillRect(cx,cy,5,4);g.fillRect(cx+1,cy+4,3,1);px(cx+1,cy+1,'#101010');px(cx+3,cy+1,'#101010');px(cx+2,cy+3,'#2e2e2e');g.fillStyle='#9a9a98';g.fillRect(cx-7,cy+6,7,1);px(cx-8,cy+5,'#9a9a98');px(cx-8,cy+7,'#9a9a98');px(cx,cy+5,'#9a9a98');px(cx,cy+7,'#9a9a98')}
  else if(z===1){g.fillStyle='rgba(110,10,16,.7)';for(let q=0;q<10;q++)g.fillRect(cx-6+q,cy+Math.round(Math.sin(q)*2),2,2);g.fillStyle='#b0a898';g.fillRect(cx-2,cy+4,4,1);g.fillRect(cx+3,cy-3,1,3)}
  else if(z===2){g.fillStyle='#bfb49a';for(let q=0;q<4;q++)g.fillRect(cx-4+q*3,cy-3,1,7);g.fillRect(cx-5,cy,12,1);g.fillStyle='rgba(120,10,16,.6)';g.fillRect(cx-3,cy+4,8,2)}
  else if(z===3){g.fillStyle='#0e0a09';g.fillRect(cx-5,cy-5,10,10);g.fillStyle='#5a3424';for(let q=0;q<5;q++)g.fillRect(cx-5+q*2,cy-5,1,10);g.fillRect(cx-5,cy-5,10,1);g.fillRect(cx-5,cy+4,10,1);g.fillStyle='#8a0a12';g.fillRect(cx-3,cy+5,2,4);g.fillRect(cx+2,cy+5,1,6);g.fillStyle='#e0d6bc';for(let q=0;q<4;q++)g.fillRect(cx+6+(q%2)*2,cy-4+q*2,1,2)}
  else if(z===4){g.fillStyle='#8a3a40';for(let y=-5;y<=5;y++)for(let x=-7;x<=7;x++)if((x/7)**2+(y/5)**2<=1)g.fillRect(cx+x,cy+y,1,1);g.fillStyle='#b4646a';g.fillRect(cx-3,cy-2,4,2);for(let q=0;q<4;q++){px(cx-5+q*3,cy+(q%2?2:-1),'#d8c860');px(cx-5+q*3,cy+(q%2?1:-2),'#fff0a0')}}
  else{g.fillStyle='rgba(120,6,14,.85)';for(let y=-6;y<=6;y++)for(let x=-9;x<=9;x++)if((x/9)**2+(y/6)**2<=1)g.fillRect(cx+x,cy+y,1,1);g.fillStyle='#e6dcd0';g.fillRect(cx-2,cy-1,5,3);px(cx,cy,'#b01010');px(cx+1,cy,'#200404');px(cx-1,cy-1,'#fff')}}
 return c}
function mkWall(i){const S=32,c=document.createElement('canvas');c.width=c.height=S;const g=c.getContext('2d'),base=rgbOf(ZWALL[i][0]),id=g.createImageData(S,S),d=id.data;
 for(let y=0;y<S;y++)for(let x=0;x<S;x++){const row=y>>3,off=row%2?8:0,bi=((x+off)>>4)+row*3,mort=y%8===0||(x+off)%16===0;let f=mort?.32:(.8+hash(x*2.7+i*9,y*1.9+bi*5)*.26)*(.88+hash(bi,i)*.24);if(!mort&&y%8===1)f*=1.22;if(!mort&&y%8===7)f*=.72;if(!mort&&(x+off)%16===15)f*=.8;const q=(y*S+x)*4;d[q]=Math.min(255,base[0]*f);d[q+1]=Math.min(255,base[1]*f);d[q+2]=Math.min(255,base[2]*f);d[q+3]=255}
 g.putImageData(id,0,0);
 const nd=Math.round((i-1)*1.8);g.fillStyle=i>=5?'#5a0408':'#3e0507';for(let q=0;q<nd;q++){const x=hash(q*3.3,i)*S|0,L=4+(hash(q,i*2.2)*(10+i*3)|0);for(let y=0;y<L;y++)g.fillRect(x,y,y>L-3?2:1,1)}
 if(i>=4){g.fillStyle='#8a3a40';for(let q=0;q<(i-3)*3;q++){const x=hash(q,i+40)*S|0,y=20+(hash(q+9,i)*10|0),r=1+(hash(q+3,i)*2|0);g.fillRect(x-r,y-r,r*2+1,r*2);g.fillStyle='#b05a60';g.fillRect(x-r+1,y-r,r,1);g.fillStyle='#8a3a40'}}
 if(i===6){for(let q=0;q<3;q++){const x=4+(hash(q,99)*24|0),y=6+(hash(q,98)*14|0);g.fillStyle='#e6dcd0';g.fillRect(x,y,3,2);g.fillStyle='#b01010';g.fillRect(x+1,y,1,1)}}
 return c}
function buildTex(){TEX=ZFLOOR.map((zz,z)=>zz.map((_,v)=>mkTex(z,v)));WTEX=[null,1,2,3,4,5,6].map(i=>i&&mkWall(i));GRAIN=document.createElement('canvas');GRAIN.width=GRAIN.height=128;const g=GRAIN.getContext('2d'),id=g.createImageData(128,128);for(let q=0;q<id.data.length;q+=4){const v=Math.random()*255;id.data[q]=id.data[q+1]=id.data[q+2]=v;id.data[q+3]=255}g.putImageData(id,0,0)}

/* ---------- audio ---------- */
let AC=null,master,musG,sfxG,noiseBuf,musT=0,step=0;
const mf=m=>440*2**((m-69)/12);
function audioInit(){if(AC){if(AC.state==='suspended')AC.resume();return}try{AC=new(window.AudioContext||window.webkitAudioContext)();master=AC.createGain();master.gain.value=.6;master.connect(AC.destination);musG=AC.createGain();musG.gain.value=.14;musG.connect(master);sfxG=AC.createGain();sfxG.gain.value=.35;sfxG.connect(master);noiseBuf=AC.createBuffer(1,AC.sampleRate*.6|0,AC.sampleRate);const d=noiseBuf.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;musT=AC.currentTime+.1;setInterval(sched,50)}catch(e){AC=null}}
function tone(f,t,dur,type,g,dest,f2){const o=AC.createOscillator(),v=AC.createGain();o.type=type;o.frequency.setValueAtTime(f,t);if(f2)o.frequency.exponentialRampToValueAtTime(f2,t+dur);v.gain.setValueAtTime(.0001,t);v.gain.exponentialRampToValueAtTime(g,t+.008);v.gain.exponentialRampToValueAtTime(.0001,t+dur);o.connect(v);v.connect(dest);o.start(t);o.stop(t+dur+.02)}
function noise(t,dur,g,freq,q,dest,f2){const s=AC.createBufferSource();s.buffer=noiseBuf;const bp=AC.createBiquadFilter();bp.type='bandpass';bp.frequency.setValueAtTime(freq,t);if(f2)bp.frequency.exponentialRampToValueAtTime(f2,t+dur);bp.Q.value=q;const v=AC.createGain();v.gain.setValueAtTime(g,t);v.gain.exponentialRampToValueAtTime(.0001,t+dur);s.connect(bp);bp.connect(v);v.connect(dest);s.start(t);s.stop(t+dur)}
const CH=[[38,50],[38,50],[34,46],[36,48],[38,50],[34,46],[33,45],[33,45]];
const LEAD=[[62,65,69,74,72,69,65,69],[74,72,70,69,67,65,64,65],[70,74,77,74,70,74,77,79],[76,72,67,72,76,79,77,76],[74,0,74,76,77,76,74,72],[70,69,67,65,64,65,67,69],[69,73,76,73,69,73,76,79],[81,0,79,77,76,73,69,0]];
const PAD=[[62,65,69],[62,65,69],[58,62,65],[60,64,67],[62,65,69],[58,62,65],[57,61,64],[57,61,64]];
function sched(){if(!AC)return;const SP=.2;if(!settings.music||AC.state!=='running'||state!=='play'){musT=AC.currentTime+.1;return}while(musT<AC.currentTime+.35){const bar=(step>>3)%8,s=step&7;tone(mf(CH[bar][s&1]),musT,SP*.9,'square',.2,musG);const n=LEAD[bar][s];if(n){tone(mf(n-12),musT,SP*.9,'triangle',.13,musG);if(step>=64)tone(mf(n),musT,SP*.95,'sawtooth',.06,musG)}if(s===0&&!(bar&1))tone(mf(26),musT,SP*16,'triangle',.16,musG);if(s===0)PAD[bar].forEach(p=>tone(mf(p-12),musT,SP*8,'triangle',.05,musG));if(s&1)noise(musT,.05,.07,7000,1,musG);if(s===4)noise(musT,.12,.16,1800,.8,musG);step++;musT+=SP}}
const sfxLast={};
function sfx(n){if(!AC||!settings.sfx)return;const t=AC.currentTime;if(sfxLast[n]>t-.045)return;sfxLast[n]=t;switch(n){
 case'swing':noise(t,.13,.35,2400,1.2,sfxG,500);break;
 case'hit':tone(160,t,.12,'square',.22,sfxG,50);noise(t,.08,.3,900,1,sfxG);break;
 case'miss':noise(t,.08,.12,4000,2,sfxG,1500);break;
 case'bow':tone(700,t,.09,'triangle',.25,sfxG,180);break;
 case'zap':tone(900,t,.2,'sawtooth',.12,sfxG,150);break;
 case'boom':noise(t,.5,.6,300,.7,sfxG,60);tone(90,t,.4,'sine',.5,sfxG,30);break;
 case'pickup':tone(660,t,.07,'square',.14,sfxG);tone(990,t+.07,.09,'square',.14,sfxG);break;
 case'drink':tone(400,t,.15,'sine',.2,sfxG,900);break;
 case'hurt':tone(220,t,.18,'square',.2,sfxG,70);break;
 case'die':noise(t,.6,.5,700,.6,sfxG,80);break;
 case'ash':noise(t+.25,.4,.25,3000,.8,sfxG,1200);noise(t+.6,1.3,.22,900,.5,sfxG,160);for(let k=0;k<6;k++)noise(t+.3+k*.17,.03,.2,5000,3,sfxG);break;
 case'splat':noise(t,.22,.5,500,.5,sfxG,120);tone(70,t,.2,'sine',.4,sfxG,35);break;
 case'level':[0,4,7,12].forEach((s,i)=>tone(mf(74+s),t+i*.08,.2,'square',.14,sfxG));break;
 case'block':tone(880,t,.07,'square',.12,sfxG,520);noise(t,.06,.25,3200,3,sfxG);break;
 case'parry':tone(1320,t,.3,'triangle',.25,sfxG,1980);tone(660,t,.35,'square',.08,sfxG,990);noise(t,.15,.3,5000,2,sfxG);break;
 case'beat':tone(62,t,.14,'sine',.55,sfxG,40);tone(56,t+.17,.14,'sine',.4,sfxG,38);break;
 case'ann':tone(220,t,.3,'sawtooth',.1,sfxG,110);break}}

/* ---------- canvas & camera ---------- */
const cv=$('#cv'),mctx=cv.getContext('2d');let ctx=mctx;
const dark=document.createElement('canvas'),dctx=dark.getContext('2d');
const low=document.createElement('canvas'),lctx=low.getContext('2d');
let W=0,H=0,DPR=1,Z=1,RS=1,PIX=2;
const VIEWS={iso:{a:.7,b:.35,c:-.7,d:.35,z:1,wh:1},top:{a:1,b:0,c:0,d:.8,z:.82,wh:.6}};let M=VIEWS[settings.view]||VIEWS.iso;
const wallH=()=>WALLH*M.wh;
function resize(){M=VIEWS[settings.view]||VIEWS.iso;DPR=Math.min(2,window.devicePixelRatio||1);W=innerWidth;H=innerHeight;PIX=Math.max(2,Math.round(Math.min(W,H)/420));cv.width=Math.round(W*DPR);cv.height=Math.round(H*DPR);low.width=dark.width=Math.ceil(W/PIX);low.height=dark.height=Math.ceil(H/PIX);RS=DPR;cv.style.width=W+'px';cv.style.height=H+'px';Z=clamp(Math.min(W,H)/760,.7,1.5)*M.z}
addEventListener('resize',resize);resize();
let G=null,state='title',prof=null;
function setIso(c){const s=Z*RS;c.setTransform(M.a*s,M.b*s,M.c*s,M.d*s,(W/2+G.sx-(M.a*G.cx+M.c*G.cy)*Z)*RS,(H/2+G.sy-(M.b*G.cx+M.d*G.cy)*Z)*RS)}
function project(x,y){const dx=x-G.cx,dy=y-G.cy;return[W/2+G.sx+(M.a*dx+M.c*dy)*Z,H/2+G.sy+(M.b*dx+M.d*dy)*Z]}
function unproject(sx,sy){const u=(sx-W/2-G.sx)/Z,v=(sy-H/2-G.sy)/Z,det=M.a*M.d-M.b*M.c;return[G.cx+(M.d*u-M.c*v)/det,G.cy+(M.a*v-M.b*u)/det]}
function screenToWorldDir(dx,dy){const wx=M.d*dx-M.c*dy,wy=M.a*dy-M.b*dx,l=hyp(wx,wy)||1;return[wx/l,wy/l]}

/* ---------- rendering ---------- */
function render(){const P=G.player,VIEW=sightLen(P)+170;G.lights=[];G.labels=[];
 ctx=lctx;RS=1/PIX;ctx.setTransform(RS,0,0,RS,0,0);ctx.imageSmoothingEnabled=false;ctx.fillStyle='#030204';ctx.fillRect(0,0,W,H);
 setIso(ctx);drawFloor(VIEW);
 for(const d of G.decals){if(Math.abs(d.x-P.x)>VIEW||Math.abs(d.y-P.y)>VIEW)continue;ctx.globalAlpha=d.a;ctx.fillStyle=d.c;ctx.beginPath();ctx.arc(d.x,d.y,d.r,0,TAU);ctx.fill()}ctx.globalAlpha=1;
 for(const f of G.fx)drawFxIso(f);
 ctx.setTransform(RS,0,0,RS,0,0);
 const list=[];wallDrawables(list,VIEW);
 {const [psx,psy]=project(P.x,P.y);for(const o of queryObs(G.geo,P.x,P.y,VIEW)){const [sx,sy]=project(o.x,o.y);list.push({y:sy,f:()=>drawObs(o,sx,sy,psx,psy)})}}
 for(const c of G.corpses)if(hyp(c.x-P.x,c.y-P.y)<VIEW){const [sx,sy]=project(c.x,c.y);list.push({y:sy-30,f:()=>drawCorpse(c,sx,sy)})}
 for(const it of G.items)if(hyp(it.x-P.x,it.y-P.y)<VIEW){const [sx,sy]=project(it.x,it.y);list.push({y:sy-20,f:()=>drawItem(it,sx,sy)});if((it.k==='w'&&(it.w.tier||it.w.lvl||it.w.mg))||it.mg)G.lights.push({x:it.x,y:it.y,r:it.w?.mg||it.mg?60:46,i:.7})}
 for(const m of G.mobs)if(hyp(m.x-P.x,m.y-P.y)<VIEW+60){const [sx,sy]=project(m.x,m.y);list.push({y:sy,f:()=>drawMob(m,sx,sy)})}
 for(const h of G.humans)if(!h.dead&&hyp(h.x-P.x,h.y-P.y)<VIEW+60){const [sx,sy]=project(h.x,h.y);list.push({y:sy,f:()=>drawHuman(h,sx,sy)})}
 list.sort((a,b)=>a.y-b.y);for(const d of list)d.f();
 for(const p of G.proj){const [sx,sy]=project(p.x,p.y),y=sy-18*Z,PA=art('proj-'+p.type);if(PA){const [vx,vy]=aimScreen(Math.atan2(p.vy,p.vx));drawFrame(ctx,PA,frameAt(PA,null,G.t),sx,y,PIX,{rot:Math.atan2(vy,vx),anchor:'center'});if(p.type!=='arrow')G.lights.push({x:p.x,y:p.y,r:p.type==='fire'?120:80,i:.8});continue}if(p.type==='arrow'){const [ex,ey]=project(p.x-p.vx*.03,p.y-p.vy*.03);ctx.strokeStyle=p.c;ctx.lineWidth=2*Z;ctx.beginPath();ctx.moveTo(sx,y);ctx.lineTo(ex,ey-18*Z);ctx.stroke()}else{ctx.fillStyle=p.c;ctx.beginPath();ctx.arc(sx,y,(p.type==='fire'?6:4.5)*Z,0,TAU);ctx.fill();ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(sx,y,2*Z,0,TAU);ctx.fill();G.lights.push({x:p.x,y:p.y,r:p.type==='fire'?120:80,i:.8})}}
 for(const h of G.humans)if(h.blades>0&&!h.dead)for(let k=0;k<6;k++){const a=h.bladeA+k*TAU/6,[sx,sy]=project(h.x+Math.cos(a)*72,h.y+Math.sin(a)*72);ctx.strokeStyle='#7dffd2';ctx.lineWidth=3*Z;ctx.beginPath();ctx.moveTo(sx-6*Z,sy-20*Z);ctx.lineTo(sx+6*Z,sy-26*Z);ctx.stroke();if(h.isPlayer)G.lights.push({x:h.x+Math.cos(a)*72,y:h.y+Math.sin(a)*72,r:50,i:.6})}
 for(const p of G.parts){if(Math.abs(p.x-P.x)>VIEW||Math.abs(p.y-P.y)>VIEW)continue;const [sx,sy]=project(p.x,p.y);ctx.fillStyle=p.c;const s=p.s*Z;ctx.fillRect(sx-s/2,sy-p.z*Z*.8-s/2,s,s)}
 for(const f of G.fx)if(f.type==='bolt'){const al=f.t/f.max;ctx.strokeStyle=`rgba(200,235,255,${al})`;ctx.lineWidth=3*Z;ctx.beginPath();f.pts.forEach((pt,i)=>{const [sx,sy]=project(pt[0],pt[1]);if(i===0)ctx.moveTo(sx,sy-20*Z);else{const [px,py]=project(f.pts[i-1][0],f.pts[i-1][1]);for(let s=1;s<5;s++)ctx.lineTo(px+(sx-px)*s/5+rnd(-8,8)*Z,py+(sy-py)*s/5-20*Z+rnd(-8,8)*Z);ctx.lineTo(sx,sy-20*Z)}G.lights.push({x:pt[0],y:pt[1],r:160,i:al})});ctx.stroke()}
 // light sources
 if(!P.dead){G.lights.push({x:P.x,y:P.y,r:135,i:1})}
 for(const f of G.fx)if(f.type!=='arc'&&f.type!=='bolt')G.lights.push({x:f.x,y:f.y,r:f.r*1.1,i:.7*f.t/f.max});
 for(const h of G.humans)if(h!==G.player&&!h.dead&&h.weapon.type==='staff')G.lights.push({x:h.x,y:h.y,r:70,i:.5});
 for(const c of G.corpses)if(c.ash&&G.t-c.t<3)G.lights.push({x:c.x,y:c.y,r:70,i:.9*(1-(G.t-c.t)/3)});
 for(const e of [...G.mobs,...G.humans])if(!e.dead&&statusOf(e).burn&&hyp(e.x-P.x,e.y-P.y)<VIEW)G.lights.push({x:e.x,y:e.y,r:60,i:.7});
 drawDarkness(P);
 ctx.setTransform(RS,0,0,RS,0,0);ctx.drawImage(dark,0,0,W,H);
 glows(P);grade();
 ctx=mctx;RS=DPR;ctx.setTransform(RS,0,0,RS,0,0);ctx.imageSmoothingEnabled=false;ctx.drawImage(low,0,0,low.width*PIX,low.height*PIX);
 afterDark(P,VIEW);
 drawHUD(P);
 if(G.showMap)drawMap()}
function drawFloor(VIEW){if(!TEX)buildTex();const P=G.player,i0=Math.floor((P.x-VIEW)/TILE),i1=Math.floor((P.x+VIEW)/TILE),j0=Math.floor((P.y-VIEW)/TILE),j1=Math.floor((P.y+VIEW)/TILE);
 for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++){const cx=(i+.5)*TILE,cy=(j+.5)*TILE;if(hyp(cx-P.x,cy-P.y)>VIEW)continue;const r=hyp(cx,cy);if(r>RAD[6]+20)continue;const z=zoneIdx(r),hv=hash(i,j),TA=art('tile-floor-'+ZL[z]);if(TA){const f=TA.frames[Math.floor(hash(j,i)*TA.frames.length)];ctx.drawImage(TA.img,f.x,f.y,f.w,f.h,i*TILE,j*TILE,TILE+.6,TILE+.6);continue}const v=hv<.08+z*.05?3:(hv*3)|0;ctx.drawImage(TEX[z][v],i*TILE,j*TILE,TILE+.6,TILE+.6)}}
function drawFxIso(f){const al=f.t/f.max,FA=f.x!=null&&art('fx-'+f.type);
 if(FA){const n=FA.frames.length,fi=Math.min(n-1,Math.floor((1-al)*n)),sc=(f.r||24)*2/Math.max(FA.w,FA.h);drawFrame(ctx,FA,fi,f.x,f.y,sc,{anchor:'center',rot:f.type==='arc'?f.a:0});return}
 ctx.globalAlpha=al;
 if(f.type==='arc'){ctx.strokeStyle=f.c;ctx.lineWidth=10;ctx.beginPath();ctx.arc(f.x,f.y,f.r*.85,f.a-f.w/2,f.a+f.w/2);ctx.stroke()}
 else if(f.type==='spin'){ctx.strokeStyle=f.c;ctx.lineWidth=14;ctx.beginPath();ctx.arc(f.x,f.y,f.r*(1.1-al*.4),0,TAU);ctx.stroke()}
 else if(f.type==='shock'){ctx.strokeStyle='#e8c9a0';ctx.lineWidth=20*al;ctx.beginPath();ctx.arc(f.x,f.y,f.r*(1-al*.8),0,TAU);ctx.stroke()}
 else if(f.type==='nova'){ctx.fillStyle='rgba(180,10,25,.45)';ctx.beginPath();ctx.arc(f.x,f.y,f.r*(1-al*.7),0,TAU);ctx.fill()}
 else if(f.type==='blast'){ctx.fillStyle='rgba(255,140,40,.5)';ctx.beginPath();ctx.arc(f.x,f.y,f.r*(1.2-al*.6),0,TAU);ctx.fill()}
 else if(f.type==='parry'){ctx.strokeStyle='#ffe08a';ctx.lineWidth=16*al;ctx.beginPath();ctx.arc(f.x,f.y,f.r*(1.15-al*.85),0,TAU);ctx.stroke();ctx.fillStyle='rgba(255,230,160,.35)';ctx.beginPath();ctx.arc(f.x,f.y,f.r*.5*(1-al)+20,0,TAU);ctx.fill()}
 else if(f.type==='fire'){ctx.fillStyle=`rgba(255,${110+80*al|0},30,.55)`;ctx.beginPath();ctx.arc(f.x,f.y,f.r*(1.15-al*.7),0,TAU);ctx.fill();ctx.strokeStyle='#ffd36b';ctx.lineWidth=6*al;ctx.beginPath();ctx.arc(f.x,f.y,f.r*(1.2-al*.6),0,TAU);ctx.stroke()}
 else if(f.type==='ice'){ctx.strokeStyle='#c8f4ff';ctx.lineWidth=5*al;ctx.beginPath();ctx.arc(f.x,f.y,f.r*(1.1-al*.6),0,TAU);ctx.stroke();ctx.fillStyle='rgba(140,220,255,.35)';ctx.beginPath();ctx.arc(f.x,f.y,f.r*(1-al*.5),0,TAU);ctx.fill();ctx.strokeStyle='#e8fbff';ctx.lineWidth=3;for(let k=0;k<8;k++){const a=k/8*TAU,r1=f.r*.25,r2=f.r*(1.05-al*.5);ctx.beginPath();ctx.moveTo(f.x+Math.cos(a)*r1,f.y+Math.sin(a)*r1);ctx.lineTo(f.x+Math.cos(a)*r2,f.y+Math.sin(a)*r2);ctx.stroke()}}
 else if(f.type==='poison'){for(let k=0;k<6;k++){const a=k/6*TAU+k,rr=f.r*(.3+.5*(1-al));ctx.fillStyle='rgba(110,230,60,.35)';ctx.beginPath();ctx.arc(f.x+Math.cos(a)*rr*.6,f.y+Math.sin(a)*rr*.6,f.r*.45*(1.2-al*.5),0,TAU);ctx.fill()}}
 else if(f.type==='puff'){ctx.fillStyle='rgba(163,123,255,.5)';ctx.beginPath();ctx.arc(f.x,f.y,f.r*(1.2-al),0,TAU);ctx.fill()}
 ctx.globalAlpha=1}
function wallDrawables(list,VIEW){const P=G.player,pr=hyp(P.x,P.y),pa=Math.atan2(P.y,P.x),[psx,psy]=project(P.x,P.y);
 for(let i=1;i<=6;i++){const Wr=RAD[i];if(Math.abs(pr-Wr)>VIEW+40)continue;const step=40/Wr,span=Math.min(Math.PI,(VIEW+80)/Wr*1.6),k0=Math.floor((pa-span)/step),k1=Math.ceil((pa+span)/step);
  for(let k=k0;k<k1;k++){const a1=k*step,a2=a1+step,am=a1+step/2,mx=Math.cos(am)*Wr,my=Math.sin(am)*Wr;if(hyp(mx-P.x,my-P.y)>VIEW+40)continue;
   if(i<6){let gap=false;for(const d of G.doors[i])if(Math.abs(angDiff(am,d.a))*Wr<DOORW+16){gap=true;break}if(gap)continue}
   const [bx,by]=project(mx,my);list.push({y:by,f:()=>drawBlock(i,a1,a2,am,bx,by,psx,psy)})}
  if(i<6)for(const d of G.doors[i])for(const s of[-1,1]){const a=d.a+s*(DOORW+22)/Wr,x=Math.cos(a)*Wr,y=Math.sin(a)*Wr;if(hyp(x-P.x,y-P.y)>VIEW+200)continue;const [sx,sy]=project(x,y);list.push({y:sy+1,f:()=>drawTorch(sx,sy)});G.lights.push({x,y,r:190,i:.72+Math.sin(G.t*9+x)*.06+Math.random()*.06})}}}
function drawBlock(i,a1,a2,am,bx,by,psx,psy){if(!WTEX)buildTex();const out=M.b*Math.cos(am)+M.d*Math.sin(am)>0,r0=out?RAD[i]+WH:RAD[i]-WH,h=wallH()*Z,c2=ZWALL[i][1];
 const p1=project(Math.cos(a1)*r0,Math.sin(a1)*r0),p2=project(Math.cos(a2)*r0,Math.sin(a2)*r0);
 const q=[[RAD[i]-WH,a1],[RAD[i]-WH,a2],[RAD[i]+WH,a2],[RAD[i]+WH,a1]].map(([r,a])=>project(Math.cos(a)*r,Math.sin(a)*r));
 if(by>psy&&Math.abs(bx-psx)<90*Z&&by-psy<h+70*Z)ctx.globalAlpha=.3;
 const f=.6+.4*Math.abs(Math.cos(am-.785));ctx.save();ctx.transform((p2[0]-p1[0])/32,(p2[1]-p1[1])/32,0,h/32,p1[0],p1[1]-h);{const WA=art(i===6?'tile-wall-edge':'tile-wall-'+ZL[i]);if(WA){const f=WA.frames[Math.floor(hash(a1*100,i)*WA.frames.length)];ctx.drawImage(WA.img,f.x,f.y,f.w,f.h,0,0,32.8,32)}else ctx.drawImage(WTEX[i],0,0,32.8,32)}ctx.fillStyle=`rgba(0,0,0,${(1-f).toFixed(2)})`;ctx.fillRect(0,0,32.8,32);ctx.fillStyle='rgba(0,0,0,.5)';ctx.fillRect(0,27,32.8,5);ctx.restore();
 ctx.fillStyle=shade(c2,.5);ctx.beginPath();q.forEach((p,k)=>k?ctx.lineTo(p[0],p[1]-h):ctx.moveTo(p[0],p[1]-h));ctx.closePath();ctx.fill();ctx.globalAlpha=1}
function drawTorch(sx,sy){const h=(wallH()+16)*Z;ctx.fillStyle='#2a201a';ctx.fillRect(sx-4*Z,sy-h,8*Z,h);ctx.fillStyle='#4a3a2a';ctx.fillRect(sx-6*Z,sy-h,12*Z,4*Z);const fl=Math.sin(G.t*14+sx)*2*Z;ctx.fillStyle='#ff7a1a';ctx.beginPath();ctx.ellipse(sx,sy-h-8*Z,5*Z,9*Z+fl,0,0,TAU);ctx.fill();ctx.fillStyle='#ffe08a';ctx.beginPath();ctx.ellipse(sx,sy-h-6*Z,2.5*Z,5*Z,0,0,TAU);ctx.fill()}
/* ---------- cover obstacles: procedural pixel sprites ---------- */
const OBS_SPR={};
const STONE=['#77777a','#7a6e6e','#7a6262','#6e5050','#6a4444','#5a3434'];
function obsSprite(o){const vb=(o.v*6)|0,key=o.k+'|'+o.z+'|'+vb;if(OBS_SPR[key])return OBS_SPR[key];
 const rng=mulberry32(vb*7919+o.z*104729+o.k.length*31+o.k.charCodeAt(0)),R_=(a,b)=>a+rng()*(b-a),Ri=(a,b)=>Math.floor(R_(a,b+1));
 const dims={pillar:[16,36],column:[18,30],tomb:[16,20],bones:[22,12],cage:[18,30],sarc:[24,16],ribs:[30,26],altar:[24,18],fleshpillar:[16,34],spike:[12,36],maiden:[16,32],hooks:[22,32],eyestalk:[14,34],tumor:[26,22],teeth:[24,18],heart:[26,26],faces:[16,34],spine:[14,36]}[o.k]||[16,30];
 const [w,h]=dims,c=document.createElement('canvas');c.width=w+2;c.height=h+2;const g=c.getContext('2d');
 const P=(x,y,col)=>{if(x<0||y<0||x>=w||y>=h)return;g.fillStyle=col;g.fillRect(Math.round(x)+1,Math.round(y)+1,1,1)};
 const Rc=(x,y,ww,hh,col)=>{g.fillStyle=col;g.fillRect(Math.round(x)+1,Math.round(y)+1,Math.round(ww),Math.round(hh))};
 const E=(cx,cy,rx,ry,col)=>{for(let y=-Math.ceil(ry);y<=ry;y++)for(let x=-Math.ceil(rx);x<=rx;x++)if((x/rx)**2+(y/ry)**2<=1)P(cx+x,cy+y,col)};
 const L=(x0,y0,x1,y1,col)=>{const n=Math.max(Math.abs(x1-x0),Math.abs(y1-y0),1);for(let i=0;i<=n;i++)P(x0+(x1-x0)*i/n,y0+(y1-y0)*i/n,col)};
 const drip=(x,y,len,col='#6a0810')=>{for(let i=0;i<len;i++)P(x,y+i,col);P(x,y+len,'#3a0206')};
 const st=STONE[o.z],bone='#cfc6b0',bl='#7a0a10',fl='#a8545a',fd='#6e2a30',pk='#d68a8a',pus='#d6c45a';
 const bleed=n=>{for(let q=0;q<n;q++)drip(Ri(2,w-3),Ri(0,h/2),Ri(3,h/2))};
 switch(o.k){
 case'pillar':Rc(3,4,10,h-8,st);Rc(1,0,14,4,shade(st,1.1));Rc(1,h-4,14,4,shade(st,.9));for(let y=6;y<h-5;y+=3)P(5,y,shade(st,.7));L(9,8,11,16,'#2a2a2a');if(o.z)bleed(o.z+1);break;
 case'column':{const top=Ri(4,10);Rc(3,top,12,h-top-4,st);for(let x=3;x<15;x++)P(x,top-Ri(0,3),st);Rc(0,h-4,18,4,shade(st,.85));for(let q=0;q<5;q++)E(Ri(1,16),h-2,Ri(1,2),1,shade(st,.75));if(o.z)bleed(o.z);break}
 case'tomb':E(8,6,7,6,st);Rc(1,6,14,h-8,st);Rc(0,h-3,16,3,shade(st,.8));L(8,4,8,12,'#2e2e2e');L(5,7,11,7,'#2e2e2e');if(rng()<.5)L(3,10,6,16,'#202020');break;
 case'bones':for(let q=0;q<7;q++){const x=Ri(1,18),y=Ri(3,9);L(x,y,x+Ri(3,6),y+Ri(-2,2),bone);P(x,y-1,bone);P(x,y+1,bone)}E(Ri(7,14),4,3,3,bone);P(10,4,'#141010');P(12,4,'#141010');if(o.z)E(11,10,6,1.5,bl);break;
 case'cage':for(let x=1;x<17;x+=3)L(x,2,x,h-2,'#5a3a26');Rc(0,0,18,3,'#3a2618');Rc(0,h-3,18,3,'#3a2618');E(9,h-9,3,3,bone);L(9,h-6,9,h-3,bone);P(8,h-10,'#141010');P(10,h-10,'#141010');if(o.z)bleed(2);break;
 case'sarc':Rc(1,3,22,12,st);Rc(0,0,24,5,shade(st,1.15));L(12,1,12,4,'#2a2a2a');E(Ri(5,18),10,3,2,bl);drip(Ri(3,20),5,Ri(3,8));break;
 case'ribs':for(let i=0;i<5;i++){const x=3+i*6;for(let y=0;y<h-3;y++)P(x+Math.round(Math.sin(y/(h-3)*Math.PI)*3),y,bone)}L(0,h-3,w-1,h-3,bone);L(0,h-2,w-1,h-2,shade(bone,.7));for(let q=0;q<4;q++)E(Ri(4,26),Ri(6,h-6),2,1.5,fl);bleed(3);break;
 case'altar':Rc(1,6,22,12,st);Rc(0,4,24,4,shade(st,1.15));E(12,5,8,1.5,bl);for(const x of[2,21]){Rc(x,0,2,4,'#d8d0b0');P(x,-1,'#ffb040');P(x+1,0,'#ffe080')}bleed(4);break;
 case'fleshpillar':Rc(3,0,10,h,st);for(let q=0;q<5;q++)E(Ri(3,12),Ri(4,h-4),Ri(2,4),Ri(2,4),fl);for(let q=0;q<4;q++){let x=Ri(3,12),y=Ri(2,h-6);for(let s=0;s<8;s++){P(x,y,fd);x+=Ri(-1,1);y++}}bleed(2);break;
 case'spike':Rc(5,0,2,h,'#3a2a20');P(5,-1,'#aaa');E(6,12,4,7,'#5a4038');E(6,5,2,2,'#7a5a4a');L(2,10,0,16,'#5a4038');L(10,10,12,15,'#5a4038');L(4,19,3,26,'#5a4038');L(8,19,9,26,'#5a4038');drip(6,18,h-20);drip(4,14,8);break;
 case'maiden':Rc(1,1,14,h-2,'#3c3c44');E(8,8,4,5,'#56565e');P(6,7,'#0a0a0a');P(10,7,'#0a0a0a');L(6,11,10,11,'#0a0a0a');for(let y=14;y<h-3;y+=4){P(2,y,'#9a9aa2');P(13,y,'#9a9aa2')}drip(4,h-14,10);drip(11,h-10,8);break;
 case'hooks':Rc(1,0,20,2,'#2a2a2e');for(const x of[6,15]){L(x,2,x,6,'#8a8a90');E(x,15,4,8,fl);E(x,13,2,4,pk);L(x,6,x,8,'#8a8a90');drip(x,23,Ri(3,8))}break;
 case'eyestalk':for(let y=0;y<h;y++)Rc(7-Math.round(3+Math.sin(y*.4)*1.5)/2*1,y,Math.round(5+Math.sin(y*.4)*1.5),1,y%5?fl:fd);for(let q=0;q<4;q++){const x=Ri(3,10),y=Ri(2,h-8);E(x,y,2,2,'#e8e0d0');P(x,y,'#c01818');P(x,y-1,'#140a0a')}break;
 case'tumor':for(let q=0;q<6;q++)E(Ri(6,20),Ri(8,16),Ri(4,8),Ri(4,6),q%2?fl:pk);for(let q=0;q<7;q++){const x=Ri(3,22),y=Ri(4,18);E(x,y,1.5,1.5,pus);P(x,y-1,'#fff0a0')}for(let q=0;q<3;q++){let x=Ri(4,22),y=Ri(6,16);for(let s=0;s<6;s++){P(x,y,fd);x++;y+=Ri(-1,1)}}break;
 case'teeth':E(12,12,11,6,'#8a3a40');for(let q=0;q<18;q++){const x=Ri(2,21),y=Ri(4,13);Rc(x,y,2,3,'#e6dcc0');P(x,y+3,'#7a6a50')}E(12,16,8,2,bl);break;
 case'heart':E(13,14,11,10,'#8e1a22');E(9,11,5,5,'#a8242e');E(17,15,5,6,'#7a141c');Rc(9,0,3,6,'#6a1018');Rc(15,1,3,5,'#5a3a8a');L(4,4,9,8,'#6a1018');for(let q=0;q<4;q++){let x=Ri(6,20),y=Ri(8,20);for(let s=0;s<5;s++){P(x,y,'#4a0a10');x+=Ri(-1,1);y++}}bleed(3);break;
 case'faces':Rc(2,0,12,h,'#6a3a3a');for(let y=1;y<h-4;y+=8){E(8,y+3,4,3.5,'#a86a62');P(6,y+2,'#0a0505');P(10,y+2,'#0a0505');E(8,y+5,1.5,1.5,'#1a0505');drip(8,y+7,2)}break;
 case'spine':for(let y=0;y<h;y+=4){E(7,y+1,4,2,bone);P(7,y+3,shade(bone,.6));L(2,y+1,0,y+3,shade(bone,.85));L(12,y+1,14,y+3,shade(bone,.85))}bleed(2);break;
 }
 const id=g.getImageData(0,0,c.width,c.height),dd=id.data,CW=c.width,CH2=c.height,a=(x,y)=>x>=0&&y>=0&&x<CW&&y<CH2?dd[(y*CW+x)*4+3]:0,out=new Uint8ClampedArray(dd);
 for(let y=0;y<CH2;y++)for(let x=0;x<CW;x++){const q=(y*CW+x)*4;
  if(dd[q+3]){let f=1+(hash(x+vb*13,y+o.z*7)-.5)*.16;if(!a(x,y-1))f+=.22;if(!a(x+1,y))f-=.28;if(!a(x-1,y))f+=.06;f*=1.08-y/CH2*.3;out[q]=Math.min(255,dd[q]*f);out[q+1]=Math.min(255,dd[q+1]*f);out[q+2]=Math.min(255,dd[q+2]*f)}
  else if(a(x-1,y)||a(x+1,y)||a(x,y-1)||a(x,y+1)){out[q]=5;out[q+1]=2;out[q+2]=3;out[q+3]=230}}
 id.data.set(out);g.putImageData(id,0,0);return OBS_SPR[key]=c}
function drawObs(o,sx,sy,psx,psy){const OA=art('obs-'+o.k);if(OA){const fi=OA.tags.idle?frameAt(OA,'idle',G.t+o.v*3):Math.floor(o.v*OA.frames.length);ctx.fillStyle='rgba(0,0,0,.5)';ctx.beginPath();ctx.ellipse(sx,sy,o.r*1.05*Z,o.r*.5*Z,0,0,TAU);ctx.fill();if(sy>psy&&Math.abs(sx-psx)<OA.w*PIX*.6+20*Z&&sy-OA.h*PIX<psy+4*Z)ctx.globalAlpha=.35;drawFrame(ctx,OA,fi,sx,sy,PIX);ctx.globalAlpha=1;return}
 const spr=obsSprite(o),w=2.9*o.r*Z,hh=w*spr.height/spr.width,pulse=o.k==='heart'?1+Math.max(0,Math.sin(G.t*5.2))**6*.08:o.k==='tumor'?1+Math.sin(G.t*1.7+o.x)*.03:1;
 ctx.fillStyle='rgba(0,0,0,.5)';ctx.beginPath();ctx.ellipse(sx,sy,o.r*1.05*Z,o.r*.5*Z,0,0,TAU);ctx.fill();
 if(sy>psy&&Math.abs(sx-psx)<w*.6+20*Z&&sy-hh<psy+4*Z)ctx.globalAlpha=.35;
 ctx.drawImage(spr,sx-w*pulse/2,sy-hh*pulse+o.r*.35*Z,w*pulse,hh*pulse);ctx.globalAlpha=1}
/* ---------- drawing with repo art (client/art), falling back to the built-in sprites ---------- */
// Seconds since an entity started its current animation; restarts when the animation changes.
function animT(e,name){if(e._an!==name){e._an=name;e._at=G.t}return Math.max(0,G.t-e._at)}
function humanAnims(h){const Wd=WP[h.weapon.type];
 if(h.slideT>0)return['slide','jump','walk','idle'];if(h.z>0)return['jump','idle'];if(h.blocking)return['block','idle'];
 if(Wd.melee?h.swing>0:(h.cd!=null&&h.cd>Wd.cd-.22))return['attack-'+h.weapon.type,'attack','idle'];
 if(h.flash>0)return['hurt','idle'];if(h.moving)return['walk','idle'];return['idle']}
function mobAnims(m){if(m.stun>0)return['stun','hurt','idle'];if(m.wind>0){m._wound=1;return['windup','attack','idle']}
 if(m._wound){m._wound=0;m._hitT=G.t}if(m._hitT!=null&&G.t-m._hitT<.45)return['attack','idle'];
 if(m.ranged&&m.cd!=null&&m.cd>1.05)return['attack','idle'];if(m.flash>0)return['hurt','idle'];if(m.moving)return['walk','idle'];return['idle']}
// Draws an animated body (and its armor layer when armored). Returns size info, or null when there is no art.
// `armor` is null for none, or 0 plain and 1–3 magic: <name>.armor-r1 … r3 if drawn, else <name>.armor with an outline.
function drawBody(e,keys,names,x,y,sc,flip,armor,v){const sh=firstArt(keys);if(!sh)return null;
 const tag=resolveTag(sh,names),fi=frameAt(sh,tag,animT(e,tag||'_')),u=PIX*sc;
 drawFrame(ctx,sh,fi,x,y,u,{flip,v});
 const tint=statusTint(e);if(tint)drawFrame(ctx,sh,fi,x,y,u,{flip,v:tint,alpha:.3+.12*Math.sin(G.t*10)});
 if(armor!=null){const ar=(armor&&art(sh.key+'.armor-r'+armor))||art(sh.key+'.armor');if(ar){const at=resolveTag(ar,names);drawFrame(ctx,ar,at?frameAt(ar,at,animT(e,tag||'_')):Math.min(fi,ar.frames.length-1),x,y,u,{flip,v,outline:armor?RAR_C[armor]:null})}}
 return{sh,fi,u,w:sh.w*u,hh:sh.h*u}}
function weaponArt(w){const r=w.mg?.r;return firstArt(r?[`weapon-${w.type}-${w.tier}-r${r}`,`weapon-${w.type}-r${r}`,`weapon-${w.type}-${w.tier}`,`weapon-${w.type}`]:[`weapon-${w.type}-${w.tier}`,`weapon-${w.type}`])}
function aimScreen(a){const sdx=M.a*Math.cos(a)+M.c*Math.sin(a),sdy=M.b*Math.cos(a)+M.d*Math.sin(a),l=hyp(sdx,sdy)||1;return[sdx/l,sdy/l]}
function lit(e){const P=G.player,d=hyp(e.x-P.x,e.y-P.y);return d<170||(d<sightLen(P)&&Math.abs(angDiff(Math.atan2(e.y-P.y,e.x-P.x),P.aim))<coneHalf(P))}
function label(s,x,y,size,c){G.labels.push([s,x,y,size,c])}
function drawHuman(h,sx,sy){const lift=(h.z||0)*Z*.8,[ux,uy]=aimScreen(h.aim),face=ux<0?-1:1,sh0=1/(1+lift/(40*Z));
 ctx.fillStyle='rgba(0,0,0,.55)';ctx.beginPath();ctx.ellipse(sx,sy,10*Z*sh0,4.5*Z*sh0,0,0,TAU);ctx.fill();
 const keys=humanKeys(h),A=firstArt(keys);let hh,hand=null;
 if(A){// repo art: animation tags do the posing, so no bob or tilt
  const names=humanAnims(h),flip=h.slideT>0?aimScreen(Math.atan2(h.slideY,h.slideX))[0]<0:face<0,armored=armorLook(h);
  const tag=resolveTag(A,names),fi=frameAt(A,tag,animT(h,tag||'_')),u=PIX,y0=sy-lift;hh=A.h*u;
  const hs=slicePoint(A,'hand',fi),fp=slicePoint(A,'feet',fi)||{px:A.w/2,py:A.h};
  if(hs)hand=[sx+(hs.px-fp.px)*u*(flip?-1:1),y0-(fp.py-hs.py)*u];
  const PX=hh/16,wpn=()=>{if(!(h.slideT>0))drawWeapon(h,sx,y0,ux,uy,PX,hand)};
  if(uy<0)wpn();drawBody(h,keys,names,sx,y0,1,flip,armored,h.flash>0&&!A.tags.hurt?'w':'');if(uy>=0)wpn();
 }else{const spr=sprite('hum',h.pal,h.flash>0?'w':''),[w,hh0]=spriteDims(spr,1),PX=hh0/16,bob=(h.moving&&!h.z&&!(h.slideT>0)?Math.abs(Math.sin(h.walk*10))*1.5*PIX:0)+lift;hh=hh0;
  const al=armorLook(h),arm=()=>{if(al!=null)drawOutlined(sprite('harm','arm'+al,h.flash>0?'w':''),-w/2,-hh,w,hh,al?RAR_C[al]:null,w/spr.width)};
  if(h.slideT>0){const [sdx]=aimScreen(Math.atan2(h.slideY,h.slideX)),f2=sdx<0?-1:1;ctx.save();ctx.translate(sx,sy);ctx.rotate(f2*1.3);if(f2<0)ctx.scale(-1,1);ctx.drawImage(spr,-w/2,-hh,w,hh);arm();ctx.restore();drawStatus(h,sx,sy,hh);return}
  if(uy<0)drawWeapon(h,sx,sy-bob,ux,uy,PX);
  ctx.save();ctx.translate(sx,sy-bob);if(face<0)ctx.scale(-1,1);ctx.drawImage(spr,-w/2,-hh,w,hh);tintOver(h,spr,w,hh);arm();ctx.restore();
  if(uy>=0)drawWeapon(h,sx,sy-bob,ux,uy,PX)}
 drawStatus(h,sx,sy-lift,hh);
 const PX=hh/16;
 if(h.blocking&&!(A&&A.tags.block)){const a=Math.atan2(uy,ux),cx2=sx+ux*3*PX,cy2=sy-lift-7*PX;ctx.strokeStyle='rgba(205,215,235,.85)';ctx.lineWidth=2.6*Z;ctx.beginPath();ctx.arc(cx2,cy2,9*PX,a-1,a+1);ctx.stroke();ctx.strokeStyle='rgba(255,255,255,.35)';ctx.lineWidth=1.2*Z;ctx.beginPath();ctx.arc(cx2,cy2,10.5*PX,a-.8,a+.8);ctx.stroke()}
 if(h!==G.player&&lit(h)){const hostile=pvpOK(G.player,h);label(h.name,sx,sy-hh-6*PIX,16,hostile?'#ff6b6b':'#bfb4a0');bar(sx,sy-hh-3*PIX,30*Z,h.hp/h.maxHp,'#c0202c')}}
// Weapons point at the aim and swing through melee attacks. Magic weapons get an outline in their
// rarity's colour and a glow in their element's. A weapon sheet with a `swing` tag plays it instead of
// being rotated through the swing.
function drawWeapon(h,sx,sy,ux,uy,PX,hand){const w=h.weapon,col=TIER_C[w.tier],oc=w.mg?RAR_C[w.mg.r]:null,ec=w.mg?.fx?ELEM[w.mg.fx].c:null,hx=hand?hand[0]:sx+ux*4*PX,hy=hand?hand[1]:sy-7*PX+uy*2*PX,melee=WP[w.type].melee;let ang=Math.atan2(uy,ux);
 const WA=weaponArt(w),swingTag=WA&&melee&&h.swing>0&&WA.tags.swing;
 if(melee&&h.swing>0&&!swingTag)ang+=(h.swing*2-1)*1.1;const dx=Math.cos(ang),dy=Math.sin(ang);ctx.lineCap='round';
 if(ec){ctx.shadowColor=ec;ctx.shadowBlur=(8+3*Math.sin(G.t*9))*Z}
 if(WA){const fi=swingTag?(()=>{const T=WA.tags.swing,n=T.to-T.from+1;return T.from+Math.min(n-1,Math.floor((1-h.swing)*n))})():frameAt(WA,resolveTag(WA,['idle']),G.t);drawFrame(ctx,WA,fi,hx,hy,PIX,{rot:ang,flipY:ux<0,anchor:'grip',outline:oc});ctx.shadowBlur=0;return}
 const draw=(o,add)=>{const C=c=>o||c,ln=(x1,y1,x2,y2,c,lw)=>{ctx.strokeStyle=C(c);ctx.lineWidth=lw+add;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke()};
  if(w.type==='sword'){ln(hx-dx*2*PX,hy-dy*2*PX,hx+dx*PX,hy+dy*PX,'#3a2a1a',2.5*Z);ln(hx+dx*PX-dy*2*PX,hy+dy*PX+dx*2*PX,hx+dx*PX+dy*2*PX,hy+dy*PX-dx*2*PX,'#6b5a3a',2*Z);ln(hx+dx*PX,hy+dy*PX,hx+dx*13*PX,hy+dy*13*PX,col,2.6*Z)}
  else if(w.type==='mace'){ln(hx-dx*PX,hy-dy*PX,hx+dx*10*PX,hy+dy*10*PX,'#5a3e22',2.4*Z);ctx.fillStyle=C(col);ctx.beginPath();ctx.arc(hx+dx*11*PX,hy+dy*11*PX,3*PX+add/2,0,TAU);ctx.fill();if(!o){ctx.fillStyle='#222';for(let k=0;k<4;k++){const a=ang+k*Math.PI/2+.6;ctx.fillRect(hx+dx*11*PX+Math.cos(a)*3.4*PX-Z,hy+dy*11*PX+Math.sin(a)*3.4*PX-Z,2*Z,2*Z)}}}
  else if(w.type==='bow'){ctx.strokeStyle=C('#6b4a2a');ctx.lineWidth=2.4*Z+add;ctx.beginPath();ctx.arc(hx,hy,6*PX,ang-1.2,ang+1.2);ctx.stroke();ln(hx+Math.cos(ang-1.2)*6*PX,hy+Math.sin(ang-1.2)*6*PX,hx+Math.cos(ang+1.2)*6*PX,hy+Math.sin(ang+1.2)*6*PX,col,1.2*Z)}
  else{ln(hx-dx*6*PX,hy-dy*6*PX,hx+dx*11*PX,hy+dy*11*PX,'#5a3e22',2.4*Z);ctx.fillStyle=C(ec||col);if(!o&&!ec){ctx.shadowColor=col;ctx.shadowBlur=10*Z}ctx.beginPath();ctx.arc(hx+dx*12*PX,hy+dy*12*PX,2.4*PX+add/2,0,TAU);ctx.fill()}};
 if(oc){const sb=ctx.shadowBlur;ctx.shadowBlur=0;draw(oc,2*Z);ctx.shadowBlur=sb}draw(null,0);ctx.shadowBlur=0}
// Burning, poisoned and chilled characters: art sheets status-burn / status-poison / status-chill if drawn,
// otherwise flickering flames, rising bubbles and a frosty ring.
function tintOver(e,spr,w,hh){const t=statusTint(e);if(!t)return;ctx.globalAlpha=.3+.12*Math.sin(G.t*10);ctx.drawImage(silhouette(spr,t),-w/2,-hh,w,hh);ctx.globalAlpha=1}
function drawStatus(e,sx,sy,hh){const S=statusOf(e);if(!S.burn&&!S.poison&&!S.chill)return;
 for(const [on,key] of [[S.burn,'status-burn'],[S.poison,'status-poison'],[S.chill,'status-chill']]){if(!on)continue;const A=art(key);
  if(A){drawFrame(ctx,A,frameAt(A,null,G.t+(e.id||0)*.37),sx,sy,PIX);continue}
  if(key==='status-burn'){for(let k=0;k<6;k++){const ph=(G.t*2.4+k*.25+(e.id||0)*.13)%1,x=sx+Math.sin(k*2.1+G.t*7)*8*Z,y=sy-hh*.15-ph*hh*.9,s=(3.4-ph*2)*PIX;ctx.fillStyle=ph<.4?'#ffe08a':ph<.7?'#ff8a1a':'#c0301a';ctx.globalAlpha=1-ph*.7;ctx.fillRect(x-s/2,y-s/2,s,s)}ctx.globalAlpha=1}
  else if(key==='status-poison'){for(let k=0;k<3;k++){const ph=(G.t*.9+k/3+(e.id||0)*.21)%1,x=sx+Math.sin(k*2.7)*7*Z,y=sy-hh*.3-ph*hh*.7;ctx.fillStyle='#7dff4a';ctx.globalAlpha=.85-ph*.7;ctx.beginPath();ctx.arc(x,y,(1.3+ph*.8)*PIX,0,TAU);ctx.fill()}ctx.globalAlpha=1}
  else{ctx.strokeStyle='rgba(160,230,255,.8)';ctx.lineWidth=1.5*Z;ctx.beginPath();ctx.ellipse(sx,sy,12*Z,5*Z,0,0,TAU);ctx.stroke();for(let k=0;k<5;k++){const a=k/5*TAU+G.t*.5,x=sx+Math.cos(a)*12*Z,y=sy+Math.sin(a)*5*Z;ctx.fillStyle='#e8fbff';ctx.fillRect(x-Z,y-3*Z,2*Z,3*Z)}}}}
function bar(x,y,w,f,c){ctx.fillStyle='rgba(0,0,0,.7)';ctx.fillRect(x-w/2-1,y-1,w+2,5);ctx.fillStyle=c;ctx.fillRect(x-w/2,y,w*clamp(f,0,1),3)}
function drawMob(m,sx,sy){const fl=m.float?6*Z+Math.sin(G.t*3+m.walk)*4*Z:0,A=art(m.type),bossK=m.boss?1.5:1;
 if(m.boss){const g=ctx.createRadialGradient(sx,sy,0,sx,sy,40*Z*m.scale);g.addColorStop(0,'rgba(255,40,10,.5)');g.addColorStop(1,'rgba(255,40,10,0)');ctx.fillStyle=g;ctx.beginPath();ctx.ellipse(sx,sy,40*Z*m.scale,20*Z*m.scale,0,0,TAU);ctx.fill()}
 ctx.fillStyle='rgba(0,0,0,.55)';ctx.beginPath();ctx.ellipse(sx,sy,m.rad*.9*Z,m.rad*.42*Z,0,0,TAU);ctx.fill();
 if(m.wind>0){ctx.strokeStyle=`rgba(255,30,30,${.4+.6*(1-m.wind/.3)})`;ctx.lineWidth=2*Z;ctx.beginPath();ctx.ellipse(sx,sy,(m.rad+12)*Z,(m.rad+12)*.5*Z,0,0,TAU);ctx.stroke()}
 let hh;
 if(A){if(m.float)ctx.globalAlpha=.85;const b=drawBody(m,[m.type],mobAnims(m),sx,sy-fl,bossK,m.face<0,m.armor>0?0:null,m.flash>0&&!A.tags.hurt?'w':'');ctx.globalAlpha=1;hh=b.hh}
 else{const spr=sprite(m.spr,m.pal,m.flash>0?'w':''),[w,hh0]=spriteDims(spr,m.scale),bob=m.moving&&!m.float?Math.abs(Math.sin(m.walk*9))*1.5*PIX:0;hh=hh0;
  ctx.save();ctx.translate(sx,sy-fl-bob);if(m.face<0)ctx.scale(-1,1);if(m.float)ctx.globalAlpha=.8;if(m.stun>0)ctx.rotate(Math.sin(G.t*20)*.06);if(m.wind>0)ctx.translate((1-m.wind/.3)*3*PIX,0);ctx.drawImage(spr,-w/2,-hh,w,hh);tintOver(m,spr,w,hh);ctx.restore()}
 drawStatus(m,sx,sy-fl,hh);
 if(m.stun>0&&lit(m))label('*',sx,sy-hh-fl-2*PIX,22,'#ffe08a');
 if(m.boss&&lit(m))label(m.name,sx,sy-hh-fl-10*PIX,18,'#ffb052');
 if(m.hp<m.maxHp||m.boss){const bw=(m.boss?60:28)*Z;bar(sx,sy-hh-fl-4*PIX,bw,m.hp/m.maxHp,'#c0202c');if(m.armorMax>0)bar(sx,sy-hh-fl-7*PIX,bw,m.armor/m.armorMax,'#a8b0b8')}}
/* ---------- turning to ash ----------
   Built-in death for characters: the body flares like an ember, chars grey from the edges, then crumbles
   from the head down into a pile of ash, with a few flakes drifting up. Each pixel of the body becomes a
   particle, so it works for the built-in sprite and for Aseprite art without a `death` tag. */
const ASH={heat:.25,char:.7,crumble:.6,spread:.95,focus:2.4,fall:150};
function seeded(seed){let a=seed>>>0||1;return()=>{a=(a+0x6D2B79F5)|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function ashBody(c){// the body as it stood: built-in sprite or the art's idle frame, plus its armor
 const A=firstArt(c.keys);let cv2,u;
 if(A){const fi=frameAt(A,resolveTag(A,['idle']),0);cv2=document.createElement('canvas');cv2.width=A.w+8;cv2.height=A.h+4;const g=cv2.getContext('2d');drawFrame(g,A,fi,cv2.width/2,cv2.height,1,{flip:c.flip});
  if(c.al!=null){const ar=(c.al&&art(A.key+'.armor-r'+c.al))||art(A.key+'.armor');if(ar)drawFrame(g,ar,Math.min(fi,ar.frames.length-1),cv2.width/2,cv2.height,1,{flip:c.flip})}u=PIX}
 else{const spr=sprite('hum',c.pal,''),arm=c.al!=null?sprite('harm','arm'+c.al,''):null;cv2=document.createElement('canvas');cv2.width=spr.width;cv2.height=spr.height;const g=cv2.getContext('2d');if(c.flip){g.translate(spr.width,0);g.scale(-1,1)}g.drawImage(spr,0,0);if(arm)g.drawImage(arm,0,0);u=spriteDims(spr,1)[0]/spr.width}
 return{cv:cv2,u}}
function ashBuild(c){const {cv:src,u}=ashBody(c),W2=src.width,H2=src.height,d=src.getContext('2d').getImageData(0,0,W2,H2).data,step=W2*H2>2400?2:1,R=seeded(c.seed),ps=[];
 for(let y=0;y<H2;y+=step)for(let x=0;x<W2;x+=step){const i=(y*W2+x)*4;if(d[i+3]<40)continue;
  const px=x-W2/2,py=y-H2,top=1-y/H2,g=64+R()*64,flake=R()<.1,ember=R()<.14;
  const th=ASH.crumble+(1-top)*ASH.spread+R()*.25,vx=(px/W2*14)+(R()-.5)*14,vy=-R()*10;
  // where it lands: a low mound, highest in the middle
  const tl=(-vy+Math.sqrt(vy*vy+2*ASH.fall*Math.max(0,-py)))/ASH.fall,lx=clamp(px+vx*tl,-W2*.42,W2*.42),ly=-(.3+.7*R())*Math.max(0,1-Math.abs(lx)/(W2*.42))**.8*H2*.22;
  ps.push({px,py,r:d[i],g:d[i+1],b:d[i+2],a:d[i+3]/255,ash:g,th,vx,vy,tl,lx,ly,flake,ember,ph:R()*TAU})}
 return{ps,u,step}}
function drawAsh(c,sx,sy,age){const B=c.ashB||(c.ashB=ashBuild(c)),u=B.u,sz=u*B.step+.5,fade=age>40?Math.max(0,1-(age-40)/10):1;if(fade<=0)return;
 const heat=clamp(age/ASH.heat,0,1),char=clamp((age-ASH.heat)/(ASH.char-ASH.heat),0,1);
 for(const p of B.ps){let x=p.px,y=p.py,r,g,b,al=p.a*fade;
  // colour: own colour → ember orange → ash grey (embers keep glowing a while)
  const mix=(c1,c2,t)=>c1+(c2-c1)*t,er=255,eg=120,eb=40;
  r=mix(mix(p.r,er,heat*.6),p.ash,char);g=mix(mix(p.g,eg,heat*.6),p.ash-4,char);b=mix(mix(p.b,eb,heat*.6),p.ash-8,char);
  const glow=p.ember&&age<4?.5+.5*Math.sin(age*14+p.ph):0;if(glow&&char>0){const k=glow*(1-clamp((age-1.5)/2.5,0,1));r=mix(r,255,k);g=mix(g,140,k);b=mix(b,50,k)}
  if(age>p.th){const t=age-p.th;
   if(p.flake){if(t>1.4)continue;x+=p.vx*.3*t+Math.sin(t*5+p.ph)*3;y-=t*22;al*=1-t/1.4}
   else if(t>=p.tl){x=p.lx;y=p.ly}else{x+=p.vx*t;y+=p.vy*t+.5*ASH.fall*t*t}}
  ctx.globalAlpha=al;ctx.fillStyle=`rgb(${r|0},${g|0},${b|0})`;ctx.fillRect(sx+x*u,sy+y*u,sz,sz)}
 ctx.globalAlpha=1}
function drawCorpse(c,sx,sy){const A=firstArt(c.keys||[]),age=G.t-c.t;
 if(c.ash&&!(A&&A.tags.death)){drawAsh(c,sx,sy,age);return}
 if(A&&A.tags.death){ctx.save();ctx.globalAlpha=age>40?Math.max(0,1-(age-40)/10):1;drawFrame(ctx,A,frameAt(A,'death',age),sx,sy,PIX*(c.scale>1.6?1.5:1),{flip:c.flip});ctx.restore();return}
 if(A){ctx.save();ctx.globalAlpha=age>40?Math.max(0,1-(age-40)/10):1;ctx.translate(sx,sy-2*PIX);ctx.rotate(c.flip?1.45:-1.45);drawFrame(ctx,A,0,0,0,PIX,{anchor:'center',v:'d'});ctx.restore();return}
 const spr=sprite(c.spr,c.pal,'d'),[w,hh]=spriteDims(spr,c.scale);ctx.save();ctx.globalAlpha=age>40?Math.max(0,1-(age-40)/10):1;ctx.translate(sx,sy-2*PIX);ctx.rotate(c.flip?1.45:-1.45);ctx.drawImage(spr,-w/2,-hh*.6,w,hh);ctx.restore()}
function drawItem(it,sx,sy){const pulse=.6+.4*Math.sin(G.t*4+sx),r=(it.k==='w'?it.w.mg?.r:it.mg?.r)||0,oc=r?RAR_C[r]:null;ctx.lineCap='round';
 if(r){// a soft pillar of light in the rarity's colour so magic loot stands out in the dark
  const g=ctx.createLinearGradient(0,sy-60*Z,0,sy);g.addColorStop(0,'rgba(0,0,0,0)');g.addColorStop(1,oc+'66');ctx.fillStyle=g;ctx.fillRect(sx-5*Z,sy-60*Z,10*Z,60*Z)}
 const IA=it.k==='w'?weaponArt(it.w):it.k==='armor'?((r&&art('item-armor-r'+r))||art('item-armor')):art(it.k==='potH'?'item-potion-health':'item-potion-mana');
 if(IA){if(it.k==='w'&&(it.w.tier||it.w.lvl||r)){ctx.shadowColor=oc||TIER_C[it.w.tier];ctx.shadowBlur=12*pulse*Z}drawFrame(ctx,IA,frameAt(IA,null,G.t),sx,sy-4*Z,PIX,it.k==='w'?{rot:-.5,anchor:'center',outline:oc}:{outline:oc});ctx.shadowBlur=0;return}
 if(it.k==='w'){const c=TIER_C[it.w.tier],lift=r?3*Z:0;ctx.shadowColor=oc||c;ctx.shadowBlur=(it.w.tier||it.w.lvl||r?14:6)*pulse*Z;
  if(oc){ctx.strokeStyle=oc;ctx.lineWidth=5.5*Z;ctx.beginPath();ctx.moveTo(sx-12*Z,sy-2*Z-lift);ctx.lineTo(sx+12*Z,sy-12*Z-lift);ctx.stroke()}
  ctx.strokeStyle=it.w.mg?.fx?ELEM[it.w.mg.fx].c:c;ctx.lineWidth=3*Z;ctx.beginPath();ctx.moveTo(sx-12*Z,sy-2*Z-lift);ctx.lineTo(sx+12*Z,sy-12*Z-lift);ctx.stroke();ctx.strokeStyle='#5a3e22';ctx.beginPath();ctx.moveTo(sx-12*Z,sy-2*Z-lift);ctx.lineTo(sx-6*Z,sy-4.5*Z-lift);ctx.stroke();ctx.shadowBlur=0}
 else if(it.k==='armor'){const metal=['#8d96a1','#7d93bd','#9a7fb8','#d2a94a'][r];ctx.fillStyle=metal;ctx.beginPath();ctx.moveTo(sx-8*Z,sy-16*Z);ctx.lineTo(sx+8*Z,sy-16*Z);ctx.lineTo(sx+7*Z,sy-6*Z);ctx.lineTo(sx,sy-1*Z);ctx.lineTo(sx-7*Z,sy-6*Z);ctx.closePath();if(oc){ctx.shadowColor=oc;ctx.shadowBlur=10*pulse*Z}ctx.fill();ctx.shadowBlur=0;ctx.strokeStyle=oc||'#3a3a44';ctx.lineWidth=(oc?2.2:1.5)*Z;ctx.stroke()}
 else{const c=it.k==='potH'?'#e0313f':'#3f7dff';ctx.fillStyle='#ccc';ctx.fillRect(sx-2*Z,sy-17*Z,4*Z,5*Z);ctx.fillStyle=c;ctx.shadowColor=c;ctx.shadowBlur=8*pulse*Z;ctx.beginPath();ctx.arc(sx,sy-8*Z,6*Z,0,TAU);ctx.fill();ctx.shadowBlur=0}}
function drawDarkness(P){const d=dctx;d.globalCompositeOperation='source-over';d.setTransform(1,0,0,1,0,0);d.clearRect(0,0,dark.width,dark.height);d.fillStyle=`rgba(${2+zoneOf(P)*2},1,${3-zoneOf(P)*.4|0},.986)`;d.fillRect(0,0,dark.width,dark.height);
 d.globalCompositeOperation='destination-out';setIso(d);
 for(const L of G.lights){const g=d.createRadialGradient(L.x,L.y,0,L.x,L.y,L.r);g.addColorStop(0,`rgba(0,0,0,${L.i})`);g.addColorStop(.55,`rgba(0,0,0,${L.i*.65})`);g.addColorStop(1,'rgba(0,0,0,0)');d.fillStyle=g;d.beginPath();d.arc(L.x,L.y,L.r,0,TAU);d.fill()}
 if(!P.dead){const L=sightLen(P),s=coneHalf(P),fl=1+Math.sin(G.t*9)*.012,g=d.createRadialGradient(P.x,P.y,20,P.x,P.y,L*fl);g.addColorStop(0,'rgba(0,0,0,1)');g.addColorStop(.7,'rgba(0,0,0,.85)');g.addColorStop(1,'rgba(0,0,0,0)');d.fillStyle=g;d.beginPath();d.moveTo(P.x,P.y);d.arc(P.x,P.y,L*fl,P.aim-s,P.aim+s);d.closePath();d.fill()}
 d.globalCompositeOperation='source-over'}
function glows(P){
 ctx.globalCompositeOperation='lighter';
 for(let i=1;i<=5;i++)for(const d of G.doors[i])for(const s of[-1,1]){const a=d.a+s*(DOORW+22)/RAD[i],x=Math.cos(a)*RAD[i],y=Math.sin(a)*RAD[i];if(hyp(x-P.x,y-P.y)>3200)continue;const [sx,sy]=project(x,y),ty=sy-(wallH()+24)*Z,r=(24+Math.sin(G.t*11+x)*2)*Z,g=ctx.createRadialGradient(sx,ty,0,sx,ty,r);g.addColorStop(0,'rgba(255,140,50,.6)');g.addColorStop(1,'rgba(255,80,20,0)');ctx.fillStyle=g;ctx.beginPath();ctx.arc(sx,ty,r,0,TAU);ctx.fill()}
 for(const m of G.mobs){if(hyp(m.x-P.x,m.y-P.y)>1000||art(m.type))continue;const spr=sprite(m.spr,m.pal,'',[m.type]),[,hh,u]=spriteDims(spr,m.scale),bst=m.spr==='beast',fl=m.float?6*Z+Math.sin(G.t*3+m.walk)*4*Z:0,[sx,sy]=project(m.x,m.y),ey=sy-fl-hh+(bst?9:5)*u;ctx.fillStyle=PAL[m.pal].e;ctx.globalAlpha=.9;for(const o of bst?[-3.5,4.5]:[-3.5,3.5]){const ox=(m.face<0?-o:o)*u;ctx.fillRect(sx+ox-u,ey,2*u,1.5*u)}}
 ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over'}
const GRADE=['#c2c2c2','#ccb8b8','#d4a8a6','#da9894','#e08884','#e87674'];
function ringT(e){const r=hyp(e.x,e.y),z=zoneIdx(r);return Math.min(5,z+clamp((r-RAD[z])/(RAD[z+1]-RAD[z]),0,1)*.999-.5+.5)}
function mix(a,b,t){const A=rgbOf(a),B=rgbOf(b);return`rgb(${A.map((v,i)=>v+(B[i]-v)*t|0).join(',')})`}
function grade(){const rt=clamp(ringT(G.player)-.5,0,5),z0=Math.floor(rt),z1=Math.min(5,z0+1);ctx.setTransform(1,0,0,1,0,0);ctx.globalCompositeOperation='multiply';ctx.fillStyle=mix(GRADE[z0],GRADE[z1],rt-z0);ctx.fillRect(0,0,low.width,low.height);ctx.globalCompositeOperation='overlay';ctx.globalAlpha=.13;const ox=Math.random()*128|0,oy=Math.random()*128|0;for(let x=-ox;x<low.width;x+=128)for(let y=-oy;y<low.height;y+=128)ctx.drawImage(GRAIN,x,y);ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over'}
function afterDark(P,VIEW){
 const vg=ctx.createRadialGradient(W/2,H/2,Math.min(W,H)*.3,W/2,H/2,Math.max(W,H)*.72);vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(0,0,0,.8)');ctx.fillStyle=vg;ctx.fillRect(0,0,W,H);
 for(const l of G.labels)text(l[0],l[1],l[2],l[3],l[4],'center');
 for(const t of G.texts){const [sx,sy]=project(t.x,t.y);ctx.globalAlpha=Math.min(1,t.life*2);text(t.s,sx,sy-t.z*Z,t.size,t.c,'center')}ctx.globalAlpha=1;
 if(!P.dead){const it=nearestItem(P);if(it){const [sx,sy]=project(it.x,it.y);const req=it.k==='w'?TIER_REQ[it.w.tier]:0,ok=it.k!=='w'||P.skills[WP[it.w.type].skill]>=req;text(`[${IN.label('pickup',IN.device,true)}] ${itemLabel(it)}${it.k==='w'?' · '+TIER_N[it.w.tier]:''}${ok?'':' · needs '+SKN[WP[it.w.type].skill]+' '+req}`,sx,sy-30*Z,18,it.k==='w'?(ok?gearColor(it.w):'#e09a9a'):it.mg?RAR_C[it.mg.r]:'#e8dcc4','center');
  const mg=it.k==='w'?it.w.mg:it.mg,lines=describeMagic(mg,it.k==='w'?'w':'a');lines.forEach((l,i)=>text(l,sx,sy-30*Z-18*(lines.length-i),15,'#cfc6b4','center'))}}
 for(const s of G.splats){const al=Math.min(1,s.life/s.max*1.5)*.85;ctx.fillStyle=`rgba(140,6,16,${al})`;ctx.beginPath();ctx.arc(s.x,s.y,s.r,0,TAU);ctx.fill();const grow=(s.max-s.life)*40;for(const [dx,ln] of s.d){ctx.fillRect(s.x+dx*s.r*.7-3,s.y,6,s.r*.4+grow*ln)}}
 if(zoneOf(P)===5){const b=Math.max(0,Math.sin(G.t*2.6))**8*.22;if(b>.01){const g=ctx.createRadialGradient(W/2,H/2,Math.min(W,H)*.25,W/2,H/2,Math.max(W,H)*.7);g.addColorStop(0,'rgba(120,0,0,0)');g.addColorStop(1,`rgba(140,0,8,${b})`);ctx.fillStyle=g;ctx.fillRect(0,0,W,H)}}
 if(G.hurtT>0){const g=ctx.createRadialGradient(W/2,H/2,Math.min(W,H)*.3,W/2,H/2,Math.max(W,H)*.7);g.addColorStop(0,'rgba(160,0,0,0)');g.addColorStop(1,`rgba(160,0,0,${G.hurtT})`);ctx.fillStyle=g;ctx.fillRect(0,0,W,H)}
 if(P.hp<P.maxHp*.25&&!P.dead){const g=ctx.createRadialGradient(W/2,H/2,Math.min(W,H)*.35,W/2,H/2,Math.max(W,H)*.7);g.addColorStop(0,'rgba(120,0,0,0)');g.addColorStop(1,`rgba(120,0,0,${.25+.15*Math.sin(G.t*6)})`);ctx.fillStyle=g;ctx.fillRect(0,0,W,H)}}
function text(s,x,y,size,col,align='left',font){ctx.font=font==='P'?`${size}px 'Pirata One',serif`:`${size}px 'VT323',ui-monospace,monospace`;ctx.textAlign=align;ctx.textBaseline='alphabetic';ctx.fillStyle='rgba(0,0,0,.9)';ctx.fillText(s,x+1,y+1.5);ctx.fillStyle=col;ctx.fillText(s,x,y)}
function orb(cx,cy,r,f,c1,c2,label){ctx.save();ctx.beginPath();ctx.arc(cx,cy,r,0,TAU);ctx.fillStyle='#0b0708';ctx.fill();ctx.clip();const h=2*r*clamp(f,0,1),g=ctx.createLinearGradient(0,cy-r,0,cy+r);g.addColorStop(0,c1);g.addColorStop(1,c2);ctx.fillStyle=g;ctx.beginPath();ctx.moveTo(cx-r,cy+r);ctx.lineTo(cx-r,cy+r-h);for(let x=0;x<=2*r;x+=4)ctx.lineTo(cx-r+x,cy+r-h+Math.sin(x*.12+G.t*3)*2);ctx.lineTo(cx+r,cy+r);ctx.fill();ctx.fillStyle='rgba(255,255,255,.1)';ctx.beginPath();ctx.ellipse(cx-r*.3,cy-r*.45,r*.35,r*.18,-.5,0,TAU);ctx.fill();ctx.restore();ctx.lineWidth=4;ctx.strokeStyle='#2a1c14';ctx.beginPath();ctx.arc(cx,cy,r,0,TAU);ctx.stroke();ctx.lineWidth=1.5;ctx.strokeStyle='#8a6a40';ctx.beginPath();ctx.arc(cx,cy,r+3,0,TAU);ctx.stroke();text(label,cx,cy+6,19,'#f3e6cc','center')}
function weaponIcon(type,tier,cx,cy,s){const c=TIER_C[tier];ctx.lineCap='round';ctx.lineWidth=3;ctx.strokeStyle=c;ctx.fillStyle=c;ctx.beginPath();
 if(type==='sword'){ctx.moveTo(cx-s*.35,cy+s*.35);ctx.lineTo(cx+s*.35,cy-s*.35);ctx.stroke();ctx.strokeStyle='#8a6a40';ctx.beginPath();ctx.moveTo(cx-s*.32,cy+s*.08);ctx.lineTo(cx-s*.08,cy+s*.32);ctx.stroke()}
 else if(type==='mace'){ctx.strokeStyle='#8a6a40';ctx.moveTo(cx-s*.35,cy+s*.35);ctx.lineTo(cx+s*.1,cy-s*.1);ctx.stroke();ctx.beginPath();ctx.arc(cx+s*.18,cy-s*.18,s*.17,0,TAU);ctx.fill()}
 else if(type==='bow'){ctx.strokeStyle='#8a6a40';ctx.arc(cx-s*.1,cy,s*.38,-1.2,1.2);ctx.stroke();ctx.strokeStyle=c;ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(cx-s*.1+Math.cos(-1.2)*s*.38,cy+Math.sin(-1.2)*s*.38);ctx.lineTo(cx-s*.1+Math.cos(1.2)*s*.38,cy+Math.sin(1.2)*s*.38);ctx.stroke()}
 else{ctx.strokeStyle='#8a6a40';ctx.moveTo(cx-s*.32,cy+s*.38);ctx.lineTo(cx+s*.2,cy-s*.22);ctx.stroke();ctx.beginPath();ctx.arc(cx+s*.25,cy-s*.27,s*.12,0,TAU);ctx.fill()}}
function fmtT(s){s=Math.max(0,Math.floor(s));return`${Math.floor(s/3600)}:${String(Math.floor(s/60)%60).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`}
// While you're dead: the HUD goes and the dark closes in on your ashes until the respawn screen.
function deathVignette(P){const [px,py]=project(P.x,P.y),since=clamp(1-(G.deathT||0)/Math.max(.1,G.deathMax||ASH.focus),0,1),k=G.deathT>0?since:1,r0=Math.max(W,H)*(.55-.4*k);
 const g=ctx.createRadialGradient(px,py-20,Math.max(30,r0*.25),px,py-20,Math.max(80,r0));g.addColorStop(0,'rgba(0,0,0,0)');g.addColorStop(1,`rgba(0,0,0,${.55+.35*k})`);ctx.fillStyle=g;ctx.fillRect(0,0,W,H)}
function drawHUD(P){if(P.dead){deathVignette(P);return}const pad=16,r=clamp(Math.min(W,H)*.075,40,60),z=zoneOf(P),safe=z===0;
 // where a mouse move is heading
 if(G.moveTo&&!P.dead){const [mx,my]=project(G.moveTo.x,G.moveTo.y),t=performance.now()/1000;ctx.strokeStyle=G.moveTo.held?'rgba(232,137,42,.55)':'rgba(232,137,42,.85)';ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(mx,my,9+Math.sin(t*8)*1.5,4.5+Math.sin(t*8)*.75,0,0,TAU);ctx.stroke()}
 // controller aim reticle (the mouse pointer does this job otherwise)
 if(G.reticle&&!P.dead){const R=G.reticle,d=R.t?0:Math.min(WP[P.weapon.type].range,170),[sx,sy]=R.t?project(R.t.x,R.t.y):project(P.x+Math.cos(R.a)*d,P.y+Math.sin(R.a)*d),c=R.t?'#ffb347':'rgba(232,220,196,.75)',rr=R.t?11:7;
  ctx.strokeStyle=c;ctx.lineWidth=2;ctx.beginPath();ctx.arc(sx,sy-(R.t?10:0),rr,0,TAU);ctx.stroke();for(let i=0;i<4;i++){const q=i*Math.PI/2+Math.PI/4;ctx.beginPath();ctx.moveTo(sx+Math.cos(q)*(rr+2),sy-(R.t?10:0)+Math.sin(q)*(rr+2));ctx.lineTo(sx+Math.cos(q)*(rr+6),sy-(R.t?10:0)+Math.sin(q)*(rr+6));ctx.stroke()}}
 // top left
 text(`${ZL[z]} ring`,pad,pad+30,34,safe?'#b6e3a0':'#ff8a7a','left','P');text(ZNAME[z],pad,pad+52,20,'#d8cfb6');
 text(`(${Math.round(P.x/10)}, ${Math.round(P.y/10)}) · ${safe?'Safe zone':'PvP zone'} · skill cap ${ZL[z]}`,pad,pad+72,18,safe?'#8fbf80':'#e07a6a');
 let by=pad+96;const b=P.buffs,buffs=[];if(b.might)buffs.push(`Might x${b.might}`);if(b.haste)buffs.push(`Frenzy x${b.haste}`);if(b.fleet)buffs.push(`Grave Runner x${b.fleet}`);if(b.regenT>0)buffs.push(`Troll Blood ${Math.ceil(b.regenT)}s`);if(b.manaT>0)buffs.push(`Moonwell ${Math.ceil(b.manaT)}s`);if(P.blades>0)buffs.push(`Blades ${Math.ceil(P.blades)}s`);for(const s of buffs){text(s,pad,by,18,'#ffd36b');by+=20}
 // top right
 text(`World wipes in ${fmtT(G.wipeAt-G.t)}`,W-pad,pad+22,22,'#ffb070','right');text(`Score ${fmtN(P.score)}`,W-pad,pad+47,26,'#ffd36b','right');text(`Kills ${P.kills} · PK ${P.pk} · Deaths ${P.deaths}`,W-pad,pad+68,19,'#d8cfb6','right');
 const bw=150;ctx.fillStyle='#1d1214';ctx.fillRect(W-pad-bw,pad+77,bw,8);ctx.fillStyle='#e8892a';ctx.fillRect(W-pad-bw,pad+77,bw*P.killProg/P.killsTo,8);text(`Boon ${P.killProg}/${P.killsTo}`,W-pad-bw-8,pad+86,18,'#c9a070','right');
 text(`${IN.label('map',IN.device,true)} map · ${IN.label('sheet',IN.device,true)} character · ${IN.label('board',IN.device,true)} board · ${IN.device==='pad'?IN.padButtonName(9):'Esc'} menu`,W-pad,pad+108,16,'#7a6e60','right');
 // announcements
 let ay=pad+24;for(const a of G.ann){const age=G.t-a.t;if(age>7)continue;ctx.globalAlpha=age>5.5?1-(age-5.5)/1.5:1;text(a.s,W/2,ay,22,a.c,'center');ay+=24}ctx.globalAlpha=1;
 let boss=null,bd=700;for(const m of G.mobs)if(m.boss){const d=hyp(m.x-P.x,m.y-P.y);if(d<bd){bd=d;boss=m}}
 if(boss){const w=Math.min(420,W*.5);text(boss.name,W/2,ay+18,24,'#ffb052','center','P');ctx.fillStyle='#120a0a';ctx.fillRect(W/2-w/2,ay+26,w,10);ctx.fillStyle='#b01020';ctx.fillRect(W/2-w/2,ay+26,w*boss.hp/boss.maxHp,10);if(boss.armorMax){ctx.fillStyle='#a8b0b8';ctx.fillRect(W/2-w/2,ay+38,w*boss.armor/boss.armorMax,3)}ctx.strokeStyle='#5a2a2e';ctx.strokeRect(W/2-w/2,ay+26,w,10)}
 if(G.banner){const al=Math.min(1,G.banner.t);ctx.globalAlpha=al;text(G.banner.s,W/2,H*.36,clamp(W*.07,40,84),'#e0313f','center','P');text('New doorways. New monsters. Your skills remain.',W/2,H*.36+34,22,'#d8cfb6','center');ctx.globalAlpha=1}
 // orbs
 const hx=pad+r+4,hy=H-pad-r-4;orb(hx,hy,r,P.hp/P.maxHp,'#ff3a44','#6a0610',`${Math.ceil(P.hp)}`);orb(W-pad-r-4,hy,r,P.mana/P.maxMana,'#4a8aff','#0a1a5a',`${Math.ceil(P.mana)}`);
 const sx=hx+r+12;ctx.fillStyle='#120c08';ctx.fillRect(sx,hy-r,9,2*r);const sf=P.stam/P.maxStam;ctx.fillStyle=sf<.2?'#a06a20':'#e8c040';ctx.fillRect(sx,hy+r-2*r*sf,9,2*r*sf);ctx.strokeStyle='#5a4a30';ctx.strokeRect(sx,hy-r,9,2*r);
 for(let i=0;i<P.armorMax;i++){ctx.fillStyle=i<P.armor?'#c8d0d8':'#2a2a30';ctx.fillRect(pad+4+i*11,hy-r-16,8,8)}if(P.armorMax)text('armor',pad+4+P.armorMax*11+4,hy-r-8,16,'#9aa2aa');
 // log
 let ly=hy-r-28;const lw=Math.min(560,W*.48);for(let i=G.log.length-1,c=0;i>=0&&ly>H*.45&&c<8;i--,c++){const L=G.log[i],age=G.t-L.t;if(age>14)break;ctx.globalAlpha=age>11?1-(age-11)/3:1;ctx.font="17px 'VT323',monospace";let s=L.s;while(ctx.measureText(s).width>lw&&s.length>10)s=s.slice(0,-2);text(s===L.s?s:s+'…',pad,ly,17,L.c);ly-=19}ctx.globalAlpha=1;
 // slots
 const S=clamp(W*.045,44,56),gap=8,n=5,tw=n*S+(n-1)*gap,x0=W/2-tw/2,y0=H-pad-S,w=P.weapon,Wd=WP[w.type];
 const KL=a=>IN.label(a,IN.device,true);const slots=[{k:KL('attack'),draw:(cx,cy)=>weaponIcon(w.type,w.tier,cx,cy,S*.8),cd:P.cd/Wd.cd},{k:KL('special'),lab:Wd.sp,draw:(cx,cy)=>{weaponIcon(w.type,w.tier,cx,cy,S*.55);ctx.strokeStyle=TIER_C[w.tier];ctx.lineWidth=2;ctx.beginPath();ctx.arc(cx,cy,S*.36,0,TAU);ctx.stroke()},cd:P.spCd/Math.max(3,7-w.tier),cdt:P.spCd},{k:KL('ability'),lab:P.rAb?RAB[P.rAb.id].name:'',draw:(cx,cy)=>{if(P.rAb){ctx.fillStyle=RAB[P.rAb.id].c;ctx.beginPath();ctx.moveTo(cx,cy-S*.3);ctx.lineTo(cx+S*.26,cy);ctx.lineTo(cx,cy+S*.3);ctx.lineTo(cx-S*.26,cy);ctx.fill();text(String(P.rAb.n),cx+S*.42,cy+S*.42,17,'#fff','right')}else text('empty',cx,cy+5,15,'#5a4e44','center')},cd:P.rAb?P.rCd/2.5:0},{k:KL('potH'),draw:(cx,cy)=>{potIcon(cx,cy,S,'#e0313f');text(String(P.potH),cx+S*.42,cy+S*.42,18,'#fff','right')}},{k:KL('potM'),draw:(cx,cy)=>{potIcon(cx,cy,S,'#3f7dff');text(String(P.potM),cx+S*.42,cy+S*.42,18,'#fff','right')}}];
 slots.forEach((s,i)=>{const x=x0+i*(S+gap),cx=x+S/2,cy=y0+S/2;ctx.fillStyle='rgba(14,9,10,.9)';ctx.fillRect(x,y0,S,S);ctx.strokeStyle='#5a3a2a';ctx.lineWidth=2;ctx.strokeRect(x,y0,S,S);s.draw(cx,cy);if(s.cd>0){ctx.fillStyle='rgba(0,0,0,.65)';ctx.beginPath();ctx.moveTo(cx,cy);ctx.arc(cx,cy,S*.7,-Math.PI/2,-Math.PI/2+TAU*clamp(s.cd,0,1));ctx.closePath();ctx.save();ctx.beginPath();ctx.rect(x,y0,S,S);ctx.clip();ctx.fillStyle='rgba(0,0,0,.65)';ctx.beginPath();ctx.moveTo(cx,cy);ctx.arc(cx,cy,S*.75,-Math.PI/2,-Math.PI/2+TAU*clamp(s.cd,0,1));ctx.closePath();ctx.fill();ctx.restore();if(s.cdt>0)text(s.cdt.toFixed(1),cx,cy+6,20,'#fff','center')}text(s.k,x+4,y0+15,16,'#ffd9a8')});
 text(`${wname(w)} · ${TIER_N[w.tier]} · ${SKN[Wd.skill]} ${P.skills[Wd.skill].toFixed(1)} · hit ${Math.round(hitChance(P,w)*100)}%`,W/2,y0-10,19,gearColor(w),'center');
 if(G.helpT>0){ctx.globalAlpha=Math.min(1,G.helpT/3);text(IN.device==='pad'?`Left stick move · right stick aim · ${KL('attack')} attack · ${KL('block')} block · ${KL('special')} special · ${KL('jump')} jump · ${KL('slide')} slide · ${KL('pickup')} pick up`:`${(settings.moveMode==='mouse'?`${IN.label('move','kb')} move`:`${['up','left','down','right'].map(a=>IN.label(a,'kb')).join('')} move`)} · ${KL('attack')} attack · ${KL('block')} block · ${KL('special')} special · ${KL('jump')} jump · ${KL('slide')} slide · ${KL('pickup')} pick up`,W/2,y0-34,19,'#c9b8a0','center');ctx.globalAlpha=1}}
function potIcon(cx,cy,S,c){ctx.fillStyle='#bbb';ctx.fillRect(cx-S*.06,cy-S*.32,S*.12,S*.14);ctx.fillStyle=c;ctx.beginPath();ctx.arc(cx,cy+S*.04,S*.22,0,TAU);ctx.fill();ctx.fillStyle='rgba(255,255,255,.35)';ctx.beginPath();ctx.arc(cx-S*.07,cy-S*.03,S*.06,0,TAU);ctx.fill()}
function drawMap(){const P=G.player,s=Math.min(W,H)*.42/RAD[6],cx=W/2,cy=H/2;ctx.fillStyle='rgba(4,2,5,.88)';ctx.fillRect(0,0,W,H);
 for(let i=5;i>=0;i--){ctx.fillStyle=ZFLOOR[i][3];ctx.beginPath();ctx.arc(cx,cy,RAD[i+1]*s,0,TAU);ctx.fill()}
 for(let i=1;i<=6;i++){ctx.strokeStyle=ZWALL[i][1];ctx.lineWidth=3;ctx.beginPath();ctx.arc(cx,cy,RAD[i]*s,0,TAU);ctx.stroke();if(i<6)for(const [j,d] of G.doors[i].entries())if(G.seen[i][j]){ctx.strokeStyle=ZFLOOR[i][3];ctx.lineWidth=6;ctx.beginPath();ctx.arc(cx,cy,RAD[i]*s,d.a-DOORW/RAD[i],d.a+DOORW/RAD[i]);ctx.stroke();ctx.fillStyle='#ff9a3a';ctx.beginPath();ctx.arc(cx+Math.cos(d.a)*RAD[i]*s,cy+Math.sin(d.a)*RAD[i]*s,5,0,TAU);ctx.fill()}}
 for(let i=0;i<6;i++){const rr=i?(RAD[i]+RAD[i+1])/2*s:0;text(String(ZL[i]),cx,cy-rr+7,22,'#e8dcc4','center')}
 const px=cx+P.x*s,py=cy+P.y*s;ctx.fillStyle='#ffd9a8';ctx.beginPath();ctx.moveTo(px+Math.cos(P.aim)*10,py+Math.sin(P.aim)*10);ctx.lineTo(px+Math.cos(P.aim+2.5)*7,py+Math.sin(P.aim+2.5)*7);ctx.lineTo(px+Math.cos(P.aim-2.5)*7,py+Math.sin(P.aim-2.5)*7);ctx.fill();
 text('Map · orange marks are doorways you have found · M to close',cx,Math.max(30,cy-RAD[6]*s-14),20,'#c9b8a0','center')}
// title backdrop: the ring map from the sketch, glowing
const embers=[...Array(60)].map(()=>({x:Math.random(),y:Math.random(),s:rnd(.5,2),v:rnd(.02,.07)}));
const tDoors=[1,2,3,4,5].map(()=>{const a=rnd(TAU);return[a,a+rnd(1.7,TAU-1.7)]});
function renderTitle(t){ctx.setTransform(DPR,0,0,DPR,0,0);ctx.fillStyle='#07050a';ctx.fillRect(0,0,W,H);const s=Math.min(W,H*1.8)/(RAD[6]*2.1)*DPR;
 ctx.setTransform(.7*s,.35*s,-.7*s,.35*s,W/2*DPR,H*.56*DPR);ctx.rotate(t*.02);
 for(let i=5;i>=0;i--){ctx.fillStyle=ZFLOOR[i][3];ctx.globalAlpha=.55;ctx.beginPath();ctx.arc(0,0,RAD[i+1],0,TAU);ctx.fill()}ctx.globalAlpha=1;
 for(let i=1;i<=6;i++){ctx.strokeStyle=i===6?'#3a2a30':'#4a3a30';ctx.lineWidth=28;ctx.beginPath();ctx.arc(0,0,RAD[i],0,TAU);ctx.stroke();if(i<6)for(const a of tDoors[i-1]){ctx.strokeStyle=ZFLOOR[i][3];ctx.lineWidth=40;ctx.beginPath();ctx.arc(0,0,RAD[i],a-DOORW/RAD[i],a+DOORW/RAD[i]);ctx.stroke();ctx.fillStyle=`rgba(255,${130+Math.sin(t*8+a)*30|0},40,.9)`;for(const sg of[-1,1]){const b=a+sg*(DOORW+22)/RAD[i];ctx.beginPath();ctx.arc(Math.cos(b)*RAD[i],Math.sin(b)*RAD[i],22,0,TAU);ctx.fill()}}}
 const g=ctx.createRadialGradient(0,0,0,0,0,RAD[1]*1.2);g.addColorStop(0,'rgba(224,49,63,.35)');g.addColorStop(1,'rgba(224,49,63,0)');ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,RAD[1]*1.2,0,TAU);ctx.fill();
 ctx.setTransform(DPR,0,0,DPR,0,0);for(const e of embers){e.y-=e.v/60;if(e.y<0){e.y=1;e.x=Math.random()}ctx.fillStyle=`rgba(255,${120+e.s*40|0},40,${.4+.4*Math.sin(t*3+e.x*20)})`;ctx.fillRect(e.x*W,e.y*H,e.s*2,e.s*2)}}


/* ---------- client-side feedback ---------- */
function clog(s,c='#d8cfb6'){G.log.push({s,c,t:G.t});if(G.log.length>40)G.log.shift()}
function youify(s){const n=G.player?.name;if(!n)return s;const re=n.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');return s.replace(new RegExp('^'+re+' was\\b'),'You were').replace(new RegExp('^'+re+'(?=\\s)'),'You').replace(new RegExp('(\\s)'+re+'(?=\\s|$)','g'),'$1you')}
function cann(s,c='#ff4d4d'){G.ann.push({s:youify(s),c,t:G.t});if(G.ann.length>4)G.ann.shift();sfx('ann')}
function floatText(e,s,c,size=18){G.texts.push({x:e.x,y:e.y,z:44*(e.scale||1),s,c,life:1.1,size})}
const nearP=(x,y)=>{const P=G.player;return P&&hyp(x-P.x,y-P.y)<900};
function applyMe(t,v){if(t==='hurt'){G.hitstop=Math.max(G.hitstop,.045);G.shake=Math.max(G.shake,6);G.hurtT=.35;sfx('hurt')}else if(t==='hitstop')G.hitstop=Math.max(G.hitstop,v);else if(t==='shake')G.shake=Math.max(G.shake,v);else if(t==='level')sfx('level');else if(t==='teleport')G.forceSnap=true}
function spark(x,y,c){for(let i=0;i<5;i++)G.parts.push({x,y,z:18,vx:rnd(-90,90),vy:rnd(-90,90),vz:rnd(60,160),c,s:1.5,spark:1})}
// Characters crumble to ash where they fall (see drawAsh); monsters leave a body.
function onDeath(e){const h=e.kind==='h';G.corpses.push({x:e.x,y:e.y,spr:e.spr||'hum',pal:e.pal,scale:e.scale||1,flip:h?aimScreen(e.aim||0)[0]<0:Math.random()<.5,t:G.t,keys:h?humanKeys(e):[e.type],ash:h,al:h?armorLook(e):null,seed:(e.id||0)*7919+Math.floor(G.t*1000)});if(G.corpses.length>70)G.corpses.shift();goreDeath(e);if(h){sfx('die');sfx('ash')}}
// How long the camera stays on your death before the respawn screen: the art's `death` tag plus a beat, or the built-in crumble.
function deathFocus(P){const A=firstArt(humanKeys(P));return A&&A.tags.death?clamp(tagSeconds(A,'death')+.6,1.5,3):ASH.focus}
function onWiped(){G.banner={t:6,s:'The world has wiped'};G.corpses=[];G.decals=[];resetSeen();$('#dead').hidden=true;G.deathT=0;sfx('boom');if(MODE==='solo'){saveProf();saveHOF()}}
const pvpOK=(a,b)=>a!==b&&!a.dead&&!b.dead&&zoneOf(a)>0&&zoneOf(b)>0;
function nearestItem(h){let b=null,bd=54;for(const it of G.items){const d=hyp(it.x-h.x,it.y-h.y);if(d<bd){bd=d;b=it}}return b}
function newView(){return{t:0,wipeAt:7200,doors:[null],geo:{doors:[null],grid:null},mobs:[],humans:[],proj:[],items:[],parts:[],decals:[],corpses:[],texts:[],log:[],ann:[],fx:[],splats:[],fount:[],lights:[],labels:[],shake:0,sx:0,sy:0,cx:0,cy:0,banner:null,hurtT:0,hitstop:0,hbT:0,showMap:false,helpT:30,deathT:0,seen:[],paused:false,player:null,boardT:0,sheetT:0}}
function resetSeen(){G.seen=[null,[0,0],[0,0],[0,0],[0,0],[0,0]]}

/* ---------- profiles & all-time board (solo) ---------- */
// The leaderboard for Solo: the top 10 scores on this device, kept between wipes.
const HOF=hofClean(store.get('db.hof',[]));
const saveHOF=()=>store.set('db.hof',HOF);
const fmtN=n=>Math.round(n||0).toLocaleString('en-US');
// Saved without magic gear bonuses (in Solo the player's skills object is the profile's, bonuses included).
function saveProf(){if(!prof||prof.guest)return;const all=store.get('db.profiles',{}),P=MODE==='solo'&&sim&&G?.player;all[prof.name]=P&&P.gearBon?{...prof,...sim.baseOf(P)}:prof;store.set('db.profiles',all)}
function stripGear(){if(MODE==='solo'&&sim&&G?.player&&prof){const b=sim.baseOf(G.player);Object.assign(prof.skills,b.skills);Object.assign(prof.stats,b.stats)}}

/* ---------- input ---------- */
const IN=createInput({load:()=>store.get('db.binds',null),save:v=>store.set('db.binds',v),hooks:{
 onKeyDown,onPress:press,onStart:padStart,onBack:padBack,onTextField:openOsk,onDevice,onPadChange:()=>{if(!$('#controls').hidden)renderControls()},
 navRoot:()=>{for(const id of['#osk','#controls','#hofScr','#menu','#pick','#dead','#build','#title'])if(!$(id).hidden)return $(id);return null},
 playing:()=>state==='play'&&!!G&&!uiBlocking(),canvasTarget:t=>t===cv,moveMode:()=>settings.moveMode}});
const uiBlocking=()=>!$('#menu').hidden||!$('#pick').hidden||!$('#dead').hidden||!$('#controls').hidden;
function moveDir(){const R=IN.held,L=IN.stickL();
 if(L){G.moveTo=null;return screenToWorldDir(L.x,L.y)}
 if(settings.moveMode==='mouse')return mouseMove();
 const dx=(R('right')?1:0)-(R('left')?1:0),dy=(R('down')?1:0)-(R('up')?1:0);return dx||dy?screenToWorldDir(dx,dy):null}
// Moving with the mouse: hold the move button (right-click) to walk toward the pointer. A quick click
// walks to that spot and stops there, or when something blocks the way.
function mouseMove(){const P=G.player,now=performance.now();
 if(P.dead||uiBlocking()){G.moveTo=null;return null}
 if(IN.held('move')){const [x,y]=unproject(IN.mouse.x,IN.mouse.y);if(!G.moveTo)G.moveCheck={x:P.x,y:P.y,t:now};G.moveTo={x,y,held:true}}
 else if(G.moveTo)G.moveTo.held=false;
 const m=G.moveTo;if(!m)return null;
 const dx=m.x-P.x,dy=m.y-P.y,d=hyp(dx,dy);
 if(d<(m.held?6:10)){if(!m.held)G.moveTo=null;return null}
 if(now-G.moveCheck.t>400){if(!m.held&&hyp(P.x-G.moveCheck.x,P.y-G.moveCheck.y)<6){G.moveTo=null;return null}G.moveCheck={x:P.x,y:P.y,t:now}}
 return [dx/d,dy/d]}
// Twin-stick aim with a light pull toward the nearest enemy in the stick's direction.
function padAim(P,mv){const Wd=WP[P.weapon.type],R=IN.stickR();let base;
 if(R){const [wx,wy]=screenToWorldDir(R.x,R.y);base=G.padA=Math.atan2(wy,wx)}
 else if(settings.stickAim==='move'&&mv)base=G.padA=Math.atan2(mv[1],mv[0]);
 else base=G.padA??P.aim??0;
 let lock=null;
 if(settings.aimAssist){const reach=Wd.melee?Wd.range+70:Math.min(Wd.range,sightLen(P)+60),pvp=zoneOf(P)>0;let best=Infinity;
  const consider=t=>{if(t===P||t.dead||t.hp<=0)return;const dx=t.x-P.x,dy=t.y-P.y,d=hyp(dx,dy);if(d>reach||d<1)return;const df=angDiff(Math.atan2(dy,dx),base);if(Math.abs(df)>.26)return;const sc=Math.abs(df)+d/reach*.12;if(sc<best){best=sc;lock={t,df}}};
  for(const m of G.mobs)consider(m);if(pvp)for(const h of G.humans)if(zoneOf(h)>0)consider(h)}
 const a=lock?base+(Math.abs(lock.df)<.12?lock.df:lock.df*.6):base;
 G.reticle={a,t:lock?.t||null};
 return lock?{a,tx:lock.t.x,ty:lock.t.y}:{a,tx:P.x+Math.cos(a)*300,ty:P.y+Math.sin(a)*300}}
function readInput(){const P=G.player,mv=moveDir();let a,tx,ty;
 if(IN.aimSrc==='pad')({a,tx,ty}=padAim(P,mv));else{[tx,ty]=unproject(IN.mouse.x,IN.mouse.y);a=Math.atan2(ty-P.y,tx-P.x);G.reticle=null}
 if(uiBlocking())return{mx:0,my:0,sp:0,at:0,bl:0,a,tx,ty};
 const [mx,my]=mv||[0,0];return{mx,my,sp:IN.held('sprint')?1:0,at:IN.held('attack')?1:0,bl:IN.held('block')?1:0,a,tx,ty}}
function doAct(a,v){const P=G.player;if(MODE==='solo'){sim.act(P,a,v);return}
 net.room.send('act',{a,v});if(P.dead)return;
 if(a==='jump'&&startJump(P))sfx('bow');else if(a==='slide'&&startSlide(P,net.inp))sfx('swing')}

/* ---------- gore ---------- */
function gore(e,amount,dirA){const lv=settings.gore;if(!lv)return;const ultra=lv===2,col=ultra&&e.blood!=='#4dff9e'?'#9a0b14':(e.blood||'#8a0a10'),n=Math.round(amount*(ultra?7:1));
 for(let i=0;i<n;i++){const a=dirA==null?rnd(TAU):dirA+rnd(-.9,.9),sp=rnd(40,ultra?440:220);G.parts.push({x:e.x,y:e.y,z:rnd(14,32),vx:Math.cos(a)*sp,vy:Math.sin(a)*sp,vz:rnd(80,ultra?540:260),c:col,s:rnd(1.5,ultra?4.5:3)})}
 const cap=ultra?3500:700;if(G.parts.length>cap)G.parts.splice(0,G.parts.length-cap)}
function goreDeath(e){const lv=settings.gore;
 // characters burn to ash: a scorch mark and a little blood, no pool or gibs, so the ash pile reads
 if(e.kind==='h'){G.decals.push({x:e.x,y:e.y+2,r:rnd(18,24),c:'#120a08',a:.75});if(lv)gore(e,lv===2?18:6);return}
 if(!lv)return;const ultra=lv===2,col=ultra&&e.blood!=='#4dff9e'?'#9a0b14':(e.blood||'#8a0a10');gore(e,ultra?45:14);
 G.decals.push({x:e.x,y:e.y,r:ultra?rnd(40,75):rnd(24,36)*(e.scale||1),c:col,a:.8});
 if(ultra){const gibC=['#a3323a','#e6d6c0','#5a0a10','#c45a5a',PAL[e.pal]?PAL[e.pal].b:'#777'];for(let i=0;i<16;i++){const a=rnd(TAU),sp=rnd(120,420);G.parts.push({x:e.x,y:e.y,z:30,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp,vz:rnd(250,620),c:pick(gibC),s:rnd(4,8),gib:1,b:0})}
  G.fount.push({x:e.x,y:e.y,t:.9,c:col});const P=G.player;if(hyp(e.x-P.x,e.y-P.y)<280)for(let i=0;i<ri(3,6);i++)G.splats.push({x:rnd(W),y:rnd(H*.7),r:rnd(18,60),life:3,max:3,d:[...Array(4)].map(()=>[rnd(-1,1),rnd(.4,1.6)])});
  if(Math.random()<.4)floatText(e,pick(['GIBBED!','SPLAT!','OBLITERATED!','RED MIST!','MESSY!','SPLATTERED!']),'#ff2a3a',26);G.shake=Math.max(G.shake,5);sfx('splat')}
 const dc=ultra?2200:450;if(G.decals.length>dc)G.decals.splice(0,G.decals.length-dc)}
function partTick(dt){const keep=[];for(const p of G.parts){p.vz-=900*dt;p.z+=p.vz*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;if(p.z<=0){if(p.gib&&p.b<1){p.b++;p.vz*=-.35;p.vx*=.5;p.vy*=.5;p.z=0;keep.push(p);continue}if(!p.spark){G.decals.push({x:p.x,y:p.y,r:p.s*(p.gib?1.4:settings.gore===2?2.4:1.6),c:p.c,a:.75})}}else keep.push(p)}G.parts=keep;
 for(const f of G.fount){f.t-=dt;for(let i=0;i<6;i++)G.parts.push({x:f.x,y:f.y,z:20,vx:rnd(-60,60),vy:rnd(-60,60),vz:rnd(300,600),c:f.c,s:rnd(2,4)})}G.fount=G.fount.filter(f=>f.t>0);
 const dc=settings.gore===2?2200:450;if(G.decals.length>dc)G.decals.splice(0,G.decals.length-dc)}

/* ---------- per-frame visuals (both modes) ---------- */
function clientTick(dt){const P=G.player;
 partTick(dt);
 for(const f of G.fx)f.t-=dt;G.fx=G.fx.filter(f=>f.t>0);
 for(const t of G.texts){t.life-=dt;t.z+=40*dt}G.texts=G.texts.filter(t=>t.life>0);
 for(const s of G.splats)s.life-=dt;G.splats=G.splats.filter(s=>s.life>0);
 for(const m of G.mobs){m.flash=(m.flash||0)-dt;if(MODE==='online')m.walk=(m.walk||0)+dt;if(settings.gore&&m.hp<m.maxHp*.55&&Math.random()<dt*4)G.decals.push({x:m.x+rnd(-6,6),y:m.y+rnd(-6,6),r:rnd(1.5,3.2),c:settings.gore===2&&m.blood!=='#4dff9e'?'#9a0b14':m.blood,a:.8})}
 for(const h of G.humans){h.flash=(h.flash||0)-dt;if(MODE==='online'){if(h.moving)h.walk=(h.walk||0)+dt;if(h.blades>0)h.bladeA=(h.bladeA||0)+dt*6}}
 const k=Math.min(1,dt*10);G.cx+=(P.x-G.cx)*k;G.cy+=(P.y-G.cy)*k;
 G.shake=Math.max(0,G.shake-dt*30);const sh=settings.shake?G.shake:0;G.sx=rnd(-sh,sh);G.sy=rnd(-sh,sh);
 G.hurtT-=dt;G.helpT-=dt;
 if(!P.dead&&P.hp<P.maxHp*.35){G.hbT-=dt;if(G.hbT<=0){G.hbT=.8;sfx('beat')}if(settings.gore&&Math.random()<dt*3)G.decals.push({x:P.x+rnd(-5,5),y:P.y+rnd(-5,5),r:rnd(1.5,3),c:'#8a0a10',a:.8})}
 {const zr=zoneOf(P);if(settings.gore&&zr>=3&&Math.random()<dt*(zr-2)*4)G.parts.push({x:P.x+rnd(-320,320),y:P.y+rnd(-320,320),z:140,vx:0,vy:0,vz:-60,c:zr>=5?'#7a0610':'#5a0a10',s:rnd(1.5,3)})}
 if(G.banner){G.banner.t-=dt;if(G.banner.t<=0)G.banner=null}
 for(let i=1;i<=5;i++)(G.doors[i]||[]).forEach((d,j)=>{if(!G.seen[i][j]&&hyp(Math.cos(d.a)*RAD[i]-P.x,Math.sin(d.a)*RAD[i]-P.y)<480){G.seen[i][j]=1;clog(`You found a doorway between the ${ZL[i-1]} and ${ZL[i]} rings.`,'#ffb070')}});
 if(G.deathT>0){G.deathT-=dt;if(G.deathT<=0)openDead()}
 G.sheetT-=dt;if(G.sheetT<=0){G.sheetT=.5;if(!$('#sheet').hidden)renderSheet()}
 G.boardT-=dt;if(G.boardT<=0){G.boardT=2;if(!$('#board').hidden){if(MODE==='online')net.room.send('board');else renderBoard()}}}

/* ---------- solo ---------- */
function startSolo(){MODE='solo';G=newView();resetSeen();
 sim=createSim({
  log:(h,s,c)=>{if(h===G.player||(h.isPlayer&&!G.player))clog(s,c)},ann:(s,c)=>cann(s,c),text:(x,y,z,s,c,size)=>G.texts.push({x,y,z,s,c,life:1.1,size}),
  hit:(e,amt,dir)=>{e.flash=.12;gore(e,amt,dir)},death:e=>onDeath(e),fx:f=>G.fx.push(f),sfx:(n,x,y)=>{if(nearP(x,y))sfx(n)},
  me:(h,t,v)=>{if(h===G.player)applyMe(t,v)},pick:(h,ids)=>{if(h===G.player)openPick(ids)},
  died:(h,k)=>{if(h===G.player){G.deathT=G.deathMax=deathFocus(h);G.killer=k;prof.deaths=(prof.deaths||0)+1;saveProf()}},
  spark,wiped:onWiped,score:h=>{const r=hofRecord(HOF,h,sim.W.wipeId);if(r)saveHOF();return r},diff:()=>settings.diff,fast:()=>settings.fast,
 },{bots:6,reserve:prof.name});
 const P=sim.addPlayer({name:prof.name,cls:prof.cls,skills:prof.skills,stats:prof.stats,wep:prof.wep});
 G.player=P;syncSolo();G.cx=P.x;G.cy=P.y;state='play';hideAll();audioInit()}
function syncSolo(){const W=sim.W;G.t=W.t;G.wipeAt=W.wipeAt;G.geo=W.geo;G.doors=W.doors;G.mobs=W.mobs;G.humans=W.humans;G.proj=W.proj;G.items=W.items}

/* ---------- online ---------- */
async function startOnline(){
 const btns=[...document.querySelectorAll('#title button,#build button')];btns.forEach(b=>b.disabled=true);showNetErr('Connecting to the crypt…',true);
 let room;
 try{const client=new Client(SERVER_URL);room=await client.joinOrCreate('ashring',{name:prof.name,guest:!!prof.guest,cls:prof.cls,skills:prof.skills,stats:prof.stats,wep:prof.wep})}
 catch(e){btns.forEach(b=>b.disabled=false);showNetErr(`Could not reach the game server (${SERVER_URL}). Try Solo, or check the server is running.`);console.error(e);return}
 btns.forEach(b=>b.disabled=false);showNetErr('');
 MODE='online';G=newView();resetSeen();net={room,ents:new Map(),inp:{mx:0,my:0,sp:0,at:0,a:0,tx:0,ty:0},sendT:0,lastSent:''};
 room.onMessage('world',onWorld);room.onMessage('snap',onSnap);room.onMessage('board',m=>{G.boardData=m;if(!$('#board').hidden)renderBoard()});
 room.onLeave(()=>{if(MODE==='online'&&state==='play'){state='title';G=null;net=null;hideAll();showTitle();showNetErr('Disconnected from the game server.')}})}
function showNetErr(s,dim){const el=$('#netErr');el.textContent=s;el.hidden=!s;el.classList.toggle('red',!dim);el.classList.toggle('dim',!!dim);if(s&&!$('#build').hidden){$('#build').hidden=true;$('#title').hidden=false}}
function onWorld(m){G.myId=m.id;G.geo=buildGeo(m.seed);G.doors=G.geo.doors;G.t=m.t;G.wipeAt=m.wipeAt;if(m.wiped&&G.player){onWiped();G.forceSnap=true}}
function findEnt(id){return net.ents.get('m'+id)||net.ents.get('h'+id)}
function onSnap(s){if(!G||G.myId==null)return;const first=!G.player,seen=new Set();G.t=s.t;
 const hs=[];
 for(const a of s.h){const [id,x,y,aim,z,sl,mov,dead,hpf,swing,wt,wtier,bl,name,pal,cls,isP,blk,wr,wfx,ar,stb]=a,key='h'+id;seen.add(key);let h=net.ents.get(key);
  if(!h){h={id,kind:'h',spr:'hum',scale:1,rad:14,x,y,tx:x,ty:y,pr:hyp(x,y),walk:0,flash:0,bladeA:0,z:0,vz:0,slideT:0,weapon:{type:wt,tier:wtier,lvl:0},skills:{sight:0},stats:{speed:0},buffs:{}};net.ents.set(key,h)}
  h.name=name;h.pal=pal;h.cls=cls;h.isPlayer=!!isP;h.swing=swing;h.blades=bl;h.arLvl=ar||0;h.stBits=stb||0;
  if(id===G.myId){const wasDead=h.dead;h.dead=!!dead;const ex=x-h.x,ey=y-h.y,err=hyp(ex,ey);
   if(first||G.forceSnap||err>140||h.dead||(wasDead&&!h.dead)){h.x=x;h.y=y;h.pr=hyp(x,y);G.forceSnap=false}
   else if(!h.moving&&!(h.slideT>0)){h.x+=ex*.3;h.y+=ey*.3}else if(err>48){h.x+=ex*.15;h.y+=ey*.15}}
  else{h.dead=!!dead;h.tx=x;h.ty=y;h.aim=aim;h.z=z;h.moving=!!mov;h.hp=hpf;h.maxHp=1;h.weapon.type=wt;h.weapon.tier=wtier;h.weapon.mg=wr?{r:wr,fx:wfx||undefined}:null;h.blocking=!!blk;h.slideT=sl!==null?1:0;if(sl!==null){h.slideX=Math.cos(sl);h.slideY=Math.sin(sl)}}
  hs.push(h)}
 const P=net.ents.get('h'+G.myId);
 if(P){const y=s.you;Object.assign(P,{hp:y.hp,maxHp:y.maxHp,mana:y.mana,maxMana:y.maxMana,stam:y.stam,maxStam:y.maxStam,armor:y.armor,armorMax:y.armorMax,potH:y.potH,potM:y.potM,weapon:y.w,cd:y.cd,spCd:y.spCd,rCd:y.rCd,rAb:y.rAb,buffs:y.buffs,blades:y.blades,score:y.score||0,kills:y.kills,pk:y.pk,deaths:y.deaths,killProg:y.kp,killsTo:y.kt,skills:y.sk,stats:y.st,gear:y.gear||{},gearBon:y.gb||{sk:{},st:{}},amg:cleanMagic(y.amg),chill:y.chill||0});P.weapon.mg=cleanMagic(P.weapon.mg);
  // the profile keeps skills and stats without gear bonuses
  if(prof&&!prof.guest){const gb=y.gb||{sk:{},st:{}};for(const k in y.sk)prof.skills[k]=Math.round((y.sk[k]-(gb.sk[k]||0))*10)/10;for(const k in y.st)prof.stats[k]=Math.round((y.st[k]-(gb.st[k]||0))*10)/10}
  if(y.boons&&$('#pick').hidden&&!G.pickOpen)openPick(y.boons)}
 const ms=[];
 for(const a of s.m){const [id,type,x,y,hpf,armf,wind,stun,bossName,dx,dy,mov,stb]=a,key='m'+id;seen.add(key);let m=net.ents.get(key);
  if(!m){const T=MT[type],boss=!!bossName;m={id,kind:'m',type,spr:T.spr||'hum',pal:T.pal,scale:(T.scale||1)*(boss?1.55:1),rad:T.rad*(boss?1.35:1),float:T.float,blood:T.blood||'#8a0a10',x,y,tx:x,ty:y,walk:rnd(10),flash:0,armorMax:T.armor?1:0};net.ents.set(key,m)}
  m.tx=x;m.ty=y;m.hp=hpf;m.maxHp=1;m.armor=armf;m.wind=wind;m.stun=stun?1:0;m.boss=!!bossName;m.name=bossName||MT[type].name;m.dx=dx;m.dy=dy;m.moving=!!mov;m.stBits=stb||0;ms.push(m)}
 G.proj=s.p.map(([id,x,y,vx,vy,type,c])=>({id,x,y,vx,vy,type,c}));
 G.items=s.i.map(([id,k,x,y,wt,tier,lvl,v,mg])=>({id,k,x,y,w:wt?{type:wt,tier,lvl,mg:cleanMagic(mg)}:null,v,mg:wt?null:cleanMagic(mg)}));
 for(const e of s.e)handleEvent(e);
 for(const key of net.ents.keys())if(!seen.has(key)&&key!=='h'+G.myId)net.ents.delete(key);
 G.humans=hs;G.mobs=ms;
 if(first&&P){G.player=P;G.cx=P.x;G.cy=P.y;state='play';hideAll();audioInit()}}
function handleEvent(e){switch(e[0]){
 case'log':clog(e[1],e[2]);break;
 case'ann':cann(e[1],e[2]);break;
 case'tx':G.texts.push({x:e[1],y:e[2],z:e[3],s:e[4],c:e[5],life:1.1,size:e[6]});break;
 case'hit':{const ent=findEnt(e[1]);if(ent)ent.flash=.12;gore({x:e[2],y:e[3],blood:ent?.blood},e[4],e[5]??undefined);break}
 case'die':{const ent=findEnt(e[1]);if(ent)onDeath({...ent,x:e[2],y:e[3]});else goreDeath({x:e[2],y:e[3]});break}
 case'fx':G.fx.push(e[1]);break;
 case'sfx':if(nearP(e[2],e[3]))sfx(e[1]);break;
 case'me':applyMe(e[1],e[2]);break;
 case'pick':openPick(e[1]);break;
 case'died':G.deathT=G.deathMax=deathFocus(G.player);G.killer=e[1];break;
 case'spark':spark(e[1],e[2],e[3]);break}}
function netFrame(dt){const P=G.player,inp=readInput();net.inp=inp;
 if(!P.dead){P.aim=inp.a;P.blocking=!!inp.bl&&P.stam>0&&!(P.slideT>0);humanMove(P,inp,dt,G.geo)}
 net.sendT-=dt;const key=[inp.mx.toFixed(2),inp.my.toFixed(2),inp.sp,inp.at,inp.bl,inp.a.toFixed(2)].join();
 if(net.sendT<=0&&(key!==net.lastSent||net.sendT<-.25)){net.sendT=1/30;net.lastSent=key;net.room.send('in',{mx:+inp.mx.toFixed(3),my:+inp.my.toFixed(3),sp:inp.sp,at:inp.at,bl:inp.bl,a:+inp.a.toFixed(3),tx:Math.round(inp.tx),ty:Math.round(inp.ty)})}
 const k=1-Math.exp(-dt*14);
 for(const h of G.humans)if(h!==P){h.x+=(h.tx-h.x)*k;h.y+=(h.ty-h.y)*k}
 for(const m of G.mobs){m.x+=(m.tx-m.x)*k;m.y+=(m.ty-m.y)*k}
 for(const p of G.proj){p.x+=p.vx*dt;p.y+=p.vy*dt}}

/* ---------- main loop ---------- */
let last=performance.now();
function frame(now){const dt=Math.min(.05,(now-last)/1000);last=now;
 try{IN.poll(dt);if(state==='play'&&G&&G.player){
  if(G.hitstop>0)G.hitstop-=dt;
  else if(MODE==='solo'){if(!G.paused){if(!G.player.dead)G.player.input=readInput();sim.update(dt);syncSolo()}}
  else netFrame(dt);
  if(!G.paused)clientTick(dt);
  if(G)padFeel(G.player);
  for(const m of G.mobs)m.face=(M.a*(m.dx||1)+M.c*(m.dy||0))<0?-1:1;
  render()}else renderTitle(now/1000)}
 catch(e){console.error(e);ctx=mctx;RS=DPR}
 requestAnimationFrame(frame)}

/* ---------- boons ---------- */
let pickChoices=[];
function openPick(ids){pickChoices=ids.map(id=>BOON_BY_ID[id]).filter(Boolean);if(!pickChoices.length)return;G.pickOpen=true;
 $('#cards').innerHTML=pickChoices.map((b,i)=>`<button class="card" data-i="${i}"><i>${esc(b.cat)}</i><b>${esc(b.name)}</b><span>${esc(b.d)}</span><kbd>${i+1}</kbd></button>`).join('');$('#pick').hidden=false;if(MODE==='solo')G.paused=true;IN.release();sfx('level')}
function choose(i){if(!pickChoices[i])return;doAct('boon',i);$('#pick').hidden=true;G.pickOpen=false;if(MODE==='solo')G.paused=!$('#menu').hidden}
$('#cards').addEventListener('click',e=>{const c=e.target.closest('.card');if(c)choose(+c.dataset.i)});

/* ---------- side panels ---------- */
function renderSheet(){const P=G.player,z=zoneOf(P),cap=ZL[z],w=P.weapon;
 const gb=P.gearBon||{sk:{},st:{}},bonus=(kind,k)=>gb[kind]?.[k]?` <small style="color:#8fd0ff">+${gb[kind][k]}</small>`:'';
 const sk=SKILLS.map(s=>`<div class="sk"><span>${SKN[s]}</span><i><em style="width:${P.skills[s]}%"></em><u style="left:${cap}%"></u></i><b>${P.skills[s].toFixed(1)}${bonus('sk',s)}</b></div>`).join('');
 const st=STATS.map(s=>`<div class="sk"><span>${STN[s]}</span><i><em style="width:${P.stats[s]}%;background:#8fbf60"></em></i><b>${P.stats[s].toFixed(1)}${bonus('st',s)}</b></div>`).join('');
 const saved=MODE==='online'?(prof.guest?'Guest, nothing is saved':'Saved on the server'):(prof.guest?'Guest, nothing is saved':'Profile saves automatically');
 const item=(name,c,lines,note)=>`<div class="gear"><b style="color:${c}">${esc(name)}</b>${lines.map(l=>`<div class="small">${esc(l)}</div>`).join('')}${note?`<div class="small dim">${esc(note)}</div>`:''}</div>`;
 const eq=item(wname(w),gearColor(w),describeMagic(w.mg,'w'))+(P.armor>0||P.amg?item(armorName(P.armorMax,P.amg),P.amg?RAR_C[P.amg.r]:'#c9ced6',describeMagic(P.amg,'a'),P.armor>0?`${P.armor} of ${P.armorMax} hits left`:'Broken: its magic returns when it is mended'):'');
 $('#sheet').innerHTML=`<h2>${esc(P.name)}</h2><p class="dim small">${esc(PRESET[P.cls]?.name||'')} · ${saved} · orange tick is this ring's cap (${cap})</p><h3>Equipment</h3>${eq}<h3>Skills</h3>${sk}<h3>Stats</h3>${st}<h3>Combat</h3><div class="sk"><span>Hit chance</span><i></i><b>${Math.round(hitChance(P,w)*100)}%</b></div><div class="sk"><span>Dodge</span><i></i><b>${Math.round(dodge(P,false)*100)}%</b></div><div class="sk"><span>Crit</span><i></i><b>${Math.round((.03+P.stats.luck*.003)*100)}%</b></div><div class="sk"><span>Sight</span><i></i><b>${Math.round(sightLen(P))}</b></div><p class="dim small" style="margin-top:10px">${esc(IN.label('sheet'))} to close</p>`}
let boardTab='wipe';
function renderBoard(){const P=G.player,pad=IN.device==='pad',key=esc(IN.label('board'));let body;
 if(boardTab==='wipe'){
  const list=MODE==='online'?(G.boardData?.wipe||[]):G.humans.slice().sort((a,b)=>b.score-a.score).map(h=>[h.name,topSkills(h),h.score,h.kills,h.pk]);
  const rows=list.map(r=>`<tr class="${r[0]===P.name?'me':''}"><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td class="n">${fmtN(r[2])}</td><td class="n">${r[3]}</td><td class="n">${r[4]}</td></tr>`);
  body=`<table><thead><tr><th>Name</th><th>Top skills</th><th class="n">Score</th><th class="n">Kills</th><th class="n">PK</th></tr></thead><tbody>${rows.join('')||'<tr><td colspan="5" class="dim">No one yet</td></tr>'}</tbody></table>`}
 else{const list=MODE==='online'?(G.boardData?.all||[]):HOF;
  const rows=list.map((e,i)=>`<tr class="${e.n===P.name?'me':''}"><td class="n">#${i+1}</td><td>${esc(e.n)}</td><td>${esc(e.k.map(([k,v])=>`${SKN[k]} ${v}`).join(', '))}</td><td class="n">${fmtN(e.s)}</td></tr>`);
  body=`<table><thead><tr><th class="n">#</th><th>Name</th><th>Top skills</th><th class="n">Score</th></tr></thead><tbody>${rows.join('')||'<tr><td colspan="4" class="dim">No scores yet</td></tr>'}</tbody></table>`}
 const note=boardTab==='wipe'?(MODE==='online'?'Scores reset when the world wipes.':'Rivals are AI adventurers. Scores reset when the world wipes.'):'The best score anyone has reached in a single wipe.'+(MODE==='solo'?' Solo scores on this device.':'');
 $('#board').innerHTML=`<h2>Leaderboard</h2><div class="tabs"><button data-t="wipe" aria-pressed="${boardTab==='wipe'}">This wipe</button><button data-t="all" aria-pressed="${boardTab==='all'}">Top 10</button></div><div class="scroll">${body}</div><p class="dim small" style="margin-top:8px">${note} ${pad?key+(boardTab==='wipe'?' for the top 10.':' to close.'):key+' to close.'}</p>`}
$('#board').addEventListener('click',e=>{const b=e.target.closest('[data-t]');if(b){boardTab=b.dataset.t;renderBoard()}});

/* ---------- screens ---------- */
function hideAll(){['#title','#build','#pick','#dead','#menu','#sheet','#board','#hofScr'].forEach(s=>$(s).hidden=true)}
const GIVE_UP=['That\'s all for me','Get me out of here!','Please, no more!','I\'d like to speak to the manager','Tell my mother I tried','Nope. Nope. Nope.','I\'m going home','My ancestors weep','Too much blood, not enough me','I have chores, actually','Retreat! Retreat!','I\'ll just lie here','Let me out of this crypt','This was a mistake','I yield! I yield!','Somebody else\'s turn','Mercy, I beg you','I left the oven on','Back to the surface','I need a hug'];
function openDead(){$('#giveUpBtn').textContent=pick(GIVE_UP);$('#deadBy').textContent=`Slain by ${G.killer||'the dark'}.`;{const P=G.player,list=MODE==='online'?(G.boardData?.all||[]):HOF,i=list.findIndex(e=>e.n===P.name&&e.s===P.score);$('#deadScore').textContent=`Score this wipe: ${fmtN(P.score)}${P.score&&i>=0?` · #${i+1} on the leaderboard`:''}. Dying doesn't cost points.`}$('#deadWeps').innerHTML=WTYPES.map(t=>`<button data-w="${t}" ${t===prof.wep?'aria-pressed="true"':''}>${WP[t].names[0]}</button>`).join('');$('#dead').hidden=false;IN.release()}
$('#deadWeps').addEventListener('click',e=>{const b=e.target.closest('[data-w]');if(!b)return;prof.wep=b.dataset.w;saveProf();doAct('respawn',prof.wep);G.forceSnap=true;$('#dead').hidden=true});
function openMenu(){$('#menu').hidden=false;$('#sheet').hidden=true;$('#board').hidden=true;syncPrompts();if(MODE==='solo')G.paused=true;IN.release();syncMenu()}
function closeMenu(){$('#menu').hidden=true;if(MODE==='solo')G.paused=!$('#pick').hidden}
function syncMenu(){document.querySelectorAll('#goreSeg button').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.g===settings.gore));document.querySelectorAll('#viewSeg button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===settings.view));document.querySelectorAll('#diffSeg button').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.d===settings.diff));
 $('#goreNote').textContent=['No blood at all.','Blood spatter and pools.','Splatter happy. Everything bursts, gibs fly, the screen gets painted red.'][settings.gore];
 $('#optMusic').checked=settings.music;$('#optSfx').checked=settings.sfx;$('#optShake').checked=settings.shake;$('#optFast').checked=settings.fast;
 const solo=MODE==='solo';$('#diffSeg').parentElement.hidden=!solo;$('#optFast').parentElement.hidden=!solo;$('#wipeBtn').parentElement.hidden=!solo;$('#quitBtn').textContent=solo?'Save and quit':'Leave room'}
$('#goreSeg').addEventListener('click',e=>{const b=e.target.closest('[data-g]');if(!b)return;settings.gore=+b.dataset.g;saveSettings();syncMenu()});
$('#viewSeg').addEventListener('click',e=>{const b=e.target.closest('[data-v]');if(!b)return;settings.view=b.dataset.v;saveSettings();resize();syncMenu()});
$('#diffSeg').addEventListener('click',e=>{const b=e.target.closest('[data-d]');if(!b)return;settings.diff=+b.dataset.d;saveSettings();syncMenu()});
[['#optMusic','music'],['#optSfx','sfx'],['#optShake','shake'],['#optFast','fast']].forEach(([id,k])=>$(id).addEventListener('change',e=>{settings[k]=e.target.checked;saveSettings()}));
$('#resumeBtn').onclick=closeMenu;
$('#wipeBtn').onclick=()=>{closeMenu();if(MODE==='solo')sim.wipe()};
function leaveToTitle(){saveProf();stripGear();saveHOF();const r=net?.room;state='title';G=null;MODE='solo';net=null;hideAll();showTitle();if(r)r.leave()}
$('#giveUpBtn').onclick=leaveToTitle;
$('#quitBtn').onclick=()=>{saveProf();stripGear();saveHOF();const r=net?.room;state='title';G=null;MODE='solo';net=null;hideAll();showTitle();if(r)r.leave()};

/* ---------- title & build ---------- */
function syncMode(){$('#modeSeg').parentElement.hidden=!HAS_SERVER;document.querySelectorAll('#modeSeg button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.m===settings.mode));$('#modeNote').textContent=settings.mode==='online'?'Join a shared room of up to 50 players. PvP outside the 50 ring.':'Play offline against AI rivals. Nothing leaves your browser.'}
$('#modeSeg').addEventListener('click',e=>{const b=e.target.closest('[data-m]');if(!b)return;settings.mode=b.dataset.m;saveSettings();syncMode();showNetErr('');refreshStatus()});
/* ---------- server status on the title screen (read from the website, never from the game server) ---------- */
let statusData=null;
async function refreshStatus(){if(settings.mode!=='online'||$('#title').hidden)return;try{const r=await fetch('./api/status');if(!r.ok)throw 0;const s=await r.json();s.skew=Date.now()-(s.now||Date.now());statusData=s}catch(e){statusData=null}renderStatus();renderHof()}
function renderStatus(){const el=$('#srvStatus'),s=statusData;if(!s||s.state==='unknown'||settings.mode!=='online'){el.hidden=true;return}el.hidden=false;
 if(s.state==='asleep'){el.innerHTML='<span class="dot sleep"></span>The crypt sleeps. No one is online. The first to enter wakes it, which takes a few seconds.';return}
 const n=s.rooms.reduce((a,r)=>a+r.players,0),r0=s.rooms[0],left=r0?.wipeAt?(r0.wipeAt-(Date.now()-s.skew))/1000:0;
 el.innerHTML=`<span class="dot live"></span>${esc(r0?.name||'Crypt of Ash')} · ${n} player${n===1?'':'s'} online${s.rooms.length>1?` in ${s.rooms.length} rooms`:''}${left>0?` · world wipes in ${fmtT(left)}`:''}`}
setInterval(refreshStatus,30000);setInterval(()=>{if(!$('#title').hidden&&statusData)renderStatus()},1000);
function startGame(){if(settings.mode==='online')startOnline();else startSolo()}
function showTitle(){syncMode();syncPrompts();refreshStatus();renderHof();const all=store.get('db.profiles',{}),names=Object.keys(all);$('#profs').innerHTML=names.length?names.map(n=>{const p=all[n];return`<div class="prof"><button data-load="${esc(n)}"><span>${esc(n)}</span><small>${esc(PRESET[p.cls]?.name||'')} · ${esc(SKILLS.slice().sort((a,b)=>p.skills[b]-p.skills[a]).slice(0,2).map(s=>SKN[s]+' '+p.skills[s].toFixed(1)).join(', '))}</small></button><button data-del="${esc(n)}" aria-label="Delete ${esc(n)}">×</button></div>`}).join(''):'<p class="dim small">No saved heroes yet.</p>';$('#title').hidden=false}
$('#profs').addEventListener('click',e=>{const l=e.target.closest('[data-load]'),d=e.target.closest('[data-del]');const all=store.get('db.profiles',{});if(l){prof=all[l.dataset.load];prof.guest=false;startGame()}else if(d){if(d.dataset.confirm){delete all[d.dataset.del];store.set('db.profiles',all);showTitle()}else{d.dataset.confirm='1';d.textContent='Delete?'}}});
let B=null;
$('#newProf').addEventListener('submit',e=>{e.preventDefault();const n=$('#pname').value.trim().replace(/\s+/g,' ').slice(0,16);if(!n)return;const all=store.get('db.profiles',{});if(all[n]){prof=all[n];prof.guest=false;startGame();return}openBuild(n,false)});
$('#guestBtn').onclick=()=>openBuild('Guest'+ri(100,999),true);
$('#backBtn').onclick=()=>{$('#build').hidden=true;showTitle()};
function openBuild(name,guest){B={name,guest,cls:'brawler',skills:{},stats:{},wep:'sword'};applyPreset('brawler');$('#buildTitle').textContent=`Build ${name}`;$('#title').hidden=true;$('#build').hidden=false;
 $('#skRows').innerHTML=SKILLS.map(s=>`<label class="al"><span>${SKN[s]}<small>${SKD[s]}</small></span><input type="range" min="0" max="50" step="1" id="sk-${s}" data-k="skills" data-s="${s}"><b id="skv-${s}"></b></label>`).join('');
 $('#stRows').innerHTML=STATS.map(s=>`<label class="al"><span>${STN[s]}<small>${STD[s]}</small></span><input type="range" min="0" max="50" step="1" id="st-${s}" data-k="stats" data-s="${s}"><b id="stv-${s}"></b></label>`).join('');syncBuild()}
function applyPreset(c){const p=PRESET[c];B.cls=c;B.skills={};B.stats={};SKILLS.forEach(s=>B.skills[s]=p.skills[s]||0);STATS.forEach(s=>B.stats[s]=p.stats[s]||0);B.wep=p.wep}
function syncBuild(){$('#classes').innerHTML=Object.entries(PRESET).map(([k,p])=>`<button class="cls" data-c="${k}" aria-pressed="${B.cls===k}"><b>${p.name}</b><span>${p.d}</span></button>`).join('');
 const sl=100-SKILLS.reduce((a,s)=>a+B.skills[s],0),tl=100-STATS.reduce((a,s)=>a+B.stats[s],0);
 SKILLS.forEach(s=>{$('#sk-'+s).value=B.skills[s];$('#skv-'+s).textContent=B.skills[s]});STATS.forEach(s=>{$('#st-'+s).value=B.stats[s];$('#stv-'+s).textContent=B.stats[s]});
 $('#skLeft').textContent=`${sl} of 100 left`;$('#stLeft').textContent=`${tl} of 100 left`;
 $('#weps').innerHTML=WTYPES.map(t=>`<button data-w="${t}" aria-pressed="${B.wep===t}">${WP[t].names[0]}</button>`).join('');
 const ok=sl===0&&tl===0;$('#enterBtn').disabled=!ok;$('#enterBtn').textContent=ok?'Enter the Ossuary':'Spend all points to enter'}
$('#classes').addEventListener('click',e=>{const b=e.target.closest('[data-c]');if(b){applyPreset(b.dataset.c);syncBuild()}});
$('#weps').addEventListener('click',e=>{const b=e.target.closest('[data-w]');if(b){B.wep=b.dataset.w;syncBuild()}});
$('#build').addEventListener('input',e=>{const t=e.target;if(t.type!=='range')return;const grp=B[t.dataset.k],keys=t.dataset.k==='skills'?SKILLS:STATS;let v=+t.value;const others=keys.reduce((a,s)=>a+(s===t.dataset.s?0:grp[s]),0);v=Math.min(v,100-others);grp[t.dataset.s]=v;B.cls='custom';syncBuild()});
$('#enterBtn').onclick=()=>{prof={name:B.name,guest:B.guest,cls:B.cls,skills:{...B.skills},stats:{...B.stats},wep:B.wep,deaths:0};saveProf();startGame()};

/* ---------- keys, mouse and controller ---------- */
// Keys the game handles itself before bound actions: Esc for the menu, 1–3 for boons. Returns true to stop there.
function onKeyDown(e){const k=e.key;
 if(k==='Escape'){if(!$('#hofScr').hidden){closeHof();return true}if(!$('#osk').hidden){closeOsk();return true}if(!$('#controls').hidden){closeControls();return true}}
 if(state!=='play'||!G)return true;
 if(k==='Escape'){if(!$('#menu').hidden)closeMenu();else if($('#pick').hidden&&$('#dead').hidden)openMenu();return true}
 if(!$('#pick').hidden){if(['1','2','3'].includes(k))choose(+k-1);return true}
 return !$('#menu').hidden||!$('#controls').hidden}
function press(a,dev){if(state!=='play'||!G)return;const P=G.player;
 if(a==='map'){G.showMap=!G.showMap;return}
 if(a==='view'){settings.view=settings.view==='iso'?'top':'iso';saveSettings();resize();clog(`View: ${settings.view==='iso'?'isometric':'top-down'}.`);return}
 if(a==='sheet'){const s=$('#sheet');s.hidden=!s.hidden;$('#board').hidden=true;if(!s.hidden)renderSheet();return}
 if(a==='board'){const s=$('#board');$('#sheet').hidden=true;
  // On a controller the button steps through: this wipe, all time, closed.
  if(dev==='pad'&&!s.hidden&&boardTab==='wipe'){boardTab='all';renderBoard();return}
  if(dev==='pad'&&s.hidden)boardTab='wipe';
  s.hidden=!s.hidden;if(!s.hidden){renderBoard();if(MODE==='online')net.room.send('board')}return}
 if(P.dead)return;
 if(['special','ability','jump','pickup','slide','potH','potM'].includes(a))doAct(a)}
function padStart(){if(!$('#osk').hidden||!$('#controls').hidden)return;if(state!=='play'||!G)return;if(!$('#menu').hidden)closeMenu();else if($('#pick').hidden&&$('#dead').hidden)openMenu()}
function padBack(root){if(root.id==='osk')closeOsk();else if(root.id==='controls')closeControls();else if(root.id==='menu')closeMenu();else if(root.id==='build')$('#backBtn').click();else if(root.id==='hofScr')closeHof()}
function onDevice(d){document.body.classList.toggle('pad',d==='pad');syncPrompts();if(G&&!$('#sheet').hidden)renderSheet();if(G&&!$('#board').hidden)renderBoard()}
// Button names shown in menus follow whichever device was used last.
function helpText(dev){const L=a=>IN.label(a,dev),or=a=>IN.labels(a,dev).join(' or ');
 const mv=dev==='pad'?'Left stick move · right stick aim':settings.moveMode==='mouse'?`Hold ${IN.label('move','kb').toLowerCase()} to move · mouse aims`:(()=>{const k=['up','left','down','right'].map(a=>IN.label(a,'kb'));return(k.every(x=>x.length===1)?k.join(''):k.join(' '))+' move · mouse aim'})();
 return`${mv} · ${L('attack')} attack · ${L('block')} block (tap just before a hit to parry) · ${L('special')} special · ${L('ability')} bonus ability · ${L('jump')} jump (dodges melee) · ${or('slide')} slide (dodges projectiles) · ${L('sprint')} sprint · ${L('pickup')} pick up or swap · ${L('potH')} health potion · ${L('potM')} mana potion · ${L('view')} switch view · ${L('sheet')} character · ${L('board')} leaderboard · ${L('map')} map · ${dev==='pad'?IN.padButtonName(9):'Esc'} menu`}
function syncPrompts(){const pad=IN.device==='pad';$('#helpText').textContent=helpText(IN.device);
 $('#inputNote').textContent=pad?`Controller: ${IN.padName||'connected'}. D-pad or left stick to move, ${IN.padButtonName(0)} to choose, ${IN.padButtonName(1)} to go back.`:'Keyboard and mouse, or a controller (press any button on it).'}
/* ---------- controls screen ---------- */
let ctlDev='kb',ctlFrom=null,ctlWait=null;
function openControls(){ctlFrom=!$('#menu').hidden?'menu':'title';$(ctlFrom==='menu'?'#menu':'#title').hidden=true;ctlDev=IN.device;$('#ctlMsg').textContent='';$('#controls').hidden=false;renderControls();$('#ctlTabs [aria-pressed=true]')?.focus()}
function closeControls(){IN.cancelRebind();ctlWait=null;$('#controls').hidden=true;if(ctlFrom==='menu'&&state==='play'){$('#menu').hidden=false;syncMenu();$('#ctlBtn').focus()}else if(state!=='play'){$('#title').hidden=false;syncPrompts();$('#ctlTitleBtn').focus()}}
function renderControls(){const pad=ctlDev==='pad';
 document.querySelectorAll('#ctlTabs button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.dev===ctlDev));
 $('#ctlNote').textContent=pad?(IN.padName?`${IN.padName}. Left stick moves and right stick aims. ${IN.padButtonName(9)} pauses. In menus: D-pad or left stick to move, ${IN.padButtonName(0)} to choose, ${IN.padButtonName(1)} to go back, ${IN.padButtonName(4)} and ${IN.padButtonName(5)} switch tabs.`:'No controller found. Connect one and press any button on it.'):'The mouse aims. Esc opens the menu. 1, 2 and 3 pick a boon.';
 $('#kbOpts').hidden=pad;document.querySelectorAll('#moveSeg button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.m===settings.moveMode));
 $('#ctlList').innerHTML=IN.ACTIONS.filter(a=>!(pad&&a.kbOnly)&&!(a.mode&&a.mode!==settings.moveMode)).map(a=>`<div class="bind"><span>${esc(a.name)}</span><button data-bind="${a.id}"${ctlWait===a.id?' class="wait"':''}>${ctlWait===a.id?(pad?'Press a button…':'Press a key or mouse button…'):esc(IN.labels(a.id,ctlDev).join(' or ')||'—')}</button></div>`).join('');
 $('#padOpts').hidden=!pad;$('#optAssist').checked=settings.aimAssist;$('#optRumble').checked=settings.rumble;
 document.querySelectorAll('#aimSeg button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.a===settings.stickAim))}
$('#ctlTabs').addEventListener('click',e=>{const b=e.target.closest('[data-dev]');if(!b)return;IN.cancelRebind();ctlWait=null;ctlDev=b.dataset.dev;$('#ctlMsg').textContent='';renderControls()});
$('#ctlList').addEventListener('click',e=>{const b=e.target.closest('[data-bind]');if(!b||ctlWait)return;const id=b.dataset.bind;ctlWait=id;renderControls();$(`[data-bind="${id}"]`).focus();
 $('#ctlMsg').textContent=ctlDev==='pad'?`Press the button for ${IN.ACTIONS.find(a=>a.id===id).name}. Press ${IN.padButtonName(9)} to cancel.`:`Press the key or mouse button for ${IN.ACTIONS.find(a=>a.id===id).name}. Press Esc to cancel.`;
 IN.rebind(ctlDev,id,sw=>{ctlWait=null;const name=n=>IN.ACTIONS.find(a=>a.id===n).name;$('#ctlMsg').textContent=sw?`${name(id)} swapped with ${name(sw)}.`:'';renderControls();syncPrompts();$(`[data-bind="${id}"]`)?.focus()})});
$('#ctlReset').onclick=()=>{IN.cancelRebind();ctlWait=null;IN.reset(ctlDev);$('#ctlMsg').textContent=`${ctlDev==='pad'?'Controller':'Keyboard and mouse'} controls reset.`;renderControls();syncPrompts()};
$('#ctlDone').onclick=closeControls;
$('#moveSeg').addEventListener('click',e=>{const b=e.target.closest('[data-m]');if(!b)return;IN.cancelRebind();ctlWait=null;settings.moveMode=b.dataset.m;saveSettings();if(G)G.moveTo=null;$('#ctlMsg').textContent=settings.moveMode==='mouse'?'Hold right-click to walk toward the pointer. Block moves to Shift.':'WASD moves. Right-click blocks.';renderControls();syncPrompts()});
$('#optAssist').addEventListener('change',e=>{settings.aimAssist=e.target.checked;saveSettings()});
$('#optRumble').addEventListener('change',e=>{settings.rumble=e.target.checked;saveSettings();if(settings.rumble)IN.rumble(.5,.5,150)});
$('#aimSeg').addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(!b)return;settings.stickAim=b.dataset.a;saveSettings();renderControls()});
$('#ctlBtn').onclick=openControls;$('#ctlTitleBtn').onclick=openControls;
/* ---------- leaderboard (arcade style) ---------- */
const SKA={swords:'SWD',macing:'MAC',archery:'ARC',magery:'MAG',healing:'HEA',sight:'SGT'};
const hofList=()=>settings.mode==='online'&&HAS_SERVER?hofClean(statusData?.top):HOF;
function hofRows(list,n,head){const me=prof?.name;let h=head?'<li class="hd" aria-hidden="true"><span>RANK</span><span>NAME</span><span class="sks">SKILLS</span><span class="sc">SCORE</span></li>':'';
 for(let i=0;i<n;i++){const e=list[i],cls=`r${Math.min(i+1,4)}${e&&e.n===me?' me':''}${e?'':' empty'}`;
  const sc=String(e?e.s:0).padStart(7,'0'),lead=e&&e.s?sc.match(/^0*/)[0]:sc,rest=sc.slice(lead.length);
  const full=e?e.k.map(([k,v])=>`${SKN[k]} ${v}`).join(', '):'';
  h+=`<li class="${cls}"><span class="rk">#${i+1}</span><span class="nm">${e?esc(e.n.toUpperCase()):'---'}</span><span class="sks" title="${esc(full)}">${e?e.k.map(([k,v])=>`${SKA[k]} ${v}`).join(' '):''}</span><span class="sc" aria-label="${e?e.s:0} points"><i>${lead}</i>${rest}</span></li>`}
 return h}
function renderHof(){const list=hofList();$('#hofMini').innerHTML=hofRows(list,3);
 if(!$('#hofScr').hidden){$('#hofList').innerHTML=hofRows(list,10,true);
  $('#hofNote').textContent=settings.mode==='online'&&HAS_SERVER?'The best score anyone has reached in a single wipe.':'The best score reached in a single wipe. Solo scores are kept on this device.'}}
function openHof(){$('#title').hidden=true;$('#hofScr').hidden=false;renderHof();$('#hofBack').focus()}
function closeHof(){$('#hofScr').hidden=true;$('#title').hidden=false;$('#hofBtn').focus()}
$('#hofBtn').onclick=openHof;$('#hofBack').onclick=closeHof;
/* ---------- on-screen keyboard for typing a name with a controller ---------- */
let oskField=null;
function openOsk(el){oskField=el;$('#oskOut').textContent=el.value||'';$('#osk').hidden=false;$('#oskKeys button').focus()}
function closeOsk(){$('#osk').hidden=true;if(oskField)oskField.focus();oskField=null}
$('#oskKeys').innerHTML=[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'].map(c=>`<button data-k="${c}">${c}</button>`).join('')+'<button data-k=" " class="wide2">Space</button><button data-k="del" class="wide2">Delete</button><button data-k="done" class="primary wide2">Done</button>';
$('#oskKeys').addEventListener('click',e=>{const b=e.target.closest('[data-k]');if(!b||!oskField)return;const k=b.dataset.k,out=$('#oskOut');let v=out.textContent;
 if(k==='done'){oskField.value=v.trim();const f=oskField;closeOsk();if(f.id==='pname'&&f.value)$('#newProf button').focus();return}
 if(k==='del')v=v.slice(0,-1);else if(v.length<16)v+=v.length&&v.slice(-1)!==' '?k.toLowerCase():k;out.textContent=v});
// Controller feel: a bump when hurt, a sharp buzz on a parry, a long one on death.
function padFeel(P){if(!settings.rumble||IN.device!=='pad'){G.lastHp=P.hp;G.wasDead=P.dead;return}
 if(G.lastHp!=null&&P.hp<G.lastHp-.5){const f=clamp((G.lastHp-P.hp)/P.maxHp*4,.15,1);IN.rumble(f,f*.6,90+f*120)}G.lastHp=P.hp;
 if(P.dead&&!G.wasDead)IN.rumble(1,1,600);G.wasDead=P.dead;
 for(const f of G.fx)if(f.type==='parry'&&!f._r){f._r=1;if(hyp(f.x-P.x,f.y-P.y)<12)IN.rumble(.4,1,160)}}
addEventListener('pagehide',()=>{saveProf();saveHOF()});
addEventListener('beforeunload',e=>{if(state==='play'){saveProf();saveHOF();e.preventDefault();e.returnValue=''}});
document.addEventListener('click',()=>audioInit(),{once:true});
addEventListener('gamepadconnected',()=>{audioInit();syncPrompts()});

/* ---------- boot ---------- */
// ?debug exposes game state in the console for testing.
if(new URLSearchParams(location.search).has('debug'))window.__ashring={get G(){return G},get sim(){return sim},SHEETS,statusOf,drawStatus,
 // Renders today's built-in art to PNGs, used to make art-templates/ for drawing over.
 templates(){if(!TEX)buildTex();const out={},png=c=>c.toDataURL('image/png');
  for(const c of['brawler','mage','archer','custom'])out['player-'+c]=png(sprite('hum','p_'+c,''));out.rival=png(sprite('hum','bot0',''));
  for(const [k,T] of Object.entries(MT))out[k]=png(sprite(T.spr||'hum',T.pal,''));
  const kinds={};ZOBS.forEach((list,z)=>list.forEach(o=>{if(!kinds[o.k])kinds[o.k]={k:o.k,z,v:0,r:(o.r[0]+o.r[1])/2}}));for(const o of Object.values(kinds))out['obs-'+o.k]=png(obsSprite(o));
  ZL.forEach((l,z)=>{const c=document.createElement('canvas');c.width=28*4;c.height=28;const g=c.getContext('2d');TEX[z].forEach((t,i)=>g.drawImage(t,i*28,0));out['tile-floor-'+l]=png(c)});
  for(let i=1;i<=6;i++)out[i===6?'tile-wall-edge':'tile-wall-'+ZL[i]]=png(WTEX[i]);
  return out}};
showTitle();requestAnimationFrame(frame);
