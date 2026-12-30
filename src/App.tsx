import { useEffect, useCallback, useState } from 'react'
import { initStore } from './store'
import { useStore } from './store'
import { normalizeBaseUrl } from './lib/api'
import { isNative } from './lib/platform'
import { usePullToRefresh } from './hooks/usePullToRefresh'
import { setStatusBarStyle, onNetworkChange, onAppStateChange } from './lib/native'
import { requestNotificationPermission } from './lib/native'
import { resumeInProgressTasks } from './store'
import { Title, Materials, Profile, EmptyGallery } from './components/StudioPages'
import Header, { Navigation } from './components/Header'
import CreatePanel from './components/CreatePanel'
import WorkspaceBar from './components/WorkspaceBar'
import TaskGrid from './components/TaskGrid'
import DetailModal from './components/DetailModal'
import Lightbox from './components/Lightbox'
import SettingsModal from './components/SettingsModal'
import FetchTaskModal from './components/FetchTaskModal'
import PhotoLibraryModal from './components/PhotoLibraryModal'
import StatsModal from './components/StatsModal'
import DbManageModal from './components/DbManageModal'
import MaskHelpModal from './components/MaskHelpModal'
import MaskEditor from './components/MaskEditor'
import ConfirmDialog from './components/ConfirmDialog'
import Toast from './components/Toast'
import UpdateBanner from './components/UpdateBanner'

export default function App() {
  useEffect(() => {
    const root=document.documentElement
    const viewport=window.visualViewport
    const height=()=>viewport?.height ?? window.innerHeight
    let baseline=height()
    let frame=0
    const update=(visible:boolean)=>{
      root.classList.toggle('ime-visible',visible)
      cancelAnimationFrame(frame)
      if(visible)frame=requestAnimationFrame(()=>{
        const el=document.activeElement
        if(el?.matches('#prompt,.negative input'))el.scrollIntoView({block:'center'})
      })
    }
    const show=()=>update(true)
    const hide=()=>update(false)
    const resize=()=>{
      if(!document.activeElement?.matches('textarea,input,[contenteditable=true]')){
        baseline=height()
        hide()
      }else if(baseline-height()>100)show()
      else if(!isNative())hide()
    }
    window.addEventListener('keyboardWillShow',show)
    window.addEventListener('keyboardDidShow',show)
    window.addEventListener('keyboardDidHide',hide)
    window.addEventListener('resize',resize)
    viewport?.addEventListener('resize',resize)
    return ()=>{
      window.removeEventListener('keyboardWillShow',show)
      window.removeEventListener('keyboardDidShow',show)
      window.removeEventListener('keyboardDidHide',hide)
      window.removeEventListener('resize',resize)
      viewport?.removeEventListener('resize',resize)
      hide()
    }
  },[])
  const setSettings = useStore((s) => s.setSettings)
  const showToast = useStore((s) => s.showToast)
  const [submitting, setSubmitting] = useState(false)
  const [tab, setTab] = useState(0)
  const go = (page: number) => {
    setTab(page)
    window.scrollTo(0, 0)
  }
  const create = () => go(0)
  const hasTasks = useStore(s => s.tasks.length > 0)
  const accent = useStore(s=>s.settings.accent)
  useEffect(()=>{document.documentElement.dataset.accent=accent || 'orange'},[accent])
  const darkMode = useStore((s) => s.darkMode)
  const refreshTasks = useCallback(async () => {
    await initStore()
    resumeInProgressTasks(true)
    showToast('已刷新', 'success')
  }, [showToast])
  const { pullDistance, refreshing, onTouchStart, onTouchMove, onTouchEnd } = usePullToRefresh(refreshTasks)
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode)
    if (isNative()) {
      const color = getComputedStyle(document.documentElement).getPropertyValue('--paper').trim()
      setStatusBarStyle(darkMode, color)
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', color)
    }
  }, [darkMode, accent])

  // 状态栏 + 网络监听 + 生命周期
  useEffect(() => {
    if (isNative()) {
      requestNotificationPermission()
    }
    const cleanupNet = onNetworkChange((connected) => {
      setOffline(!connected)
      if (!connected) showToast('网络已断开', 'error')
      else resumeInProgressTasks(true)
    })
    // APP 回到前台时恢复中断的任务
    const cleanupApp = onAppStateChange(({ isActive }) => {
      if (isActive) resumeInProgressTasks(true)
    })
    return () => { cleanupNet(); cleanupApp() }
  }, [])

  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search)
    const nextSettings: { baseUrl?: string; apiKey?: string } = {}

    const apiUrlParam = searchParams.get('apiUrl')
    if (apiUrlParam !== null) {
      nextSettings.baseUrl = normalizeBaseUrl(apiUrlParam.trim())
    }

    const apiKeyParam = searchParams.get('apiKey')
    if (apiKeyParam !== null) {
      nextSettings.apiKey = apiKeyParam.trim()
    }

    if (Object.keys(nextSettings).length > 0) {
      setSettings(nextSettings)

      searchParams.delete('apiUrl')
      searchParams.delete('apiKey')

      const nextSearch = searchParams.toString()
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`
      window.history.replaceState(null, '', nextUrl)
    }

    initStore().catch(() => {})
  }, [setSettings])

  return (
    <>
      <Header history={()=>go(1)}/>
      <UpdateBanner />
      {/* 离线提示 */}
      {offline && (
        <div className="fixed top-14 left-0 right-0 z-50 bg-red-500 text-white text-center py-1.5 text-xs font-medium" style={{ top: 'calc(3.5rem + var(--safe-top))' }}>
          网络已断开，部分功能不可用
        </div>
      )}
      {/* 下拉刷新指示器 */}
      {pullDistance > 0 && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-20 flex items-center justify-center transition-all duration-200"
          style={{ transform: `translateX(-50%) translateY(${pullDistance - 40}px)` }}>
          <div className={`w-8 h-8 rounded-full bg-white shadow-md flex items-center justify-center ${refreshing ? 'animate-spin' : ''}`}>
            <svg className="w-4 h-4 text-orange-500" fill="none" viewBox="0 0 24 24">
              <path stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d={refreshing
                  ? "M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                  : "M19 14l-7 7m0 0l-7-7m7 7V3"} />
            </svg>
          </div>
        </div>
      )}
      <main className={tab === 0 ? "studio create-home" : "studio"} key={tab}
        onTouchStart={tab === 1 ? onTouchStart : undefined}
        onTouchMove={tab === 1 ? onTouchMove : undefined}
        onTouchEnd={tab === 1 ? onTouchEnd : undefined}>
        {tab === 0 && <CreatePanel gallery={()=>go(1)} submitting={submitting} setSubmitting={setSubmitting}/>}
        {tab === 1 && <>
          <Title kicker="GALLERY" title="我的作品"/>
          {hasTasks ? <><WorkspaceBar/><TaskGrid/></> : <EmptyGallery create={create}/>}
        </>}
        {tab === 2 && <Materials create={create}/>}
        {tab === 3 && <Profile/>}
      </main>
      <Navigation tab={tab} go={go}/>
      <DetailModal onReuse={create}/>
      <PhotoLibraryModal onSelect={create}/>
      <Lightbox onEdit={create}/>
      <SettingsModal />
      <FetchTaskModal />

      <StatsModal />
      <MaskEditor />
      <MaskHelpModal />
      <DbManageModal />
      <ConfirmDialog />
      <Toast />
    </>
  )
}
