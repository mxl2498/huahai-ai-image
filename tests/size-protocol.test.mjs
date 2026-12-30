import {test} from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {existsSync} from 'node:fs'

// Resolve the app's extensionless TypeScript imports directly in Node, without a bundle.
registerHooks({resolve(specifier,context,next){
  if(specifier.startsWith('.') && context.parentURL && existsSync(new URL(specifier+'.ts',context.parentURL)))
    return next(specifier+'.ts',context)
  return next(specifier,context)
}})
const {matchPrint,requestPixels,compatibleParams,sizeError}=await import('../src/lib/size.ts')
const {DEFAULT_SETTINGS,DEFAULT_PARAMS,getImageCapabilities}=await import('../src/types.ts')
const {submitGenerationSync,fetchModels,submitGeneration}=await import('../src/lib/api.ts')
const {explainError}=await import('../src/lib/errors.ts')
const open={...DEFAULT_SETTINGS,provider:'pangyu',baseUrl:'https://example.invalid'}
const banana={...DEFAULT_SETTINGS,baseUrl:open.baseUrl,model:'nano-banana-3'}
const native={...banana,provider:'native',customProviders:[{key:'native',apiStyle:'gemini',isAsync:false}]}
const spec={width:350,height:80,dpi:72}
globalThis.window={}
test('Print match, decimal centimetres, portrait and pixel bounds',()=>{
  assert.deepEqual(matchPrint(banana,spec,'4k'),{ratio:'35:8',size:'4:1',request:'4:1',approximate:true})
  assert.equal(matchPrint(banana,{...spec,width:80,height:350},'4k').size,'1:4')
  assert.equal(matchPrint(open,{...spec,width:21,height:29.7},'2k').ratio,'70:99')
  assert.equal(matchPrint(open,spec,'4k').size,'3:1')
  assert.equal(sizeError(open,'3:1','1k'),'')
  assert.equal(requestPixels(open,'2.5:1','2k'),'2000x800')
  for(const s of ['0:1','2:0','1:9','1200x628','3840x3840','4096x1024','128x128'])assert.ok(sizeError(open,s,'2k'),s)
  assert.equal(sizeError(open,'1920x1088','2k'),'')
  assert.equal(sizeError(open,'7:3','1k'),'')
  assert.equal(sizeError(banana,'7:3','1k')!=='',true)
})
test('Switching provider removes invalid values or rematches a print order',()=>{
  for(const size of ['7:3','1200x640'])assert.equal(compatibleParams(native,{...DEFAULT_PARAMS,size}).size,'auto')
  assert.equal(compatibleParams(open,{...DEFAULT_PARAMS,size:'8:1'}).size,'auto')
  const p=compatibleParams(native,{...DEFAULT_PARAMS,print:spec,n:4})
  assert.equal(p.size,'4:1');assert.equal(p.print,spec);assert.equal(p.n,1)
  assert.deepEqual(getImageCapabilities({...native,model:'gemini-2.5-flash-image'}).resolutions,['1k'])
})
test('Gemini native sends original and annotation in order, returns image only',async t=>{
  const send=t.mock.method(globalThis,'fetch',async()=>Response.json({candidates:[{content:{parts:[
    {thought:true,inlineData:{data:'hidden'}},{inlineData:{mimeType:'image/jpeg',data:'YQ=='}}]}}]}))
  const out=await submitGenerationSync(native,'test',{...DEFAULT_PARAMS,size:'8:1',resolution:'4k'},['data:image/png;base64,YQ==','data:image/png;base64,Yg=='])
  assert.deepEqual(out.images,['data:image/jpeg;base64,YQ=='])
  const [url,init]=send.mock.calls[0].arguments
  assert.equal(url,open.baseUrl+'/v1beta/models/nano-banana-3:generateContent')
  const body=JSON.parse(init.body)
  assert.deepEqual(body.generationConfig.imageConfig,{aspectRatio:'8:1',imageSize:'4K'})
  assert.deepEqual(body.contents[0].parts.slice(0,2).map(p=>p.inlineData.data),['YQ==','Yg=='])
  await assert.rejects(submitGenerationSync(native,'test',{...DEFAULT_PARAMS,size:'1200x628'}))
  assert.equal(send.mock.callCount(),1)
})
test('GRSAI models, auto and vertical Banana 3 requests',async t=>{
  const send=t.mock.method(globalThis,'fetch',async url=>url.endsWith('/models')?Response.json({data:[{id:banana.model}]}):Response.json({status:'failed',error:'mock'}))
  assert.deepEqual((await fetchModels(banana)).raw,[banana.model])
  for(const size of ['auto','1:8']){
    await assert.rejects(submitGenerationSync(banana,'test',{...DEFAULT_PARAMS,size,resolution:'2k'}),/mock/)
    const body=JSON.parse(send.mock.calls.at(-1).arguments[1].body)
    assert.equal(body.aspectRatio,size);assert.equal(body.imageSize,'2K')
  }
})
test('Gemini model listing uses native auth and version exactly once',async t=>{
  const send=t.mock.method(globalThis,'fetch',async()=>Response.json({models:[{name:'models/image'}]}))
  assert.deepEqual((await fetchModels({...native,baseUrl:open.baseUrl+'/v1beta',apiKey:'mock'})).raw,['image'])
  const [url,init]=send.mock.calls[0].arguments
  assert.equal(url,open.baseUrl+'/v1beta/models?pageSize=100')
  assert.equal(init.headers['x-goog-api-key'],'mock')
})
test('OpenAI sync and task endpoints encode pixels and reject bad input before POST',async t=>{
  const send=t.mock.method(globalThis,'fetch',async()=>Response.json({data:[{b64_json:'YQ==',task_id:'mock',status:'submitted'}]}))
  const params={...DEFAULT_PARAMS,size:'7:3',resolution:'2k'}
  await submitGenerationSync(open,'test',params)
  await submitGeneration(open,'test',params,[])
  for(const c of send.mock.calls)assert.equal(JSON.parse(c.arguments[1].body).size,requestPixels(open,'7:3','2k'))
  await assert.rejects(submitGenerationSync(open,'test',{...params,size:'1200x628'}))
  assert.equal(send.mock.callCount(),2)
  assert.match(explainError(Error('HTTP 400 aspect_ratio invalid')),/比例/)
  assert.match(explainError(Error('HTTP 400 invalid size')),/尺寸/)
})
