export const REPO = 'mxl2498/huahai-ai-image'
export interface UpdateInfo {
  version:string
  url:string
  digest:string
  size:number
  notes:string
}
interface Release {
  tag_name:string
  draft:boolean
  prerelease:boolean
  body?:string
  assets?:{name:string;browser_download_url:string;digest?:string;size:number;state:string}[]
}

function newer(a:string,b:string){
  const parts=b.split('.').map(Number)
  for(const [i,n] of a.split('.').map(Number).entries()){
    if(n!==parts[i])return n>parts[i]
  }
  return false
}

export function selectUpdate(releases:Release[],current:string,preview:boolean){
  let best:UpdateInfo|null=null
  for(const r of releases){
    const match=(preview?/^v(\d+\.\d+\.\d+)-preview$/:/^v(\d+\.\d+\.\d+)$/).exec(r.tag_name)
    if(!match || r.draft || r.prerelease!==preview || !newer(match[1],best?.version || current))continue
    const version=match[1]
    const name=preview?'Huahai-Studio-'+version+'-preview.apk':'huahai-ai-image-'+version+'-android.apk'
    const url='https://github.com/'+REPO+'/releases/download/'+r.tag_name+'/'+name
    const asset=r.assets?.find(a=>a.name===name && a.browser_download_url===url && a.state==='uploaded')
    if(!asset?.digest || !/^sha256:[a-f0-9]{64}$/.test(asset.digest) || !(asset.size>0 && asset.size<=150*1024*1024))continue
    best={version,url,digest:asset.digest.slice(7),size:asset.size,notes:(r.body||'').split('**Full Changelog**')[0].trim().slice(0,600)}
  }
  return best
}
