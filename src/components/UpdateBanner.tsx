import { useState, useEffect, useRef } from 'react'
import { checkForUpdate, APP_VERSION } from '../lib/version'
import type { UpdateInfo } from '../lib/updates'
import { isNative } from '../lib/platform'
import { Installer } from '../lib/native'
import { useStore } from '../store'

export default function UpdateBanner(){
  const [info,setInfo]=useState<UpdateInfo|null>(null)
  const [busy,setBusy]=useState(false)
  const dialog=useRef<HTMLDialogElement>(null)
  const toast=useStore(s=>s.showToast)
  useEffect(()=>{
    let live=true
    let pending:ReturnType<typeof checkForUpdate>|undefined
    async function check(manual=false){
      if(!isNative()){
        if(manual)window.open('https://github.com/mxl2498/huahai-ai-image/releases','_blank','noopener')
        return
      }
      try{
        if(manual)toast('正在检查更新…','info')
        pending ??= checkForUpdate()
        const update=await pending
        if(!live)return
        if(update && (manual || Date.now()>Number(localStorage.getItem('later:'+update.version))))setInfo(update)
        else if(manual)toast('当前渠道暂无可安装的更新','info')
      }catch(e){
        if(manual && live)toast(e instanceof Error?e.message:'检查失败，请稍后重试','error')
      }finally{pending=undefined}
    }
    const manual=()=>void check(true)
    window.addEventListener('studio-check-update',manual)
    void check()
    return ()=>{live=false;window.removeEventListener('studio-check-update',manual)}
  },[toast])
  useEffect(()=>{if(info)dialog.current?.showModal()},[info])
  if(!info)return null
  const later=()=>{
    localStorage.setItem('later:'+info.version,String(Date.now()+86400000))
    setInfo(null)
  }
  async function install(){
    if(!info||busy)return
    setBusy(true)
    try{
      await Installer.installApk(info)
      setInfo(null)
    }catch(e){
      setInfo(null)
      toast(e instanceof Error?e.message:'更新失败，请稍后重试','error')
    }finally{setBusy(false)}
  }
  return <dialog ref={dialog} className="count-dialog" onCancel={e=>{e.preventDefault();if(!busy)later()}}>
    <strong>发现新版本 v{info.version}</strong>
    <p>当前 v{APP_VERSION} · {(info.size/1048576).toFixed(1)} MB</p>
    {info.notes && <p className="whitespace-pre-wrap break-words max-h-44 overflow-auto">{info.notes}</p>}
    <div className="choices">
      <button disabled={busy} onClick={later}>明天提醒</button>
      <button type="submit" disabled={busy} onClick={install}>{busy?'下载校验中…':'立即更新'}</button>
    </div>
  </dialog>
}
