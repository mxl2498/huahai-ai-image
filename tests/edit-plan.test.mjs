import {test} from 'node:test'
import assert from 'node:assert/strict'
import {planEdit,editPrompt} from '../src/lib/editPlan.ts'

const source={id:'1',dataUrl:'original'}
const additional={id:'2',dataUrl:'product'}
for (const grsai of [true,false]) {
  test('Pair keeps the clean original first and additional references last, grsai='+grsai,()=>{
    const plan=planEdit([source,additional],'mask',grsai,{regionMode:'pair'})
    assert.deepEqual(plan.images.map(i=>[i.dataUrl,i.annotate]),[['original',false],['original',true],['product',false]])
    assert.equal(plan.mask,undefined)
    assert.equal(plan.lockOutside,false)
    const text=editPrompt(plan,'换成蓝色','水印',['保留标题'])
    for(const part of ['第一张图','第二张图','换成蓝色','水印','保留标题'])assert.ok(text.includes(part))
  })
}
test('Marked image only, with optional local lock',()=>{
  const plan=planEdit([source],'mask',false,{regionMode:'marked',lockOutside:true})
  assert.equal(plan.images.length,1)
  assert.ok(plan.images[0].annotate && plan.lockOutside)
  assert.equal(plan.mask,undefined)
})
test('Native mask is separate, legacy GRSAI mask is local',()=>{
  const native=planEdit([source],'mask',false,{regionMode:'mask'})
  assert.equal(native.mask,'mask')
  assert.equal(native.images[0].annotate,false)
  const local=planEdit([source],'mask',true)
  assert.ok(local.lockOutside && local.images[0].annotate)
  assert.equal(local.mask,undefined)
})
test('No annotation or edit instructions on ordinary input',()=>{
  const plan=planEdit([source],undefined,true)
  assert.equal(editPrompt(plan,'春天'),'春天')
  assert.equal(plan.images.length,1)
  assert.equal(plan.images[0].annotate,false)
})
