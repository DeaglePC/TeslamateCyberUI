/* Optional offline thumbnails rendered from the same model in a browser with WebGL 2. */
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const {pathToFileURL}=require('node:url');
const {resolve}=require('node:path');
const fs=require('node:fs');
(async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.CHROME_CHANNEL?{channel:process.env.CHROME_CHANNEL}:{})});
  try{
    const page=await browser.newPage();
    const local=pathToFileURL(resolve(__dirname,'../index.html')).href;
    await page.goto(local+'?solo&platform=ios&poster');
    await page.addScriptTag({url:new URL('assets/studio.js',local).href});
    await page.addScriptTag({url:new URL('assets/highland.js',local).href});
    await page.evaluate(async()=>{window.scene=new CyberStudio();await scene.load(CyberMesh)});
    for(const name of ['red','white','silver','graphite']){
      const data=await page.evaluate(color=>{
        scene.finish(color);scene.draw(860,Math.round(860/scene.orbit.posterAspect),1.72);
        return scene.canvas.toDataURL('image/webp',.94);
      },name);
      if(!data.startsWith('data:image/webp;'))throw new Error('Browser cannot export WebP');
      fs.writeFileSync(resolve(__dirname,'../assets/model-'+name+'.webp'),Buffer.from(data.split(',')[1],'base64'));
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
