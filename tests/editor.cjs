const {chromium}=require('playwright-core'), fs=require('fs'), assert=require('assert')
;(async()=>{
const b=await chromium.launch({channel:'chrome'})
try{
for(const width of [390]){
const p=await b.newPage({isMobile:true,hasTouch:true,viewport:{width,height:width===320?640:844}})
p.setDefaultTimeout(3500)
const errors=[],requests=[]
p.on('pageerror',e=>errors.push(e.message))
await p.route('**/*',r=>{
const u=new URL(r.request().url())
if(u.pathname.endsWith('/generate')){requests.push(r.request().postDataJSON());return r.fulfill({json:{status:'succeeded',results:[{url:'https://local.test/print-0.svg'}]}})}
if(u.hostname!=='local.test')return r.abort()
const path='dist'+(u.pathname==='/'?'/index.html':u.pathname)
return fs.existsSync(path)?r.fulfill({path}):r.abort()
})
await p.goto('https://local.test/?apiKey=mock-only')

await p.waitForSelector('#prompt')

await p.click('[aria-label="展开描述"]')
await p.fill('.full-prompt textarea','春日海报')
await p.click('.full-prompt button')
assert.equal(await p.inputValue('#prompt'),'春日海报')
await p.click('.composer-tools button:nth-child(2)')
await p.fill('.negative input','水印')
await p.selectOption('[aria-label="张数"]','2')
await p.setInputFiles('.composer input[type=file]','public/logo.png')
await p.click('.stage-edit')
await p.click('.tools button:text("矩形")')
await p.waitForFunction(()=>document.querySelector('.cut canvas')?.width!==300)
const box=await p.locator('.cut canvas').boundingBox()
await p.mouse.move(box.x+box.width*.2,box.y+box.height*.2)
await p.mouse.down()
await p.mouse.move(box.x+box.width*.8,box.y+box.height*.8)
await p.mouse.up()
await p.click('.cut button:text("撤销")')
await p.click('.cut button:text("重做")')
await p.setInputFiles('.cut-panel input[type=file]','public/brand.jpg')
await p.click('.cut button:text("透明度")')
await p.locator('.cut input[type=range]').press('ArrowLeft')
if(process.env.STUDIO_SHOTS)await p.screenshot({path:'../editor04.png'})
await p.click('.actions button:text("合成作参考")')
await p.waitForSelector('.cut',{state:'detached'})
assert(await p.locator('.stage-image img').evaluate(i=>i.src.startsWith('data:image/png')))
assert.deepEqual(errors,[])
console.log('PASS expanded prompt, selection, undo/redo, layer, composition')
}
}finally{await b.close()}
})()
