const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../research-app/editor-dist');
const server = http.createServer((req,res)=>{
 const name= new URL(req.url,'http://localhost').pathname==='/'?'index.html':decodeURIComponent(new URL(req.url,'http://localhost').pathname.slice(1));
 const file=path.resolve(root,name);
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404);res.end();return;}
 const ext=path.extname(file);res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css'})[ext]||'application/octet-stream');res.end(fs.readFileSync(file));
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const local='http://127.0.0.1:'+server.address().port;
 const url=process.env.NEXGEN_EDITOR_URL||local;
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
 for(const [width,height] of [[1440,900],[390,844]]){
  const page=await browser.newPage({viewport:{width,height},isMobile:width===390,hasTouch:width===390,acceptDownloads:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url,{waitUntil:'networkidle'});
  await page.getByRole('heading',{name:'NexGen Mission & Research Editor'}).waitFor();
  await page.locator('.records button').first().click();
  const title=page.getByLabel('Title',{exact:true}).first();
  const original=await title.inputValue();
  await title.fill('');
  assert.equal(await title.inputValue(),'','Blank input must remain editable');
  await title.fill(original);
  await page.getByRole('button',{name:'Validate draft'}).click();
  assert.match(await page.getByRole('status').innerText(),/validated/);
  assert.match(await page.getByRole('link',{name:'Open GitHub edit / create file'}).getAttribute('href'),/\/edit\/main\/research-app\/data\/scenarios\//);
  await page.getByLabel('Collection',{exact:true}).selectOption('sources');
  await page.getByRole('button',{name:'New record',exact:true}).click();
  await page.getByLabel('Id',{exact:true}).fill('qa-draft-unpublished');
  await page.getByLabel('Title',{exact:true}).fill('QA draft source');
  await page.getByLabel('Publisher',{exact:true}).fill('QA test');
  await page.getByLabel('Accessed',{exact:true}).fill('2026-12-29');
  await page.getByLabel('Notes',{exact:true}).fill('Browser QA only; not published.');
  await page.reload({waitUntil:'networkidle'});
  await page.getByLabel('Collection',{exact:true}).selectOption('sources');
  await page.getByRole('button',{name:/QA draft source/}).click();
  assert.equal(await page.getByLabel('Id',{exact:true}).inputValue(),'qa-draft-unpublished');
  await page.getByRole('button',{name:'Validate draft'}).click();
  assert.match(await page.getByRole('status').innerText(),/validated/);
  assert.match(await page.getByRole('link',{name:'Open GitHub edit / create file'}).getAttribute('href'),/\/new\/main\/research-app\/data\/sources/);
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Export validated JSON'}).click()]);
  assert.equal(download.suggestedFilename(),'qa-draft-unpublished.json');
  await page.getByRole('button',{name:'JSON',exact:true}).click();
  assert.equal(JSON.parse(await page.locator('#json-editor').inputValue()).id,'qa-draft-unpublished');
  for(const collection of ['entities','networks','locations','relationships','packages','groups']){
   await page.getByLabel('Collection',{exact:true}).selectOption(collection);
   await page.getByRole('button',{name:/^New (record|profile)$/}).click();
   await page.getByRole('button',{name:'Guided',exact:true}).click();
   assert(await page.getByLabel('Id',{exact:true}).first().isVisible());
  }
  assert((await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth))<=1,'Horizontal overflow');
  assert.deepEqual(errors,[]);
  console.log('PASS editor '+width+' x '+height+' - guided mission, CRUD templates, draft persistence, validation, download, GitHub destinations and no page errors');
  await page.close();
 }
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
