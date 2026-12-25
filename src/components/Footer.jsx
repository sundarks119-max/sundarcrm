import { useEffect, useState } from 'react'

const MESSAGES = [
  'Tap me for a surprise 🎉',
  'Ungal Anbu Thambi Vinoth is watching your profit 👀',
  'Profit ah? Vinoth already calculated it 😎',
  'Made with love and lots of chai ☕',
  'No bugs here... maybe one 🐛',
  'Work pannunga boss, Vinoth paathukkuran 💪',
  'RTO office slow, but this app is fast 🚀',
  'Licence kedaikum, aana Vinoth ku treat venum 😂',
]
const EMOJIS = ['🎉', '💰', '😎', '🚀', '⭐', '🔥', '😂', '🥳', '🪪', '🛵', '❤️']

export default function Footer() {
  const [i, setI] = useState(0)
  const [clicks, setClicks] = useState(0)
  const [crazy, setCrazy] = useState(false)
  const [bursts, setBursts] = useState([])

  // Change the funny message every few seconds
  useEffect(() => {
    const t = setInterval(() => setI((n) => (n + 1) % MESSAGES.length), 3500)
    return () => clearInterval(t)
  }, [])

  const spawn = (count, spread) => {
    const id = Date.now() + Math.random()
    const items = Array.from({ length: count }, (_, k) => ({
      k,
      e: EMOJIS[Math.floor(Math.random() * EMOJIS.length)],
      dx: Math.round((Math.random() - 0.5) * spread),
      delay: Math.round(Math.random() * 300),
    }))
    setBursts((b) => [...b, { id, items }])
    setTimeout(() => setBursts((b) => b.filter((x) => x.id !== id)), 2200)
  }

  const pop = () => {
    const n = clicks + 1
    setClicks(n)
    setI((x) => (x + 1) % MESSAGES.length)
    if (n % 5 === 0) {
      // Easter egg on every 5th click
      setCrazy(true)
      spawn(28, 520)
      setTimeout(() => setCrazy(false), 1500)
    } else {
      spawn(10, 240)
    }
  }

  return (
    <footer className="relative mt-12 pt-6 pb-4 border-t border-slate-200 select-none overflow-hidden">
      <style>{`
        @keyframes ft-float { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-8px) } }
        @keyframes ft-wave { 0%,100% { transform: rotate(0) } 20% { transform: rotate(18deg) } 40% { transform: rotate(-12deg) } 60% { transform: rotate(18deg) } 80% { transform: rotate(-8deg) } }
        @keyframes ft-shine { 0% { background-position: 0% 50% } 100% { background-position: 200% 50% } }
        @keyframes ft-fade { 0% { opacity: 0; transform: translateY(6px) } 100% { opacity: 1; transform: translateY(0) } }
        @keyframes ft-rise { 0% { opacity: 1; transform: translate(0,0) scale(.6) rotate(0) } 100% { opacity: 0; transform: translate(var(--dx), -180px) scale(1.5) rotate(360deg) } }
        @keyframes ft-drive { 0% { transform: translateX(0) } 100% { transform: translateX(calc(-100vw - 80px)) } }
        @keyframes ft-bounce { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-3px) } }
        @keyframes ft-beat { 0%,100% { transform: scale(1) } 25% { transform: scale(1.35) } 50% { transform: scale(1) } 75% { transform: scale(1.2) } }
        @keyframes ft-shake { 0%,100% { transform: rotate(0) scale(1) } 15% { transform: rotate(-8deg) scale(1.08) } 30% { transform: rotate(8deg) scale(1.08) } 45% { transform: rotate(-6deg) scale(1.05) } 60% { transform: rotate(6deg) scale(1.05) } 75% { transform: rotate(-3deg) } }
        @keyframes ft-spin { to { transform: rotate(360deg) } }
        .ft-float { animation: ft-float 3s ease-in-out infinite }
        .ft-wave { display: inline-block; transform-origin: 70% 70%; animation: ft-wave 2.2s ease-in-out infinite }
        .ft-shine { background: linear-gradient(90deg,#2563eb,#7c3aed,#db2777,#f59e0b,#16a34a,#2563eb); background-size: 200% 100%; -webkit-background-clip: text; background-clip: text; color: transparent; animation: ft-shine 3s linear infinite }
        .ft-fade { animation: ft-fade .5s ease }
        .ft-rise { position: absolute; bottom: 90px; left: 50%; animation: ft-rise 1.8s ease-out forwards; pointer-events: none }
        .ft-road { position: relative; height: 26px; margin-bottom: 14px }
        .ft-road::after { content: ''; position: absolute; left: 0; right: 0; bottom: 3px; border-bottom: 2px dashed #cbd5e1 }
        .ft-vehicle { position: absolute; right: -60px; bottom: 5px; font-size: 22px; animation: ft-drive 14s linear infinite }
        .ft-vehicle span { display: inline-block; animation: ft-bounce .35s ease-in-out infinite }
        .ft-vehicle.slow { animation-duration: 22s; animation-delay: -9s; font-size: 20px }
        .ft-beat { display: inline-block; animation: ft-beat 1.2s ease-in-out infinite }
        .ft-shake { animation: ft-shake .7s ease }
        .ft-spin { display: inline-block; animation: ft-spin 3s linear infinite }
        @media (prefers-reduced-motion: reduce) {
          .ft-float, .ft-wave, .ft-shine, .ft-fade, .ft-rise, .ft-vehicle, .ft-vehicle span,
          .ft-beat, .ft-shake, .ft-spin { animation: none }
        }
      `}</style>

      {/* Road with moving vehicles */}
      <div className="ft-road" aria-hidden="true">
        <div className="ft-vehicle"><span>🛵💨</span></div>
        <div className="ft-vehicle slow"><span>🚗</span></div>
      </div>

      {/* Emoji burst */}
      {bursts.map((b) =>
        b.items.map((it) => (
          <span
            key={b.id + '-' + it.k}
            className="ft-rise text-2xl"
            style={{ '--dx': `${it.dx}px`, animationDelay: `${it.delay}ms` }}
          >
            {it.e}
          </span>
        ))
      )}

      <div className="flex flex-col items-center">
        <button
          type="button"
          onClick={pop}
          className={`${crazy ? 'ft-shake' : 'ft-float'} bg-white border border-slate-200 rounded-2xl shadow-sm hover:shadow-md px-6 py-4 text-center cursor-pointer`}
        >
          <p className="text-xs text-slate-400">
            <span className="ft-wave">👋</span> Developed with <span className="ft-beat">❤️</span> by
          </p>
          <p className="ft-shine text-xl font-extrabold mt-0.5">Ungal Anbu Thambi Vinoth</p>
          <p key={i} className="ft-fade text-xs text-slate-500 mt-1.5 min-h-4">
            {crazy ? 'Aiyo! Podhum da thambi 😂😂' : MESSAGES[i]}
          </p>
        </button>
        <p className="text-[11px] text-slate-400 mt-3">
          RTO CRM <span className="ft-spin">⚙️</span> © {new Date().getFullYear()} · Click the card 5 times for a surprise
        </p>
      </div>
    </footer>
  )
}