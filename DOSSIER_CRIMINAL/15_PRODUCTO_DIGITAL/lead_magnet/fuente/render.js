const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage();
await p.goto('file://'+process.cwd()+'/checklist.html');await p.evaluate(()=>document.fonts.ready);
await p.pdf({path:'checklist.pdf',format:'A4',printBackground:true,preferCSSPageSize:true});
await p.setViewportSize({width:794,height:1123});
for(let i=0;i<4;i++){const el=(await p.$$('.page'))[i];await el.screenshot({path:`p${i+1}.png`});}
await b.close();})();
