import pkg from '../../package.json'
import { App } from '@capacitor/app'
import { REPO,selectUpdate } from './updates'
export const APP_VERSION:string=pkg.version

export async function checkForUpdate(){
  const {id}=await App.getInfo()
  const preview=id==='com.huahai.aigen.preview'
  if(!preview && id!=='com.huahai.aigen')throw Error('无法识别安装渠道')
  const res=await fetch('https://api.github.com/repos/'+REPO+'/releases'+(preview?'?per_page=50':'/latest'),{
    cache:'no-store',headers:{Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(15000)
  })
  if(!res.ok)throw Error('GitHub 请求失败（'+res.status+'）')
  const data=await res.json()
  return selectUpdate(preview?data:[data],APP_VERSION,preview)
}
