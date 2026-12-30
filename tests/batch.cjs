const {chromium}=require('playwright-core'),fs=require('fs'),assert=require('node:assert/strict')
;(async()=>{
const b=await chromium.launch({channel:'chrome'})
try{
const p=await b.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:844}})
p.setDefaultTimeout(8000)
let active=0,peak=0,calls=0
await p.route('**/*',async r=>{
  const u=new URL(r.request().url())
  if(u.hostname==='local.test'){
    const file='dist'+(u.pathname==='/'?'/index.html':u.pathname)
    return fs.existsSync(file)?r.fulfill({path:file}):r.abort()
  }
  if(!u.pathname.endsWith('/generate'))return r.abort()
  const i=calls++
  peak=Math.max(peak,++active)
  await new Promise(ok=>setTimeout(ok,200))
  active--
  if(i===2)return r.fulfill({status:400,json:{message:'invalid size'}})
  return r.fulfill({json:{status:'succeeded',results:[{url:'https://local.test/print-'+i+'.svg'}]}})
})
await p.goto('https://local.test/?apiKey=mock-only')
await p.fill('#prompt','测试')
await p.setViewportSize({width:390,height:496})
await p.locator('nav').waitFor({state:'hidden'})
await p.setViewportSize({width:390,height:844})
await p.locator('nav').waitFor()
await p.evaluate(()=>window.dispatchEvent(new Event('keyboardWillShow')))
assert.equal(await p.locator('nav').isVisible(),false)
await p.evaluate(()=>window.dispatchEvent(new Event('keyboardDidHide')))
await p.locator('nav').waitFor()
await p.selectOption('[aria-label="张数"]','custom')
await p.fill('.count-dialog input','5')
await p.click('.count-dialog button[type=submit]')
await p.click('.generate')
await p.getByText('生成 5 张图片？').waitFor()
assert.equal(calls,0)
await p.getByText('确定',{exact:true}).last().click()
await p.waitForFunction(()=>document.querySelector('.stage-pages')?.innerText.includes('/ 4'))
assert.equal(calls,5)
assert.equal(peak,2)
assert.match(await p.locator('.latest').innerText(),/1 张失败/)
console.log('PASS custom 5, peak 2, one failure, four retained, keyboard hide/restore')
}finally{await b.close()}
})()
