const $=id=>document.getElementById(id);
const canvas=$('canvas'), ctx=canvas.getContext('2d'), stage=$('stage');
const CELL=256;

let img=null, sourcePixels=null, playing=true, t0=performance.now(), pausedFrame=0, view='animation';
const pixelCache=new Map();
const pixelCanvas=document.createElement('canvas');
const pixelCtx=pixelCanvas.getContext('2d');
function resetPixelCache(){pixelCache.clear()}
$('mode').addEventListener('change',resetPixelCache);
$('pixelArt').addEventListener('change',resetPixelCache);

function setStatus(text,tone){
  $('status').textContent=text;
  if(tone)$('status').dataset.tone=tone; else delete $('status').dataset.tone;
}
function describe(){
  if(!img){setStatus('Open a sprite to start.');return}
  const n=+$('frames').value,{cols,rows}=sheetSize(n);
  setStatus(view==='sheet'?`${cols*CELL} × ${rows*CELL} px, ${n} frames`:`${img.naturalWidth} × ${img.naturalHeight} px, loops in ${(n/+$('fps').value).toFixed(1)} s`);
}

function bindPair(a,b){
  const A=$(a),B=$(b);
  A.oninput=()=>{B.value=A.value;describe()};
  B.oninput=()=>{if(B.value!==''&&B.validity.valid){A.value=B.value;describe()}};
  B.onchange=()=>{if(B.value!=='')A.value=B.value;B.value=A.value;describe()};
}
bindPair('frames','framesN'); bindPair('fps','fpsN');
bindPair('motion','motionN'); bindPair('squash','squashN'); bindPair('lean','leanN');
$('layout').addEventListener('change',describe);

function openFile(f){
  if(!f)return;
  const u=URL.createObjectURL(f), im=new Image();
  im.onerror=()=>{URL.revokeObjectURL(u);setStatus(`${f.name} is not an image this browser can open. Try a PNG.`,'error')};
  im.onload=()=>{
    img=im;
    const source=document.createElement('canvas');
    source.width=im.naturalWidth;source.height=im.naturalHeight;
    const sc=source.getContext('2d',{willReadFrequently:true});
    sc.drawImage(im,0,0);
    try { sourcePixels=sc.getImageData(0,0,source.width,source.height); } catch(e) {sourcePixels=null;}
    resetPixelCache();URL.revokeObjectURL(u);
    $('empty').hidden=true;$('fileLabel').textContent=f.name;
    for(const id of ['play','reset','export'])$(id).disabled=false;
    t0=performance.now();describe();
  };
  im.src=u;
}
$('file').onchange=e=>{openFile(e.target.files[0]);if(e.isTrusted)e.target.value=''};
addEventListener('dragover',e=>{e.preventDefault();stage.classList.add('dragging')});
addEventListener('dragleave',e=>{if(!e.relatedTarget)stage.classList.remove('dragging')});
addEventListener('drop',e=>{e.preventDefault();stage.classList.remove('dragging');openFile(e.dataTransfer.files[0])});
addEventListener('paste',e=>openFile([...(e.clipboardData?.files||[])].find(f=>f.type.startsWith('image/'))));

function currentFrame(now){
  const frames=+$('frames').value;
  return playing?Math.max(0,Math.floor((now-t0)/1000*+$('fps').value))%frames:Math.min(pausedFrame,frames-1);
}
function showPlaying(){
  $('play').querySelector('.bi').className=`bi bi-${playing?'pause':'play'}-fill`;
  $('play').querySelector('span').textContent=playing?'Pause':'Play';$('play').setAttribute('aria-label',playing?'Pause':'Play');
}
$('play').onclick=()=>{
  const now=performance.now();
  if(playing)pausedFrame=currentFrame(now); else t0=now-pausedFrame/+$('fps').value*1000;
  playing=!playing;showPlaying();
};
$('reset').onclick=()=>{t0=performance.now();pausedFrame=0};
$('checker').onchange=()=>stage.classList.toggle('checkered',$('checker').checked);
for(const button of document.querySelectorAll('[data-view]'))button.onclick=()=>{
  view=button.dataset.view;
  document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',b===button));
  describe();
};

// One file that works offline: stylesheets, fonts and scripts are put into the page.
async function load(url,type='text'){
  const r=await fetch(url);if(!r.ok)throw new Error(`${url} is missing.`);return r[type]();
}
async function inlineCss(url){
  let css=(await load(url)).replace(/\/\*[\s\S]*?\*\//g,'');
  for(const [rule,,file] of [...css.matchAll(/@import url\((["']?)(.+?)\1\);/g)]){
    const imported=await inlineCss(new URL(file,url));css=css.replace(rule,()=>imported);
  }
  for(const [rule,,file] of [...css.matchAll(/url\((["']?)(?!data:|#)([^)"']+)\1\)/g)]){
    if(/\.woff\b/.test(file))continue; // the woff2 next to it is enough
    const blob=await load(new URL(file,url),'blob').catch(()=>null);if(!blob)continue;
    const data=await new Promise(done=>{const r=new FileReader();r.onload=()=>done(r.result);r.readAsDataURL(blob)});
    css=css.replace(rule,()=>`url("${data}")`);
  }
  return css;
}
$('downloadHtml').onclick=async()=>{
  const button=$('downloadHtml');button.disabled=true;
  try{
    const page=new DOMParser().parseFromString(await load(location.href),'text/html');
    for(const link of page.querySelectorAll('link[rel="stylesheet"]')){
      const style=page.createElement('style');
      style.textContent=await inlineCss(new URL(link.getAttribute('href'),location.href));link.replaceWith(style);
    }
    for(const script of page.querySelectorAll('script[src]')){
      const src=script.getAttribute('src');
      if(/dashboard-(?!theme)/.test(src)){script.remove();continue}
      script.textContent=(await load(new URL(src,location.href))).replace(/document\.currentScript\.src/g,'location.href').replace(/<\/script/gi,'<\\/script');
      script.removeAttribute('src');
    }
    download(new Blob(['<!doctype html>\n'+page.documentElement.outerHTML],{type:'text/html'}),'sprite-animator.html');
    setStatus('Saved as sprite-animator.html.','success');
  }catch(e){
    setStatus('The tool can only be saved while it runs from a web address, not from a file on disk.','error');
  }finally{button.disabled=false}
};
function download(blob,name){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}

function paramsAt(p,h){
  const mode=$('mode').value;
  // The numbers mean pixels in a 562 px high frame, so every size shows the same movement.
  const motion=+$('motion').value*h/562, squash=+$('squash').value/100, lean=+$('lean').value*Math.PI/180;
  if(mode==='idle'){
    const s=Math.sin(p*Math.PI*2), c=Math.cos(p*Math.PI*2);
    return {
      y:-Math.abs(s)*motion*.45,
      sx:1 + c*squash*.25,
      sy:1 - c*squash*.25,
      rot:s*lean*.35,
      shadow:1-Math.abs(s)*.12
    };
  } else {
    const arc=Math.sin(p*Math.PI);
    const landing=Math.max(0,1-Math.abs(p-.5)*10);
    return {
      y:-arc*motion*3,
      sx:1 - arc*squash*.25 + landing*squash*.35,
      sy:1 + arc*squash*.35 - landing*squash*.3,
      rot:(p-.5)*lean*1.3,
      shadow:1-arc*.45
    };
  }
}


// Pixel-art mode rasterizes each output grid cell from an actual source pixel.
// All deformation, rotation, and translation are evaluated by inverse mapping;
// canvas never scales a previously rendered frame by fractional amounts.
function pixelFrame(w,h,p){
  const key=[w,h,p,$('mode').value,$('motion').value,$('squash').value,$('lean').value,$('shadow').checked].join('|');
  if(pixelCache.has(key)) return pixelCache.get(key);
  const out=document.createElement('canvas');out.width=w;out.height=h;
  const c=out.getContext('2d');c.imageSmoothingEnabled=false;
  if(!sourcePixels)return out;
  const sw=sourcePixels.width,sh=sourcePixels.height,src=sourcePixels.data;
  const scale=Math.min(w*.42/sw,h*.55/sh);
  // Big input sprites are downsampled to fit; small sprites preserve each input pixel.
  const sourceStep=Math.max(1,Math.ceil(1/Math.max(scale,0.00001)));
  const unit=Math.max(1,Math.floor(scale*sourceStep));
  const pw=Math.ceil(sw/sourceStep),ph=Math.ceil(sh/sourceStep);
  const q=paramsAt(p,h);
  const cx=Math.round((w/2)/unit)*unit;
  const ground=Math.round((h*.79)/unit)*unit;
  const oy=Math.round(q.y/unit)*unit;
  if($('shadow').checked){
    c.save();c.globalAlpha=.24;c.fillStyle='#000';c.beginPath();
    c.ellipse(cx,ground+h*.014,pw*unit*.34*q.shadow,Math.max(h*.009,ph*unit*.055*q.shadow),0,0,Math.PI*2);
    c.fill();c.restore();
  }
  const co=Math.cos(q.rot),si=Math.sin(q.rot);
  const halfW=pw/2, halfH=ph;
  const rad=Math.ceil(Math.hypot(pw*unit*Math.max(1,q.sx),ph*unit*Math.max(1,q.sy)) /unit)+2;
  const centerX=cx/unit, baseY=(ground+oy)/unit;
  const minX=Math.max(0,Math.floor(centerX-rad));
  const maxX=Math.min(Math.ceil(w/unit),Math.ceil(centerX+rad));
  const minY=Math.max(0,Math.floor(baseY-rad));
  const maxY=Math.min(Math.ceil(h/unit),Math.ceil(baseY+rad));
  // Compose at one pixel per logical output cell, then enlarge with nearest neighbor.
  const gw=maxX-minX,gh=maxY-minY;
  if(gw<=0||gh<=0)return out;
  const raster=c.createImageData(gw,gh),dst=raster.data;
  for(let y=0;y<gh;y++)for(let x=0;x<gw;x++){
    const dx=(minX+x+.5-centerX),dy=(minY+y+.5-baseY);
    const ix=( co*dx+si*dy)/q.sx+halfW;
    const iy=(-si*dx+co*dy)/q.sy+halfH;
    const sx=Math.floor(ix)*sourceStep,sy=Math.floor(iy)*sourceStep;
    if(sx<0||sy<0||sx>=sw||sy>=sh)continue;
    const a=(sy*sw+sx)*4,b=(y*gw+x)*4;
    dst[b]=src[a];dst[b+1]=src[a+1];dst[b+2]=src[a+2];dst[b+3]=src[a+3];
  }
  pixelCanvas.width=gw;pixelCanvas.height=gh;
  pixelCtx.putImageData(raster,0,0);
  c.drawImage(pixelCanvas,(minX*unit),(minY*unit),gw*unit,gh*unit);
  if(pixelCache.size>60)pixelCache.clear();
  pixelCache.set(key,out);
  return out;
}

function drawFrame(targetCtx,w,h,p,ox=0,oy=0){
  if($('pixelArt').checked){
    targetCtx.drawImage(pixelFrame(w,h,p),ox,oy);return;
  }
  const q=paramsAt(p,h);
  const maxW=w*.42,maxH=h*.55;
  const scale=Math.min(maxW/img.width,maxH/img.height);
  const iw=img.width*scale, ih=img.height*scale;
  const cx=ox+w/2, ground=oy+h*.79;

  if($('shadow').checked){
    targetCtx.save();
    targetCtx.globalAlpha=.24;
    targetCtx.fillStyle='#000';
    targetCtx.beginPath();
    targetCtx.ellipse(cx,ground+h*.014,iw*.34*q.shadow,Math.max(h*.009,ih*.055*q.shadow),0,0,Math.PI*2);
    targetCtx.fill();
    targetCtx.restore();
  }

  targetCtx.save();
  targetCtx.translate(cx,ground+q.y);
  targetCtx.rotate(q.rot);
  targetCtx.scale(q.sx,q.sy);
  targetCtx.imageSmoothingEnabled=scale<1;
  targetCtx.drawImage(img,-iw/2,-ih,iw,ih);
  targetCtx.restore();
}

function sheetSize(n){
  const cols=$('layout').value==='grid'?Math.ceil(Math.sqrt(n)):n;
  return {cols,rows:Math.ceil(n/cols)};
}
function drawSheet(c,cell,ox=0,oy=0){
  const n=+$('frames').value,{cols}=sheetSize(n);
  for(let i=0;i<n;i++){
    c.save();c.beginPath();c.rect(ox+(i%cols)*cell,oy+Math.floor(i/cols)*cell,cell,cell);c.clip();
    drawFrame(c,cell,cell,i/n,ox+(i%cols)*cell,oy+Math.floor(i/cols)*cell);c.restore();
  }
}

// The preview shows the same square frame the sheet gets.
const small=document.createElement('canvas');
function drawCell(size,p,x,y){
  if(!$('pixelArt').checked){drawFrame(ctx,size,size,p,x,y);return}
  small.width=small.height=CELL;drawFrame(small.getContext('2d'),CELL,CELL,p);
  ctx.imageSmoothingEnabled=false;ctx.drawImage(small,x,y,size,size);
}
function render(now){
  requestAnimationFrame(render);
  const ratio=devicePixelRatio||1,w=Math.round(stage.clientWidth*ratio),h=Math.round(stage.clientHeight*ratio);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  ctx.clearRect(0,0,w,h);
  if(!img||!w||!h)return;
  const pad=20*ratio;ctx.strokeStyle='rgb(0 0 0 / .45)';ctx.lineWidth=ratio;
  if(view==='animation'){
    let size=Math.floor(Math.min(w,h)-pad*2);
    if($('pixelArt').checked&&size>CELL)size=Math.floor(size/CELL)*CELL;
    const x=Math.round((w-size)/2),y=Math.round((h-size)/2),n=+$('frames').value;
    drawCell(size,currentFrame(now)/n,x,y);ctx.strokeRect(x-.5,y-.5,size+1,size+1);
    return;
  }
  const n=+$('frames').value,{cols,rows}=sheetSize(n);
  const size=Math.max(1,Math.floor(Math.min((w-pad*2)/cols,(h-pad*2)/rows,CELL*ratio)));
  const ox=Math.round((w-size*cols)/2),oy=Math.round((h-size*rows)/2),active=currentFrame(now);
  for(let i=0;i<n;i++){
    const x=ox+(i%cols)*size,y=oy+Math.floor(i/cols)*size;
    drawCell(size,i/n,x,y);ctx.strokeRect(x+.5,y+.5,size-1,size-1);
  }
  ctx.lineWidth=2*ratio;ctx.strokeStyle='#ff6136';
  ctx.strokeRect(ox+(active%cols)*size+1,oy+Math.floor(active/cols)*size+1,size-2,size-2);
}
requestAnimationFrame(render);

$('export').onclick=()=>{
  const n=+$('frames').value,{cols,rows}=sheetSize(n);
  const out=document.createElement('canvas');out.width=CELL*cols;out.height=CELL*rows;
  drawSheet(out.getContext('2d'),CELL);
  const name=`${$('mode').value}${$('pixelArt').checked?'-pixel-art':''}-spritesheet-${n}f-${$('layout').value}.png`;
  out.toBlob(blob=>{
    if(!blob){setStatus('The sheet is too large for this browser. Use fewer frames.','error');return}
    download(blob,name);setStatus(`Saved ${name}.`,'success');
  });
};
