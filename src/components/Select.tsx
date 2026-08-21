import { useState, useRef, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'

interface Option {
  label: string
  value: string | number
}

interface SelectProps {
  value: string | number
  onChange: (value: any) => void
  options: Option[]
  disabled?: boolean
  className?: string
}

/**
 * 自定义下拉选择器
 * 下拉列表通过 Portal 渲染到 body，避免被 overflow 容器裁剪遮挡
 */
export default function Select({ value, onChange, options, disabled, className }: SelectProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [pos, setPos] = useState<{ top: number; left: number; width: number; up: boolean } | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const selectedOption = options.find((o) => o.value === value)

  const computePos = useCallback(() => {
    const el = triggerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const menuHeight = Math.min(options.length * 38 + 16, 260)
    const up = rect.bottom + menuHeight > window.innerHeight - 12 && rect.top - menuHeight > 12
    setPos({
      top: up ? rect.top - 8 : rect.bottom + 6,
      left: rect.left,
      width: rect.width,
      up,
    })
  }, [options.length])

  const handleToggle = useCallback(
    (e: React.MouseEvent) => {
      if (disabled) return
      e.stopPropagation()
      if (isOpen) {
        setIsOpen(false)
      } else {
        computePos()
        setIsOpen(true)
      }
    },
    [disabled, isOpen, computePos],
  )

  // 外部点击关闭；滚动/缩放时重新计算位置（跟随触发器，不关闭）
  // 注意：菜单经 Portal 渲染在 body，需同时判断菜单自身，否则点选项会先触发关闭
  useEffect(() => {
    if (!isOpen) return
    const isInside = (target: EventTarget | null) =>
      (containerRef.current && containerRef.current.contains(target as Node)) ||
      (menuRef.current && menuRef.current.contains(target as Node))
    const onMousedown = (e: MouseEvent) => {
      if (!isInside(e.target)) setIsOpen(false)
    }
    const onTouchStart = (e: TouchEvent) => {
      if (!isInside(e.target)) setIsOpen(false)
    }
    let raf = 0
    const onScroll = () => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        computePos()
      })
    }
    const onResize = () => computePos()
    document.addEventListener('mousedown', onMousedown)
    document.addEventListener('touchstart', onTouchStart)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('mousedown', onMousedown)
      document.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [isOpen, computePos])

  const menu = isOpen && pos && createPortal(
    <div
      ref={menuRef}
      className="fixed z-[9999] bg-white/97 dark:bg-gray-900/97 backdrop-blur-xl border border-gray-200/70 dark:border-gray-700 rounded-xl shadow-[0_10px_40px_rgba(0,0,0,0.18)] overflow-hidden py-1 ring-1 ring-black/5 animate-dropdown-down"
      style={{
        top: pos.up ? undefined : pos.top,
        bottom: pos.up ? window.innerHeight - pos.top : undefined,
        left: pos.left,
        width: pos.width,
        maxHeight: 260,
        overflowY: 'auto',
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {options.map((option) => (
        <div
          key={option.value}
          onClick={() => {
            onChange(option.value)
            setIsOpen(false)
          }}
          className={`px-3 py-2 text-xs cursor-pointer transition-colors ${
            option.value === value
              ? 'bg-orange-50 dark:bg-gray-800 text-orange-600 font-medium'
              : 'text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800'
          }`}
        >
          {option.label}
        </div>
      ))}
    </div>,
    document.body,
  )

  return (
    <div ref={containerRef} className="relative w-full">
      <div
        ref={triggerRef}
        onClick={handleToggle}
        className={`flex items-center justify-between gap-1 w-full cursor-pointer select-none ${className ?? ''} ${
          disabled ? '!opacity-50 !cursor-not-allowed !bg-gray-100/50' : ''
        }`}
      >
        <span className="truncate">{selectedOption?.label ?? value}</span>
        <svg
          className={`w-3.5 h-3.5 flex-shrink-0 text-gray-400 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </div>
      {menu}
    </div>
  )
}
