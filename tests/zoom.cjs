const {chromium}=require('playwright-core'), fs=require('fs'), assert=require('assert')
;(async()=>{
const b=await chromium.launch({channel:'chrome'})
try{
for(const width of [360,390]){
const p=await b.newPage({isMobile:true,hasTouch:true,viewport:{width,height:width===320?640:844}})
p.setDefaultTimeout(3500)
const errors=[]
p.on('pageerror',e=>errors.push(e.message))
await p.route('**/*',r=>{
const u=new URL(r.request().url())
if(u.pathname.endsWith('/generate'))return r.fulfill({json:{status:'succeeded',results:[{url:'https://local.test/print-0.svg'}]}})
if(u.hostname!=='local.test')return r.abort()
const path='dist'+(u.pathname==='/'?'/index.html':u.pathname)
return fs.existsSync(path)?r.fulfill({path}):r.abort()
})
await p.goto('https://local.test/?apiKey=mock-only')
const cdp=await p.context().newCDPSession(p)
async function pinch(){
  const touch=(type,r)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:r?[{x:width/2-r,y:350,id:0},{x:width/2+r,y:350,id:1}]:[]})
  await touch('touchStart',30)
  for(let r=40;r<=130;r+=10)await touch('touchMove',r)
  await touch('touchEnd',0)
  await p.waitForTimeout(300)
  assert.equal(await p.evaluate(()=>visualViewport.scale),1)
}
const tab=i=>p.locator('nav button').nth(i).click()
await p.waitForSelector('#prompt')

await p.locator('.prints button').first().click()
await p.click('.generate')
await p.waitForSelector('.latest img')
await tab(1)
await p.waitForSelector('[role=status]',{state:'hidden',timeout:6000})
await pinch()
const nav=await p.locator('nav button').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().right))
assert.equal(nav.length,4)
assert(nav.every(x=>x<=width))
await p.click('.work-tile')
await p.waitForSelector('.viewer img')
await pinch()
const transform=await p.locator('.viewer img').evaluate(el=>el.style.transform)
assert(parseFloat(transform.split('scale(')[1])>1,transform)
console.log(width,'viewport 1, four tabs, photo',transform)
assert.deepEqual(errors,[])
}
}finally{await b.close()}
})()
