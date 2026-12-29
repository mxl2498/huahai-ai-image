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
if(u.pathname.endsWith('/generate')){requests.push(r.request().postDataJSON());return r.fulfill({json:{status:'succeeded',results:[{url:'https://local.test/print-0.svg'},{url:'https://local.test/print-1.svg'}]}})}
if(u.hostname!=='local.test')return r.abort()
const path='dist'+(u.pathname==='/'?'/index.html':u.pathname)
return fs.existsSync(path)?r.fulfill({path}):r.abort()
})
await p.goto('https://local.test/?apiKey=mock-only')

await p.waitForSelector('#prompt')

await p.waitForSelector('.studio-head')
await p.evaluate(()=>document.documentElement.style.setProperty('--safe-area-inset-top','36px'))
assert.equal(await p.locator('.studio-head').evaluate(el=>getComputedStyle(el).paddingTop),'36px')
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
await p.click('.actions button:text("完成替换")')
await p.waitForSelector('.cut',{state:'detached'})
assert(await p.locator('.stage-image img').evaluate(i=>i.src.startsWith('data:image/png')))
await p.click('.stage-edit')
await p.click('.tools button:text("矩形")')
await p.waitForFunction(()=>document.querySelector('.cut canvas')?.width===256)
const rect=await p.locator('.cut canvas').boundingBox()
await p.mouse.move(rect.x+rect.width*.25,rect.y+rect.height*.25)
await p.mouse.down()
await p.mouse.move(rect.x+rect.width*.75,rect.y+rect.height*.75)
await p.mouse.up()
await p.click('.tools button:text("擦除")')
const erase=await p.locator('.cut canvas').boundingBox()
await p.mouse.move(erase.x+erase.width*.4,erase.y+erase.height*.5)
await p.mouse.down()
await p.mouse.move(erase.x+erase.width*.6,erase.y+erase.height*.5)
await p.mouse.up()
await p.click('.actions button:text("局部重绘")')
await p.waitForSelector('.cut',{state:'detached'})
assert.equal(await p.locator('.reference-strip img').count(),2)
const original=await p.locator('.stage-image img').first().getAttribute('src')
const mask=await p.locator('img[alt="蒙版"]').getAttribute('src')
assert.equal(requests.length,0)
await p.fill('#prompt','换成蓝色')
await p.click('.generate')
await p.waitForSelector('img[alt="生成结果"]',{timeout:10000})
assert.equal(requests[0].images.length,1)
assert(!('mask' in requests[0]))
assert(requests[0].prompt.includes('半透明红色') && requests[0].prompt.includes('换成蓝色'))
for (let index=0;index<2;index++){
if(index)await p.click('[aria-label="下一张"]')
const output=await p.locator('.stage-image img').first().getAttribute('src')
const stats=await p.evaluate(async ([original,mask,output])=>{
  async function pixels(url){
    const img=new Image()
    img.src=url
    await img.decode()
    const c=document.createElement('canvas')
    c.width=img.naturalWidth;c.height=img.naturalHeight
    const ctx=c.getContext('2d')
    ctx.drawImage(img,0,0)
    return ctx.getImageData(0,0,c.width,c.height)
  }
  const [a,m,b]=await Promise.all([original,mask,output].map(pixels))
  let outside=0,inside=0,leaks=0
  for(let i=0;i<a.data.length;i+=4){
    const differs=[0,1,2,3].some(k=>a.data[i+k]!==b.data[i+k])
    if(m.data[i+3]===255){outside++;if(differs)leaks++}
    if(m.data[i+3]===0 && differs)inside++
  }
  return {outside,inside,leaks,width:b.width,height:b.height,erased:m.data[(128*256+128)*4+3]===255}
},[original,mask,output])
console.log(stats)
assert(stats.outside>45000 && stats.inside>10000 && stats.leaks===0)
assert(stats.width===256 && stats.height===256 && stats.erased)
}
assert.deepEqual(errors,[])
console.log('PASS expanded prompt, selection, undo/redo, layer, composition')
}
}finally{await b.close()}
})()
