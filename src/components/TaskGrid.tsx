import { Heart, CheckCircle2, Circle } from 'lucide-react'
import { savePicture } from '../lib/studio'
import { useState, useMemo } from 'react'
import { useStore, favorites, removeTasks } from '../store'
import type { TaskRecord } from '../types'

function timeAgo(ts: number): string {
  const diff = Date.now() - ts
  const m = Math.floor(diff / 60000)
  if (m < 1) return '刚刚'
  if (m < 60) return `${m} 分钟前`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} 小时前`
  const d = Math.floor(h / 24)
  if (d < 30) return `${d} 天前`
  return new Date(ts).toLocaleDateString()
}

function TaskTile({ task, onClick }: { task: TaskRecord; onClick: () => void }) {
  const running = task.status === 'in_progress' || task.status === 'submitted'
  const failed = task.status === 'failed'
  const cover = task.outputUrls[0]
  const count = task.outputUrls.length || (task.params?.n || 1)

  return (
    <button
      onClick={onClick}
      className="work-tile group text-left rounded-2xl overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
      style={{ breakInside: 'avoid' }}
    >
      <div className={`relative bg-gray-100 dark:bg-gray-800 overflow-hidden ${cover ? "" : "aspect-square"}`}>
        {cover ? (
          <img
            src={cover}
            alt={task.prompt}
            loading="lazy"
            className="w-full h-auto object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : running ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-3">
            <div className="relative w-14 h-14">
              <svg className="w-14 h-14 text-gray-200 dark:text-gray-700" viewBox="0 0 100 100">
                <circle cx="50" cy="50" r="45" fill="none" stroke="currentColor" strokeWidth="6" />
              </svg>
              <svg className="absolute inset-0 w-14 h-14 text-orange-500 -rotate-90" viewBox="0 0 100 100">
                <circle
                  cx="50" cy="50" r="45" fill="none" stroke="currentColor" strokeWidth="6"
                  strokeDasharray={`${Math.max(task.progress || 0, 4) * 2.83} 283`} strokeLinecap="round"
                />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center text-[11px] font-semibold text-orange-600">
                {task.progress || 0}%
              </span>
            </div>
            <span className="text-[11px] text-gray-400">{task.status === 'submitted' ? '排队中…' : '生成中…'}</span>
          </div>
        ) : failed ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-4">
            <svg className="w-8 h-8 text-red-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="10" strokeWidth={1.5} />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="m15 9-6 6m0-6 6 6" />
            </svg>
            <span className="text-[10px] text-red-400 text-center line-clamp-2 leading-snug px-2">{task.error || '生成失败'}</span>
          </div>
        ) : null}

        {/* 角标 */}
        {cover && count > 1 && (
          <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded-lg bg-black/55 text-white text-[10px] font-medium backdrop-blur-sm">
            {count} 张
          </span>
        )}
        {failed && cover && (
          <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-lg bg-red-500/90 text-white text-[10px] font-medium">失败</span>
        )}
        {running && cover && (
          <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-lg bg-orange-500/90 text-white text-[10px] font-medium flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            生成中
          </span>
        )}
      </div>

      <div className="work-caption">
        <b className="truncate">{task.prompt || '参考图创作'}</b>
        {task.job && <small className="truncate">{task.provider} · {task.job.model}</small>}
        <small>{timeAgo(task.createdAt)} · {task.params?.resolution?.toUpperCase()} · {count} 张</small>
      </div>
    </button>
  )
}

export default function TaskGrid() {
  const tasks = useStore((s) => s.tasks)
  const searchQuery = useStore((s) => s.searchQuery)
  const filterStatus = useStore((s) => s.filterStatus)
  const activeFolderId = useStore((s) => s.activeFolderId)
  const folders = useStore((s) => s.folders)
  const setLightboxImageUrl = useStore((s) => s.setLightboxImageUrl)

  const [only,setOnly]=useState(false)
  const [selecting,select]=useState(false)
  const [ids,choose]=useState<string[]>([])
  const [saving,setSaving]=useState(false)
  const filteredTasks = useMemo(() => {
    let sorted = [...tasks].sort((a, b) => b.createdAt - a.createdAt)
    if (activeFolderId === '_ungrouped') {
      const ids = new Set(folders.flatMap((f) => f.taskIds))
      sorted = sorted.filter((t) => !ids.has(t.id))
    } else if (activeFolderId) {
      const folder = folders.find((f) => f.id === activeFolderId)
      if (folder) {
        const idSet = new Set(folder.taskIds)
        sorted = sorted.filter((t) => idSet.has(t.id))
      }
    }
    const q = searchQuery.trim().toLowerCase()
    return sorted.filter((t) => {
      if(only && !t.favorite)return false
      const okStatus = filterStatus === 'all' || t.status === filterStatus || (filterStatus === 'in_progress' && t.status === 'submitted')
      if (!okStatus) return false
      if (!q) return true
      const prompt = (t.prompt || '').toLowerCase()
      return prompt.includes(q) || JSON.stringify(t.params).toLowerCase().includes(q)
    })
  }, [tasks, searchQuery, filterStatus, activeFolderId, folders, only])

  const openTask = (task: TaskRecord) => {
    if (task.status === 'completed' && task.outputUrls.length > 0) {
      setLightboxImageUrl(task.outputUrls[0], task.outputUrls, task.id)
    } else {
      // 无图任务（进行中/失败）打开详情
      useStore.getState().setDetailTaskId(task.id)
    }
  }

  const visible=filteredTasks.filter(t=>ids.includes(t.id))
  const selected=visible.map(t=>t.id)
  const every=visible.every(t=>t.favorite)
  const state=useStore.getState()
  const finish=()=>{choose([]);select(false)}
  async function download(){
    setSaving(true)
    let done=0,failed=0
    try{
      for(const t of visible)for(const [i,url] of t.outputUrls.entries()){
        try { if(await savePicture(url,'huahai-'+t.id+'-'+(i+1)))done++;else failed++ }
        catch {failed++}
      }
      state.showToast('已处理 '+done+' 张，失败 '+failed+' 张',failed?'error':'success')
    }finally{setSaving(false)}
  }
  return <>
    <div className="gallery-tools">
      <button aria-pressed={!only} onClick={()=>{setOnly(false);choose([])}}>全部作品</button>
      <button aria-pressed={only} onClick={()=>{setOnly(true);choose([])}}>收藏</button>
      <button onClick={()=>selecting?finish():select(true)}>{selecting?'退出多选':'多选'}</button>
    </div>
    {selecting && <div className="bulk">
      <button onClick={()=>choose(selected.length===filteredTasks.length?[]:filteredTasks.map(t=>t.id))}>{selected.length===filteredTasks.length && selected.length?'取消全选':'全选'} · {selected.length}</button>
      <button disabled={!selected.length} onClick={()=>{void favorites(selected,!every);finish()}}>{selected.length && every?'取消收藏':'收藏所选'}</button>
      <button disabled={saving || !visible.some(t=>t.outputUrls.length)} onClick={download}>{saving?'保存中':'保存'}</button>
      <button disabled={!selected.length || saving} onClick={()=>state.setConfirmDialog({title:'删除所选作品',message:'确认删除当前筛选下的 '+selected.length+' 个任务及其图片？',action:()=>{removeTasks(selected);finish()}})}>删除</button>
    </div>}
    {!filteredTasks.length && <p className="version py-12">{only?'当前筛选下没有收藏':'没有匹配的作品'}</p>}
    <div className="masonry">
      {filteredTasks.map(task=><div key={task.id} className="tile-wrap">
        <TaskTile task={task} onClick={()=>selecting ? choose(ids.includes(task.id)?ids.filter(id=>id!==task.id):[...ids,task.id]) : openTask(task)}/>
        {selecting ? <span className="pin pointer-events-none">{ids.includes(task.id)?<CheckCircle2 size={20}/>:<Circle size={20}/>}</span> :
          <button className="pin" aria-label={task.favorite?'取消收藏':'收藏作品'} aria-pressed={!!task.favorite} onClick={()=>favorites([task.id],!task.favorite)}>
            <Heart size={18} fill={task.favorite?'currentColor':'none'}/>
          </button>}
      </div>)}
    </div>
  </>
}
