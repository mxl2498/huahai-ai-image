import { useRef } from 'react'
import { ArrowUpRight, ChartNoAxesColumn, ChevronRight, Cloud, Database, FolderOpen, ImagePlus, KeyRound, Moon, RefreshCcw, Sun } from 'lucide-react'
import { useStore, addImageFromFile, addLibraryImageToInput } from '../store'
import { APP_VERSION } from '../lib/version'
import { getProviderConfig } from '../types'
import Inspiration from './Inspiration'

export function Title({ kicker, title }: { kicker: string; title: string }) {
  return <div className="page-title"><small>{kicker}</small><h1>{title}</h1></div>
}

export function Materials({ create }: { create: () => void }) {
  const photos = useStore(s => s.photoLibrary).filter(p => p.expiresAt > Date.now())
  const open = useStore(s => s.setShowPhotoLibrary)
  const file = useRef<HTMLInputElement>(null)
  return <>
    <Title kicker="LIBRARY" title="素材库"/>
    <div className="sources">
      <button onClick={() => file.current?.click()}><ImagePlus/>本机图片<small>添加到创作区</small></button>
      <button onClick={() => open(true)}><Cloud/>云端图片库<small>管理上传 · {photos.length} 张可用</small></button>
    </div>
    <input hidden type="file" accept="image/*" multiple ref={file} onChange={async e => {
      const files = Array.from(e.target.files || [])
      e.target.value = ''
      try {
        for (const item of files) await addImageFromFile(item)
        if (files.length) create()
      } catch { useStore.getState().showToast('图片读取失败', 'error') }
    }}/>
    {!!photos.length && <div className="photo-strip">{photos.map(p => <button key={p.id} onClick={() => { addLibraryImageToInput(p); create() }}><img src={p.dataUrl} alt="用作参考图"/></button>)}</div>}
    <Inspiration all onPick={create}/>
  </>
}

export function Profile() {
  const settings = useStore(s => s.settings)
  const tasks = useStore(s => s.tasks)
  const dark = useStore(s => s.darkMode)
  const store = useStore.getState()
  const rows = [
    [KeyRound, '模型与供应商', () => store.setShowSettings(true)],
    [ChartNoAxesColumn, '用量统计', () => store.setShowStats(true)],
    [Database, '本地数据管理', () => store.setShowDbManage(true)],
    [RefreshCcw, '检查更新', () => window.dispatchEvent(new Event('studio-check-update'))],
    [RefreshCcw, '找回远程任务', () => store.setShowFetchModal(true)],
    [dark ? Sun : Moon, dark ? '切换浅色模式' : '切换深色模式', store.toggleDark],
  ] as const
  return <>
    <Title kicker="PREFERENCES" title="我的工作室"/>
    <button className="account" onClick={() => store.setShowSettings(true)}>
      <img src="/brand.jpg" alt="花海广告 HuaHai AD" className="float-right w-20 rounded-xl ml-3"/>
      <small>{settings.apiKey ? getProviderConfig(settings)?.label : '模型尚未连接'}</small>
      <strong>{settings.apiKey ? settings.model || '选择模型' : '配置生图服务'}</strong>
      <span>{tasks.length} 个任务　 /　 {tasks.reduce((n,t) => n+t.outputUrls.length,0)} 张图片</span>
    </button>
    <div className="menu">{rows.map(([Icon,label,action]) =>
      <button key={label} onClick={action}><Icon size={19}/>{label}<ChevronRight size={17}/></button>)}</div>
    <p className="version">花海 AI　v{APP_VERSION}</p>
  </>
}

export function EmptyGallery({ create }: { create: () => void }) {
  return <div className="empty-gallery"><FolderOpen size={46} strokeWidth={1.2}/><h2>还没有作品</h2>
    <p>生成的图片和任务进度会保存在这里</p>
    <button className="primary" onClick={create}>开始创作 <ArrowUpRight size={17}/></button>
  </div>
}
