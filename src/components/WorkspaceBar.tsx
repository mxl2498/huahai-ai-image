import { useRef, useEffect, useState, useMemo } from 'react'
import { useStore, clearFailedTasks } from '../store'

export default function WorkspaceBar() {
  const tasks = useStore((s) => s.tasks)
  const searchQuery = useStore((s) => s.searchQuery)
  const setSearchQuery = useStore((s) => s.setSearchQuery)
  const filterStatus = useStore((s) => s.filterStatus)
  const setFilterStatus = useStore((s) => s.setFilterStatus)
  const activeFolderId = useStore((s) => s.activeFolderId)
  const setActiveFolderId = useStore((s) => s.setActiveFolderId)
  const folders = useStore((s) => s.folders)
  const setShowFetchModal = useStore((s) => s.setShowFetchModal)
  const showToast = useStore((s) => s.showToast)

  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const waiting = tasks.filter(t => t.status === 'submitted').length
  const generating = tasks.filter(t => t.status === 'in_progress').length
  const todayCount = useMemo(() => {
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    return tasks.filter((t) => t.createdAt >= start.getTime()).length
  }, [tasks])

  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('touchstart', onClick as EventListener)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('touchstart', onClick as EventListener)
    }
  }, [open])

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 80)
  }, [open])

  const folderName = activeFolderId === '_ungrouped'
    ? '未分组'
    : activeFolderId
      ? folders.find((f) => f.id === activeFolderId)?.name || '文件夹'
      : null

  return (
    <div className="flex items-center justify-between mb-4">
      <div className="flex items-baseline gap-2 min-w-0">
        <h2 className="text-sm truncate font-semibold text-gray-700 dark:text-gray-200">
          {folderName || (searchQuery || filterStatus !== 'all' ? '已筛选' : '全部')}
        </h2>
        <span className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">
          {generating + waiting ? `${generating} 生成 · ${waiting} 排队` : `${tasks.length} 个任务 · 今日 ${todayCount}`}
        </span>
      </div>

      <div className="relative shrink-0" ref={ref}>
        <button
          onClick={() => setOpen((v) => !v)}
          className={`flex items-center gap-2 px-3 py-2.5 text-xs rounded-xl border border-gray-200 transition-colors ${
            open || searchQuery || filterStatus !== 'all' || activeFolderId
              ? 'text-orange-500 bg-orange-50 dark:bg-gray-800'
              : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'
          }`}
          title="筛选与搜索"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 4.5h18l-7 8.5v6l-4 2v-8L3 4.5z" />
          </svg>搜索与筛选
        </button>

        {open && (
          <div className="absolute right-0 top-full mt-2 w-64 bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-xl p-3 animate-dropdown-down z-50">
            {/* 搜索 */}
            <div className="relative mb-3">
              <input
                ref={inputRef}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜索提示词…"
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs outline-none focus:border-orange-400"
              />
              <svg className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>

            {/* 状态筛选 */}
            <div className="flex flex-wrap gap-1.5 mb-3">
              {([
                ['all', '全部'],
                ['completed', '已完成'],
                ['in_progress', '进行中'],
                ['failed', '失败'],
              ] as const).map(([val, label]) => (
                <button
                  key={val}
                  onClick={() => setFilterStatus(val)}
                  className={`px-2.5 py-1 rounded-full text-[11px] transition-colors ${
                    filterStatus === val
                      ? 'bg-gradient-to-r from-orange-500 to-red-500 text-white'
                      : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* 文件夹 */}
            <div className="mb-2">
              <div className="text-[10px] text-gray-400 mb-1.5 px-1">文件夹</div>
              <div className="max-h-36 overflow-y-auto">
                <button
                  onClick={() => setActiveFolderId(null)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs transition-colors ${!activeFolderId ? 'text-orange-600 font-medium bg-orange-50 dark:bg-gray-800' : 'text-gray-600 dark:text-gray-300'}`}
                >
                  所有图片
                </button>
                <button
                  onClick={() => setActiveFolderId('_ungrouped')}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs transition-colors ${activeFolderId === '_ungrouped' ? 'text-orange-600 font-medium bg-orange-50 dark:bg-gray-800' : 'text-gray-600 dark:text-gray-300'}`}
                >
                  未分组
                </button>
                {folders.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setActiveFolderId(f.id)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs transition-colors ${activeFolderId === f.id ? 'text-orange-600 font-medium bg-orange-50 dark:bg-gray-800' : 'text-gray-600 dark:text-gray-300'}`}
                  >
                    {f.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-gray-100 dark:border-gray-800 pt-2 space-y-0.5">
              <button
                onClick={() => { setOpen(false); setShowFetchModal(true) }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
              >
                拉取远程任务（task_id）
              </button>
              <button
                onClick={async () => {
                  setOpen(false)
                  const n = await clearFailedTasks()
                  showToast(n > 0 ? `已清理 ${n} 条失败记录` : '没有失败记录', n > 0 ? 'success' : 'info')
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-red-500 hover:bg-red-50 dark:hover:bg-gray-800 transition-colors"
              >
                清理失败记录
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
