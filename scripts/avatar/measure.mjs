import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
const base = 'http://127.0.0.1:4187/campus-world-model/';
const out = '.walker/measurements';
mkdirSync(out, { recursive: true });
const gpu = process.argv[2] === 'gpu';
const backend = gpu ? 'gpu' : 'swiftshader';
const browser = await chromium.launch({channel:'chromium', args: gpu ? ['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist'] : ['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
for(const phone of [false,true]) {
  const viewport = phone ? {width:390,height:844} : {width:1280,height:800};
  const page = await browser.newPage({viewport,deviceScaleFactor:1,isMobile:phone,hasTouch:phone});
  await page.route('**/*', r => new URL(r.request().url()).origin === new URL(base).origin ? r.continue() : r.abort());
  for(const mode of ['walk','game']) {
    const url = base+'?walk=-12,214&view=follow&light=day&time=preview&date=2026-03-20&t=15:00'+(mode==='game'?'&game=1':'');
    console.log('open',url,viewport);
    page.once('pageerror',e=>console.log(e.message));
    await page.goto(url,{timeout:120000});
    await page.waitForFunction(() => window.__scene?.walkers?.figure('Walker')?.ready && window.__scene.streetState().sky,null,{timeout:120000});
    console.log("ready",mode);
    if (mode==='game') await page.waitForFunction(()=>window.__scene.game?.openWorldScene?.humanSlots.size,null,{timeout:90000});
    await page.evaluate((mode)=>{
      const s=window.__scene;
      s.walkers.teleport('Walker',[-12,214]);
      s.walkers.turn('Walker',0,true);
      s.setWalkerLook(0,16);
      if(mode!=='game') return;
      const ow=s.game.openWorldScene;
      const sync=ow.sync.bind(ow);
      ow.sync=input=> {
        const humans=Array.from({length:10},(_,i)=>({
          id:8000+i,role:i%2?'giver':'pedestrian',style:i,heading:165+i*3,
          at:[-12+(i%2?1:-1)*(0.85+0.38*Math.floor(i/2)),214+2+1.9*Math.floor(i/2)],
          speed:0,state:'idle'
        }));
        sync({...input,humans,vehicles:[],spots:[],props:[],pickups:[],checkpoint:undefined});
      };
    },mode);
    const result=await page.evaluate(async()=>{
      const s=window.__scene,r=s.renderer,c=s.persp, gl=r.getContext();
      if (s.streetState().tier==="full") {
        r.info.autoReset=false;
        const draw=s.draw.bind(s);
        s.draw=()=>{ r.info.reset(); draw(); };
      }
      const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
      const gaps=[],calls=[],triangles=[];
      let prev,stamp;
      while(gaps.length<100){
        s.needsRender=true;
        const now=await frame();
        if(stamp===s.frames) continue;
        stamp=s.frames;
        if(prev!==undefined){gaps.push(now-prev);calls.push(r.info.render.calls);triangles.push(r.info.render.triangles);}
        prev=now;
      }
      const pct=(xs,p)=>xs.slice(40).sort((a,b)=>a-b)[Math.ceil(60*p)-1];
      const slots=[...(s.game?.openWorldScene.humanSlots.values()??[])].filter(x=>x.root.visible);
      const visible=slots.filter(x=>{
        const v=x.root.getWorldPosition(c.position.clone());v.y+=1;v.project(c);
        return Math.abs(v.x)<1&&Math.abs(v.y)<1&&Math.abs(v.z)<1;
      });
      return {gpu:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),tier:s.streetState().tier,light:s.lightState(),dpr:r.getPixelRatio(),camera:c.position.toArray(),rotation:c.quaternion.toArray(),fov:c.fov,player:s.walkers.figure('Walker').root.position.toArray(),npc:visible.length,skinned:visible.filter(x=>x.skinned).length,frames:60,p50:pct(gaps,.5),p95:pct(gaps,.95),calls:pct(calls,.5),triangles:pct(triangles,.5)};
    });
    const name=backend+'-'+(phone?'phone':'desktop')+'-'+mode;
    writeFileSync(out+'/'+name+'.json',JSON.stringify({...result,url,viewport,browser:browser.version(),cpu:cpus()[0].model},null,2));
    await page.screenshot({path:out+'/'+name+'.png',timeout:90000});
    console.log(name,result.gpu,result.npc,result.p50,result.p95,result.calls,result.triangles);
  }
  await page.close();
}
} finally { await browser.close(); }
