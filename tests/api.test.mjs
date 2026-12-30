import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

const { outputFiles } = await build({
  entryPoints: ['src/lib/api.ts'], bundle: true, format: 'esm', write: false,
  define: { 'import.meta.env.DEV': 'false' },
})
const api = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))
const params = { size: 'auto', resolution: '1k', n: 1 }
const settings = { baseUrl: 'https://example.invalid', model: 'test', timeout: 1 }
globalThis.window = {}
for (const provider of ['pangyu', 'grsai']) {
  test(provider + ' does not replay a disconnected paid request', async t => {
    const send = t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('offline') })
    await assert.rejects(api.submitGenerationSync({...settings, provider}, 'test', params), /连接中断/)
    assert.equal(send.mock.callCount(), 1)
  })
}
test('OpenAI inline image', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({data:[{b64_json:'YWJj'}]}))
  const result = await api.submitGenerationSync({...settings, provider:'pangyu'}, 'test', params)
  assert.deepEqual(result.images, ['data:image/png;base64,YWJj'])
})
test('reject error pages and empty downloads', async t => {
  for (const response of [new Response('missing',{status:404}), new Response('<html>'), new Response(null)]) {
    const send = t.mock.method(globalThis, 'fetch', async () => response)
    await assert.rejects(api.fetchImageAsDataUrl('https://example.invalid/image'), /下载/)
    send.mock.restore()
  }
})

test('GRSAI retries status lookup without resubmitting', async t => {
  const calls = []
  t.mock.method(globalThis, 'setTimeout', (callback, ms) => {
    if (ms === 3000) queueMicrotask(callback)
  })
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push(init.method || 'GET')
    if (calls.length === 1) return Response.json({status:'running', id:'job-42'})
    assert.match(url, /result\?id=job-42$/)
    if (calls.length === 2) throw new TypeError('offline')
    return new Response(null, {status:401})
  })
  await assert.rejects(api.submitGenerationSync({...settings, provider:'grsai'}, 'test', params), /job-42.*401/)
  assert.deepEqual(calls, ['POST','GET','GET'])
})

test('OpenAI preserves order, MIME types and mask across multipart uploads', async t => {
  const first = 'data:image/png;base64,YQ=='
  const second = 'data:image/jpeg;base64,Yg=='
  const send = t.mock.method(globalThis, 'fetch', async () => Response.json({data:[{b64_json:'Yw=='}]}))
  for (const inputs of [[first,second],[first]]) {
    await api.submitGenerationSync({...settings,provider:'pangyu'},'test',params,inputs,first)
    const [url,init]=send.mock.calls.at(-1).arguments
    assert.match(url,/images\/edits$/)
    const files=init.body.getAll(inputs.length===1?'image':'image[]')
    assert.deepEqual(await Promise.all(files.map(f=>f.text())),inputs.length===1?['a']:['a','b'])
    assert.equal(await init.body.get('mask').text(),'a')
    if(inputs.length===2) assert.equal(files[1].type,'image/jpeg')
  }
})
test('GRSAI sends independent images and persists the task ID before polling',async t=>{
  const inputs=['data:image/png;base64,YQ==','data:image/jpeg;base64,Yg==']
  const saved=[]
  t.mock.method(globalThis,'setTimeout',(cb,ms)=>{if(ms===3000)queueMicrotask(cb)})
  const send=t.mock.method(globalThis,'fetch',async (url,init)=>{
    if(init.method==='POST'){
      assert.deepEqual(JSON.parse(init.body).images,inputs)
      return Response.json({id:'remote',status:'running'})
    }
    assert.deepEqual(saved,['remote'])
    return new Response(null,{status:403})
  })
  const track={save:async id=>{saved.push(id)}}
  await assert.rejects(api.submitGenerationSync({...settings,provider:'grsai'},'test',params,inputs,undefined,track),/403/)
  await assert.rejects(api.submitGenerationSync({...settings,provider:'grsai'},'test',params,inputs,undefined,{...track,id:'remote'}),/403/)
  assert.equal(send.mock.calls.filter(c=>c.arguments[1].method==='POST').length,1)
})

test('Banana 3 uses the long aspect ratio pixel table for compatible endpoints',async t=>{
  const send=t.mock.method(globalThis,'fetch',async()=>Response.json({data:[{b64_json:'YQ=='}]}))
  for(const [size,expected] of [['1:8','1408x11264'],['8:1','11264x1408'],['1:4','2048x8192'],['4:1','8192x2048']]){
    await api.submitGenerationSync({...settings,provider:'pangyu',model:'banana-3'},'test',{...params,size,resolution:'4k'})
    assert.equal(JSON.parse(send.mock.calls.at(-1).arguments[1].body).size,expected)
  }
})
