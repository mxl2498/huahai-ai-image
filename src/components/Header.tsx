import { History, Settings, Aperture, Images, Layers3, CircleUserRound, Moon, Sun } from 'lucide-react'
import { useStore } from '../store'


const tabs = [
  ['创作', Aperture], ['作品', Images], ['素材', Layers3], ['我的', CircleUserRound],
] as const

export function Navigation({ tab, go }: { tab: number; go: (tab: number) => void }) {
  const active = useStore(s => s.tasks.filter(t => ['submitted','in_progress'].includes(t.status)).length)
  return <nav aria-label="主导航"><div className="nav-inner">
    {tabs.map(([label, Icon], i) => <button key={label} aria-current={i === tab ? 'page' : undefined} onClick={() => go(i)}>
      <Icon size={22} strokeWidth={i === tab ? 2.2 : 1.65}/>{label}
      {i === 1 && !!active && <sup>{active}</sup>}
    </button>)}
  </div></nav>
}

export default function Header({history}:{history:()=>void}) {
  const dark = useStore(s => s.darkMode)
  const toggle = useStore(s => s.toggleDark)
  return <><header className="studio-head"><div>
    <strong><img src="/logo.png" alt="花海广告 HuaHai AD"/>花海 <small>AI Studio</small></strong>
    <button className="history-link" aria-label="历史" title="历史" onClick={history}><History size={16}/>历史</button>
    <button className="theme" aria-label="工作室设置" onClick={()=>useStore.getState().setShowSettings(true)}><Settings size={18}/></button>
    <button className="theme"  aria-label={dark ? '浅色模式' : '深色模式'} onClick={toggle}>{dark ? <Sun size={19}/> : <Moon size={19}/>}</button>
  </div></header></>
}
