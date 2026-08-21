import { useMemo } from 'react'
import { useStore } from '../store'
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
      className="group text-left rounded-2xl overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
      style={{ breakInside: 'avoid' }}
    >
      <div className="relative bg-gray-100 dark:bg-gray-800 overflow-hidden aspect-square">
        {cover ? (
          <img
            src={cover}
            alt={task.prompt}
            loading="lazy"
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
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

      {/* meta 行 */}
      <div className="flex items-center gap-1.5 px-1 pt-1.5 pb-1 text-[10px] text-gray-400 dark:text-gray-500">
        <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${failed ? 'bg-red-400' : running ? 'bg-orange-400' : 'bg-emerald-400'}`} />
        <span className="truncate">{timeAgo(task.createdAt)}</span>
        {task.prompt && <span className="truncate opacity-60">{task.prompt}</span>}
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
      const okStatus = filterStatus === 'all' || t.status === filterStatus
      if (!okStatus) return false
      if (!q) return true
      const prompt = (t.prompt || '').toLowerCase()
      return prompt.includes(q) || JSON.stringify(t.params).toLowerCase().includes(q)
    })
  }, [tasks, searchQuery, filterStatus, activeFolderId, folders])

  const openTask = (task: TaskRecord) => {
    if (task.outputUrls.length > 0) {
      setLightboxImageUrl(task.outputUrls[0], task.outputUrls, task.id)
    } else {
      // 无图任务（进行中/失败）打开详情
      useStore.getState().setDetailTaskId(task.id)
    }
  }

  if (!filteredTasks.length) {
    return (
      <div className="py-20 text-center">
        <div className="w-16 h-16 mx-auto mb-4 rounded-3xl bg-gradient-to-br from-orange-50 to-rose-50 dark:from-gray-800 dark:to-gray-900 flex items-center justify-center">
          <svg className="w-8 h-8 text-orange-200 dark:text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
        </div>
        <p className="text-sm text-gray-400 dark:text-gray-500">
          {tasks.length === 0 ? '在这里，描述你的第一幅画' : '没有匹配的作品'}
        </p>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
      {filteredTasks.map((task) => (
        <TaskTile key={task.id} task={task} onClick={() => openTask(task)} />
      ))}
    </div>
  )
}
