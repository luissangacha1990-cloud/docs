// uso: node render.js ep 1 [stills] | node render.js short s01a [stills]
const {chromium}=require('playwright');const fs=require('fs');const {spawn,execFileSync}=require('child_process');
const M=__dirname, B='/home/user/docs/DOSSIER_CRIMINAL/', N=B+'06_NARRACION/serie-detras-de-camaras/', V='/tmp/claude-0/s/682653726511/scratchpad/vid/';
const OUT=B+'08_EDICION/serie-detras-de-camaras/';
const [kind,id,stills]=process.argv.slice(2);
const SPEC=require('./spec.js'), BL=JSON.parse(fs.readFileSync(M+'/blocks.json'));
const dur=f=>parseFloat(execFileSync('ffprobe',['-v','error','-show_entries','format=duration','-of','csv=p=0',f]).toString());
function srt(f){return [...fs.readFileSync(f,'utf8').matchAll(/(\d\d):(\d\d):(\d\d),(\d+) --> (\d\d):(\d\d):(\d\d),(\d+)\n([\s\S]+?)(?:\n\n|$)/g)].map(m=>[+m[1]*3600+ +m[2]*60+ +m[3]+ +m[4]/1000,+m[5]*3600+ +m[6]*60+ +m[7]+ +m[8]/1000,m[9].replace(/\s+/g,' ').trim()])}
function fixq(c,src){if(/[?!]$/.test(c)&&!/[¿¡]/.test(c)){const i=src.indexOf(c.slice(0,-1));if(i>0){let j=i-1;while(j>=0&&!'.!?\n¿¡'.includes(src[j]))j--;if(j>=0&&'¿¡'.includes(src[j]))return src.slice(j,i)+c}}return c}
function blockScenes(ep,bi,s,e){const sc=SPEC[ep][bi],W=sc.reduce((a,x)=>a+(x[2]||1),0);let t=s;return sc.map(x=>{const d=(e-s)*(x[2]||1)/W,o={type:x[0],p:x[1],start:t,end:t+d};t+=d;return o})}
let spec=[],audio,mode='h',hook='',caps=[],out,total;
if(kind==='ep'){audio=N+`ep0${id}_locucion_edge_alonso.mp3`;total=dur(audio);
 BL[id].forEach((b,i)=>{spec.push(...blockScenes(id,i,i===0?0:b.start,i===BL[id].length-1?total+0.01:BL[id][i+1].start))});
 out=OUT+`ep0${id}_montaje.mp4`;
}else{mode='v';audio=N+`shorts/${id}_edge_alonso.mp3`;total=dur(audio);
 const ep=id[2],letter=id[3].toUpperCase(),md=fs.readFileSync(B+`10_SHORTS/serie-detras-de-camaras/short_ep0${ep}.md`,'utf8');
 const sec=md.split(/^## /m).find(x=>x.startsWith('S0'+ep+letter));
 hook=(sec.match(/\*\*Texto en pantalla \(0 s\):\*\* (.+)/)||[,''])[1].trim();
 const labs=[...sec.match(/\*\*Origen:\*\*(.+)/)[1].matchAll(/\[(\d\d:\d\d)–/g)].map(m=>m[1]);
 const OV={s01a:[0,2,5,9],s01b:[11,12],s03a:[0,4,5],s03b:[11]};const ms=l=>+l.slice(0,2)*60+ +l.slice(3);const idx=labs.map(l=>{let bi=0,bd=1e9;BL[ep].forEach((b,i)=>{const dd=Math.abs(ms(b.label)-ms(l));if(dd<bd){bd=dd;bi=i}});return bi});if(OV[id])idx.splice(0,idx.length,...OV[id]);console.log('origen',labs,idx);
 const lens=idx.map(i=>BL[ep][i].end-BL[ep][i].start),L=lens.reduce((a,b)=>a+b);let t=0;
 idx.forEach((bi,k)=>{const d=total*lens[k]/L;spec.push(...blockScenes(ep,bi,t,t+d+(k===idx.length-1?0.01:0)));t+=d});
 const src=fs.readFileSync(N+`shorts/${id}.txt`,'utf8');
 srt(V+`${id}_borrador.srt`).forEach(([a,b,c])=>{c=fixq(c,src);const w=c.split(' '),n=Math.ceil(w.length/5),per=(b-a)/n;for(let i=0;i<n;i++)caps.push([a+i*per,a+(i+1)*per,w.slice(Math.floor(i*w.length/n),Math.floor((i+1)*w.length/n)).join(' ')])});
 out=OUT+`shorts/${id}_montaje.mp4`;
}
fs.mkdirSync(require('path').dirname(out),{recursive:true});
(async()=>{
 const W=mode==='v'?1080:1280,H=mode==='v'?1920:720,scale=mode==='v'?1:1.5,FPS=24;
 const b=await chromium.launch();const pg=await b.newPage({viewport:{width:W,height:H},deviceScaleFactor:scale});
 await pg.goto('file://'+M+'/engine.html');await pg.evaluate(([s,m,h,c])=>setup(s,m,h,c),[spec,mode,hook,caps]);await pg.evaluate(()=>document.fonts.ready);
 if(stills){fs.mkdirSync(M+'/stills',{recursive:true});let k=0;for(const s of spec){const t=s.start+Math.min(s.end-s.start-0.05,Math.max(2.8,(s.end-s.start)*0.8));await pg.evaluate(t=>frame(t),t);await pg.screenshot({path:`${M}/stills/${id}_${String(k++).padStart(2,'0')}_${s.type}.jpg`,type:'jpeg',quality:70})}await b.close();return}
 const drone=`anoisesrc=color=brown:amplitude=0.5:duration=${total+1},lowpass=f=160,volume=0.05[n];sine=f=55:duration=${total+1},volume=0.03[s];[n][s]amix=2[dr];[1:a]volume=1.0[vo];[vo][dr]amix=inputs=2:duration=first:normalize=0[a]`;
 const ff=spawn('ffmpeg',['-loglevel','error','-y','-f','image2pipe','-framerate',String(FPS),'-c:v','mjpeg','-i','-','-i',audio,'-filter_complex',drone,'-map','0:v','-map','[a]','-c:v','libx264','-preset','veryfast','-crf','20','-pix_fmt','yuv420p','-c:a','aac','-b:a','160k','-shortest','-movflags','+faststart',out],{stdio:['pipe','inherit','inherit']});
 const nF=Math.ceil(total*FPS);let last='',buf=null,t0=Date.now();
 for(let f=0;f<nF;f++){const key=await pg.evaluate(t=>frame(t),f/FPS);if(key!==last||!buf){buf=await pg.screenshot({type:'jpeg',quality:90});last=key}
  if(!ff.stdin.write(buf))await new Promise(r=>ff.stdin.once('drain',r));
  if(f%(FPS*30)===0)console.log(id,`${Math.round(f/FPS)}s/${Math.round(total)}s`,Math.round((Date.now()-t0)/1000)+'s');}
 ff.stdin.end();await new Promise(r=>ff.on('close',r));await b.close();console.log('OK',out);
})();
