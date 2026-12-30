// Run after npm run build, with Chrome installed. All HTTP requests are intercepted.
const {chromium}=require('playwright-core'),fs=require('fs'),assert=require('node:assert/strict')
;(async()=>{
const browser=await chromium.launch({channel:'chrome'})
try {
const page=await browser.newPage({viewport:{width:390,height:844}})
page.setDefaultTimeout(7500)
const posts=[],errors=[],queries=[]
let releaseResults
const initialResults=new Promise(r=>releaseResults=r)
let resolve
const gate=new Promise(r=>resolve=r)
page.on('pageerror',e=>errors.push(e.message))
await page.route('**/*',async r=>{
 const u=new URL(r.request().url())
 if(u.hostname==='local.test'){
 const path='dist'+(u.pathname==='/'?'/index.html':u.pathname)
 return fs.existsSync(path)?r.fulfill({path}):r.abort()
 }
 if(u.pathname.endsWith('/generate')){
 const body=r.request().postDataJSON()
 posts.push(body)
 if(body.prompt==='blocked')await gate
 if(body.prompt==='401')return r.fulfill({status:401,json:{}})
 return r.fulfill({json:{status:'running',id:body.prompt}})
 }
 if(u.pathname.endsWith('/result')){
 await initialResults
 queries.push(u.searchParams.get('id'))
 return r.fulfill({json:{status:'succeeded',results:[{url:'https://local.test/print-0.svg'}]}})
 }
 return r.abort()
})
const tasks=()=>page.evaluate(()=>new Promise((ok,no)=>{
 const db=indexedDB.open('huahai-ai-image-store')
 db.onsuccess=()=>{const tx=db.result.transaction('cache'); const req=tx.objectStore('cache').get('tasks')
 req.onsuccess=()=>{ok(req.result||[]);db.result.close()}}
 db.onerror=no
}))
const wait=async pred=>{for(let i=0;i<120;i++){const t=await tasks();if(pred(t))return t;await page.waitForTimeout(100)}throw Error(JSON.stringify((await tasks()).map(t=>[t.prompt,t.status,t.error])))}
const send=async text=>{await page.fill('#prompt',text);await page.click('.generate');await wait(ts=>ts.some(t=>t.prompt===text))}
await page.goto('https://local.test/?apiKey=mock-only')
await page.click('.model')
await page.selectOption('select:has(option[value=pangyu])','pangyu')
await page.getByText('配置此供应商',{exact:true}).waitFor()
await page.selectOption('select:has(option[value=pangyu])','grsai')
await page.fill('[aria-label="模型名称"]','studio-test')
await page.getByText('使用此模型',{exact:true}).click()
await send('first');await send('second');await send('third')
const initial=await wait(ts=>ts.filter(t=>t.remoteTaskId).length===2)
assert.equal(initial[0].status,'submitted')
assert.deepEqual(posts.map(t=>t.prompt),['first','second'])
assert(posts.every(t=>t.model==='studio-test'))
assert(!JSON.stringify(initial).includes('mock-only'))
await page.reload()
releaseResults()
await wait(ts=>ts.filter(t=>t.status==='completed').length===3)
assert.deepEqual(posts.map(t=>t.prompt),['first','second','third'])
assert.deepEqual([...new Set(queries)].sort(),['first','second','third'])
await send('401')
await wait(ts=>ts.some(t=>t.error?.includes('密钥无效')))
await send('blocked')
await wait(ts=>ts.some(t=>t.prompt==='blocked'&&t.status==='in_progress'))
await page.reload()
resolve()
await wait(ts=>ts.some(t=>t.prompt==='blocked'&&t.uncertain))
assert.equal(posts.filter(t=>t.prompt==='blocked').length,1)
assert.deepEqual(errors,[])
console.log('PASS provider switch, saved model, credential isolation, FIFO concurrency, restart, no replay, Chinese HTTP 401')
}finally{await browser.close()}
})()
