import type { CardDesign, CardLayer } from '@sampledge/contracts';
import { CARD_CSS, cardFonts, cardMarkup } from '@sampledge/contracts/card-studio';

/**
 * The page the card creator draws on. It is the app's own page: it gets finished markup from
 * `cardMarkup` (every word escaped) and answers with what was touched, moved, sized or turned.
 */
export interface CanvasProps {
  card: CardDesign;
  page: number;
  selected: string | null;
  onSelect: (id: string | null) => void;
  onChange: (id: string, part: Partial<CardLayer> & { scale?: number }) => void;
}
export interface CanvasNote {
  type: 'ready' | 'select' | 'change';
  id?: string | null;
  x?: number;
  y?: number;
  w?: number;
  rot?: number;
  scale?: number;
}

const SCRIPT = `(function(){
var root=document.getElementById('c'),ring=document.getElementById('r'),L={},sel=null,P={},g=null;
function post(m){m=JSON.stringify(m);if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(m);else window.parent.postMessage(m,'*')}
function unit(){return root.clientWidth/360}
function el(id){return root.querySelector('[data-l="'+id+'"]')}
function place(id,t){var e=el(id);if(!e)return;e.style.left='calc(var(--u)*'+t.x+')';e.style.top='calc(var(--u)*'+t.y+')';e.style.width='calc(var(--u)*'+t.w+')';e.style.transform='translate(-50%,-50%) rotate('+t.rot+'deg) scale('+(t.scale||1)+')';mark(id,t)}
function mark(id,t){var e=id&&el(id);if(!e){ring.style.display='none';return}t=t||L[id];var u=unit(),k=t.scale||1;ring.style.cssText='display:block;left:'+t.x*u+'px;top:'+t.y*u+'px;width:'+t.w*u*k+'px;height:'+Math.max(14,e.offsetHeight*k)+'px;transform:translate(-50%,-50%) rotate('+t.rot+'deg)'}
function at(e){var b=root.getBoundingClientRect();return{x:(e.clientX-b.left)/unit(),y:(e.clientY-b.top)/unit()}}
function deg(a,b){return Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI}
function norm(d){d=((d+180)%360+360)%360-180;return Math.abs(d)<4?0:Math.round(d)}
document.addEventListener('pointerdown',function(e){
  P[e.pointerId]=at(e);var ids=Object.keys(P),how='move';
  if(ids.length===2&&sel){var a=P[ids[0]],b=P[ids[1]],l=g?g.now:L[sel];g={how:'pinch',from:{x:l.x,y:l.y,w:l.w,rot:l.rot,scale:l.scale||1},d:Math.hypot(a.x-b.x,a.y-b.y),r:deg(a,b),now:Object.assign({},l),moved:true};return}
  if(e.target.id==='size')how='size';else if(e.target.id==='turn')how='turn';
  else{var h=e.target.closest('[data-l]'),id=h&&h.getAttribute('data-l');if(e.target===ring)id=sel;if(id!==sel){sel=id;post({type:'select',id:id})}mark(sel)}
  if(!sel||!L[sel]){g=null;return}
  var l=L[sel],p=at(e);g={how:how,start:p,from:l,far:Math.max(8,Math.hypot(p.x-l.x,p.y-l.y)),now:Object.assign({scale:1},l),moved:false}
});
document.addEventListener('pointermove',function(e){
  if(!P[e.pointerId])return;P[e.pointerId]=at(e);if(!g||!sel)return;var p=P[e.pointerId],n=g.now,f=g.from;
  if(g.how==='pinch'){var i=Object.keys(P);if(i.length<2)return;var a=P[i[0]],b=P[i[1]];n.scale=Math.max(.15,Math.min(6,f.scale*Math.hypot(a.x-b.x,a.y-b.y)/Math.max(8,g.d)));n.rot=norm(f.rot+deg(a,b)-g.r)}
  else{if(!g.moved&&Math.hypot(p.x-g.start.x,p.y-g.start.y)<3)return;g.moved=true;
    if(g.how==='move'){n.x=Math.max(-60,Math.min(420,f.x+p.x-g.start.x));if(Math.abs(n.x-180)<5)n.x=180;n.y=Math.max(-60,Math.min(540,f.y+p.y-g.start.y))}
    else if(g.how==='size')n.scale=Math.max(.15,Math.min(6,Math.hypot(p.x-f.x,p.y-f.y)/g.far));
    else n.rot=norm(deg(f,p)+90)}
  place(sel,n)
});
function end(e){delete P[e.pointerId];if(Object.keys(P).length)return;if(g&&g.moved&&sel){var n=g.now;post({type:'change',id:sel,x:Math.round(n.x*10)/10,y:Math.round(n.y*10)/10,w:n.w,rot:n.rot,scale:n.scale||1})}g=null}
document.addEventListener('pointerup',end);document.addEventListener('pointercancel',end);
window.__card={draw:function(m){document.getElementById('f').textContent=m.faces;root.innerHTML=m.html;L=m.layers;sel=m.sel;mark(sel);if(document.fonts)document.fonts.ready.then(function(){mark(sel)});setTimeout(function(){mark(sel)},500)}};
post({type:'ready'});
})();`;

export const CANVAS_PAGE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><style id="f"></style><style>html,body{margin:0;height:100%;overflow:hidden;touch-action:none;background:transparent}#w{position:relative;width:100%}#c{border-radius:12px;overflow:hidden}#r{display:none;position:absolute;outline:2px solid #2f80ed;box-sizing:border-box}#r i{position:absolute;width:24px;height:24px;margin:-12px;border-radius:50%;background:#fff;border:2px solid #2f80ed;box-sizing:border-box;box-shadow:0 1px 5px #0004}#size{left:100%;top:100%}#turn{left:50%;top:-26px}#r i:after{content:'';position:absolute;inset:-12px}${CARD_CSS}</style></head><body><div id="w"><div id="c"></div><div id="r"><i id="turn"></i><i id="size"></i></div></div><script>${SCRIPT}</script></body></html>`;

/** What the page needs to draw a card. */
export function canvasDraw(
  p: Pick<CanvasProps, 'card' | 'page' | 'selected'>,
  base: string,
  media: (path: string) => string,
) {
  return {
    html: cardMarkup(p.card, { mode: 'edit', page: p.page, base, media }),
    faces: cardFonts(p.card)
      .map(
        (f) =>
          `@font-face{font-family:"${f.family}";src:url("${base}/fonts/studio/${f.file}.woff2") format("woff2");font-weight:${f.weight};font-style:${f.italic ? 'italic' : 'normal'}}`,
      )
      .join(''),
    layers: Object.fromEntries(
      (p.card.pages[p.page]?.layers ?? []).map((l) => [
        l.id,
        { x: l.x, y: l.y, w: l.w, rot: l.rot },
      ]),
    ),
    sel: p.selected,
  };
}

export function readNote(raw: unknown, p: CanvasProps): boolean {
  if (typeof raw !== 'string' || !raw.startsWith('{')) return false;
  const m = JSON.parse(raw) as CanvasNote;
  if (m.type === 'ready') return true;
  if (m.type === 'select') p.onSelect(m.id ?? null);
  else if (m.type === 'change' && m.id)
    p.onChange(m.id, { x: m.x, y: m.y, rot: m.rot, scale: m.scale });
  return false;
}
