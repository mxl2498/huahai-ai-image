import { ArrowUpRight, Shuffle } from 'lucide-react'
import { useState } from 'react'
import { useStore } from '../store'

export const ideas = [
  ['山海日落', '风景插画', '海边的落日，橘红色太阳沉入远山，深靛色海面闪着细碎金光，两艘白帆船，复古旅行海报，丝网印刷颗粒'],
  ['花开有时', '花店海报', '珊瑚橙的虞美人花束迎风舒展，深绿色花梗，奶油白背景，花店开业海报，左上方留白排版'],
  ['夏日青柠', '产品摄影', '切开的青柠与一瓶透明气泡水，翠绿玻璃瓶，暖黄色背景，逆光水珠，清爽夏日商业摄影'],
  ['暮色群峰', '装饰画', '暮色中的雪山，靛蓝群峰层叠，淡紫色天空，一轮浅金月亮，极简装饰画，细腻纸张纹理'],
  ['蓝调花园', '包装设计', '蓝紫色花瓣与纤长墨绿枝叶，淡蓝色底，丝网印刷质感，香氛包装平面设计，中心留白'],
  ['蜜桃苏打', '饮品广告', '蜜桃色罐装汽水与鲜切柑橘，粉色背景，明亮日光投下硬朗阴影，夏季饮品广告摄影'],
]

export default function Inspiration({all = false, onPick}: {all?: boolean; onPick?: () => void}) {
  const [offset, setOffset] = useState(0)
  const insert = (text: string) => {
    const state = useStore.getState()
    const field = document.querySelector<HTMLTextAreaElement>('#prompt')
    const start = field?.selectionStart ?? state.prompt.length
    const end = field?.selectionEnd ?? start
    const value = (start ? '，' : '') + text
    state.setPrompt(state.prompt.slice(0,start) + value + state.prompt.slice(end))
    onPick?.()
    requestAnimationFrame(() => {
      const input = document.querySelector<HTMLTextAreaElement>('#prompt')
      input?.focus()
      input?.setSelectionRange(start+value.length,start+value.length)
    })
  }
  return <section className="ideas">
    <div className="section-label"><h2>{all ? '提示词模板' : '灵感画册'}</h2>
      {!all && <button onClick={() => setOffset(offset ? 0 : 3)}><Shuffle size={14}/>换一组</button>}
    </div>
    <div className="prints">{ideas.slice(offset,all ? 6 : offset+3).map(([title,type,text],i) =>
      <button key={title} onClick={() => insert(text)} aria-label={'使用'+title+'提示词'}>
        <div><img src={'/print-'+(offset+i)+'.svg'} alt=""/><ArrowUpRight size={20}/></div>
        <b>{title}</b><small>{type}</small>
      </button>)}</div>
  </section>
}
