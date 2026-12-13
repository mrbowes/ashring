// Built-in pixel sprites: tiny templates upscaled with EPX, shaded and outlined. Shared by the main game
// and the side-scroller prototype; Aseprite art in client/art replaces them where it exists.
import { hash } from '../../shared/constants.js';

export const HUM=["....oooo....","...ohhhho...","...oehheo...","...ohhhho...","....oddo....","..obbbbbbo..",".oabbbbbbao.",".oabbbbbbao.",".oabbccbbao.",".ohobbbboho.","...obbbbo...","...ollllo...","...ollllo...","...ol..lo...","...ol..lo...","..ooo..ooo.."];
export const BEAST=[".o..........o.",".ho........oh.","..hooooooooh..","...ohhhhhho...","...ohehheho...","...ohhtthho...",".oobbbbbbbboo.","oaabbbbbbbbaao","oaabbbbbbbbaao","oaobbbbbbbboao","oho.bbccbb.oho","....bbbbbb....","...olllllllo..","...oll...llo..","...oll...llo..","..oooo...oooo."];
// Built-in armor, drawn over the body like an Aseprite Armor layer: helm, pauldrons, breastplate, tassets.
export const HUM_ARMOR=["............","...bbbbbb...","............","............","............","..bb....bb..",".bb.bbbb.bb.","...bbbbbb...","....b..b....","............","............","............","............","............","............","............"];
export const mk=(h,e,b,a,c,l,t,o)=>({h,e,d:h,b,a,c,l,t:t||'#eeeeee',o:o||'#110b09'});
export const PAL={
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
export const BOTPAL=['#6b3d8f','#8f6b1d','#1d6b6b','#5c5c5c','#8f3d5c','#3d5c8f'];
BOTPAL.forEach((c,i)=>PAL['bot'+i]=mk('#c9966e','#1a1010',c,'#c9966e','#2a1a12','#33281f'));
export const SPR={};
export function rgbOf(hex){const n=parseInt(hex.slice(1),16);return[n>>16,n>>8&255,n&255]}
export function shade(hex,f){const[r,g,b]=rgbOf(hex);return`rgb(${Math.min(255,r*f)|0},${Math.min(255,g*f)|0},${Math.min(255,b*f)|0})`}
export const GRIME={bone:'#6a1a14',bone2:'#5a1410',gob:'#4a0c0a',zomb:'#3a4a1a',orc:'#5a0a0a',ghoul:'#6a0a0a',knight:'#6a3412',dk:'#5a0808',troll:'#4a0a0a',imp:'#2a0606',demon:'#1a0404',p_brawler:'#3a1a0e',p_mage:'#1a1a2e',p_archer:'#2a2010',p_custom:'#2a1a1e'};
export function sprite(tpl,pal,mode,keys){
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
