import {test} from 'node:test'
import assert from 'node:assert/strict'
import {REPO,selectUpdate} from '../src/lib/updates.ts'
function release(version,preview=true){
  const tag='v'+version+(preview?'-preview':'')
  const name=preview?'Huahai-Studio-'+version+'-preview.apk':'huahai-ai-image-'+version+'-android.apk'
  return {tag_name:tag,prerelease:preview,draft:false,assets:[{name,size:8000000,state:'uploaded',
    digest:'sha256:'+'a'.repeat(64),browser_download_url:'https://github.com/'+REPO+'/releases/download/'+tag+'/'+name}]}
}
test('Channels are separate, numerical versions are ordered, equal versions are skipped',()=>{
  const releases=[release('0.5.9'),release('0.6.0',false),release('0.5.10')]
  assert.equal(selectUpdate(releases,'0.5.1',true).version,'0.5.10')
  assert.equal(selectUpdate(releases,'0.5.1',false).version,'0.6.0')
  assert.equal(selectUpdate(releases,'0.5.10',true),null)
})
test('Reject drafts, missing digests, unrelated URLs and unfinished uploads',()=>{
  for(const patch of [{digest:''},{browser_download_url:'https://example.invalid/file'},{state:'new'},{size:0}]){
    const r=release('1.0.0')
    Object.assign(r.assets[0],patch)
    assert.equal(selectUpdate([r],'0.1.0',true),null)
  }
  assert.equal(selectUpdate([{...release('1.0.0'),draft:true}],'0.1.0',true),null)
})
