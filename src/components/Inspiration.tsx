import { useStore } from '../store'

const ideas = [
  ['花店开业', '宣传海报', '珊瑚橙色的郁金香花束，奶油色背景，阳光投下柔和花影，花店开业海报，上方留白用于排版'],
  ['青柠气泡水', '产品摄影', '透明玻璃杯盛着青柠气泡水，冰块与细密水珠，薄荷绿背景，逆光商业摄影，突出清透质感'],
  ['山间日出', '风景插画', '清晨的群山与湖泊，薄雾在松林间流动，一轮金色太阳，蓝紫色渐变，细腻的丝网印刷颗粒'],
]

export default function Inspiration() {
  const setPrompt = useStore(s => s.setPrompt)
  function insert(text: string) {
    const field = document.querySelector<HTMLTextAreaElement>('#prompt')
    if (!field) return
    const start = field.selectionStart
    const end = field.selectionEnd
    const value = (start ? '，' : '') + text
    setPrompt(field.value.slice(0, start) + value + field.value.slice(end))
    field.focus()
    requestAnimationFrame(() => field.setSelectionRange(start + value.length, start + value.length))
  }
  return <section className="pt-6">
    <div className="relative overflow-hidden rounded-3xl bg-[#ffebd9] text-[#50291f] px-5 py-9 sm:p-12">
      <svg aria-hidden="true" className="absolute right-0 top-0 h-full w-[47%]" viewBox="0 0 160 180" preserveAspectRatio="xMaxYMid slice">
        <defs>
          <linearGradient id="petal" x2="0.4" y2="1">
            <stop stopColor="#ffab51"/><stop offset=".6" stopColor="#fa5432"/><stop offset="1" stopColor="#c72b20"/>
          </linearGradient>
        </defs>
        <path d="M95 82 Q55 140 89 200" fill="none" stroke="#375941" strokeWidth="5"/>
        <path d="M78 182 Q25 179 9 126 Q73 132 78 182" fill="#739165"/>
        <path d="M76 180 Q107 116 165 126 Q138 180 76 180" fill="#335c4b"/>
        {Array.from({length: 9}, (_, i) => <ellipse key={i} cx="96" cy="37" rx="20" ry="42" transform={`rotate(${i * 40} 96 79)`} fill="url(#petal)"/>)}
        <circle cx="96" cy="79" r="19" fill="#702919"/>
        <circle cx="96" cy="79" r="12" fill="#ffcd56"/>
      </svg>
      <div className="relative">
        <p className="text-[10px] tracking-[.2em] font-bold mb-4">HUAHAI / STUDIO</p>
        <h1 className="text-2xl sm:text-3xl font-bold leading-snug">今天想画<br/>点什么？</h1>
      </div>
    </div>
    <h2 className="mt-7 mb-3 font-semibold">灵感速写 <span className="ml-2 text-xs font-normal text-gray-500 dark:text-gray-400">点击插入提示词</span></h2>
    <div className="grid grid-cols-1 gap-2.5">
      {ideas.map(([name, type, text], index) =>
        <button key={name} onClick={() => insert(text)} className="flex min-w-0 items-center gap-3 text-left rounded-2xl p-3 bg-white dark:bg-gray-900 hover:ring-1 ring-orange-400">
          <span className="w-10 h-10 rounded-xl shrink-0" style={{background: [
            'radial-gradient(circle at 65% 35%,#ffdc94 12%,#ff7048 14%,#db374c 50%,#ffb899 52%)',
            'repeating-radial-gradient(circle at 20% 90%,#f0f798 0 6px,#749f62 7px 11px)',
            'linear-gradient(150deg,#ffc686 39%,#958ccc 40% 60%,#464678 61%)',
          ][index]}}/>
          <span className="min-w-0 flex-1">
            <span className="text-sm font-semibold">{name}</span>
            <span className="ml-2 text-xs text-gray-500 dark:text-gray-400">{type}</span>
            <span className="block truncate text-xs text-gray-500 dark:text-gray-400 mt-1">{text}</span>
          </span>
          <span aria-hidden="true" className="text-xl text-orange-600 pr-1">↙</span>
        </button>)}
    </div>
  </section>
}

