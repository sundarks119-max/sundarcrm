import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { format, formatDistanceToNow } from 'date-fns'
import {
  Users, IndianRupee, CalendarDays, Wallet, Clock, CheckCircle2,
  UserPlus, FilePlus2, HandCoins, TrendingUp,
  Briefcase, ArrowDownLeft, ArrowUpRight,
} from 'lucide-react'
import { Spinner, ErrorBox } from '../components/Ui'
import { useLive, money, netAmount, paidMap, round2, toMs, normStatus, STATUS_STYLE } from '../utils'

// Colors written in full so Tailwind can find them
const COLORS = {
  blue: 'bg-blue-100 text-blue-600',
  green: 'bg-green-100 text-green-600',
  red: 'bg-red-100 text-red-600',
  amber: 'bg-amber-100 text-amber-600',
  slate: 'bg-slate-100 text-slate-600',
  violet: 'bg-violet-100 text-violet-600',
}

const STATUS_ORDER = ['Not Started', 'Processing', 'Completed', 'Printed', 'Dispatched', 'Rejected']

function StatCard({ title, value, hint, icon: Icon, color }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-start gap-3">
      <div className={`h-10 w-10 shrink-0 rounded-lg flex items-center justify-center ${COLORS[color]}`}>
        <Icon size={20} />
      </div>
      <div className="min-w-0">
        <p className="text-xs text-slate-500">{title}</p>
        <p className="text-xl font-bold truncate">{value}</p>
        {hint && <p className="text-xs text-slate-400 mt-0.5">{hint}</p>}
      </div>
    </div>
  )
}

function QuickAction({ to, label, icon: Icon, color }) {
  return (
    <Link
      to={to}
      className={`flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-medium text-white ${color}`}
    >
      <Icon size={18} />
      {label}
    </Link>
  )
}

// Number that counts up smoothly when it changes
function useCountUp(target, ms = 1000) {
  const [val, setVal] = useState(0)
  const fromRef = useRef(0)
  useEffect(() => {
    const from = fromRef.current
    const start = performance.now()
    let raf
    const tick = (now) => {
      const p = Math.min((now - start) / ms, 1)
      const eased = 1 - Math.pow(1 - p, 3)
      const v = from + (target - from) * eased
      setVal(v)
      fromRef.current = v
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, ms])
  return val
}

/* ---------------- Funny thunder / storm banner ---------------- */
const BOOM = ['⚡', '💰', '🔥', '😎', '🚀', '😂', '💥', '🥳']

function ProfitStorm({ todayProfit, monthOverall }) {
  const [flash, setFlash] = useState(false)
  const [strike, setStrike] = useState(false)
  const [bursts, setBursts] = useState([])
  const shown = useCountUp(monthOverall)

  // Random lightning every few seconds
  useEffect(() => {
    let t1, t2
    const loop = () => {
      t1 = setTimeout(() => {
        setFlash(true)
        t2 = setTimeout(() => setFlash(false), 700)
        loop()
      }, 4000 + Math.random() * 5000)
    }
    loop()
    return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [])

  // Raindrops (stable positions)
  const drops = useMemo(
    () => Array.from({ length: 22 }, (_, i) => ({
      i,
      left: Math.round(Math.random() * 100),
      delay: Math.round(Math.random() * 1200),
      dur: 700 + Math.round(Math.random() * 600),
    })),
    []
  )

  const hit = () => {
    setStrike(true)
    setTimeout(() => setStrike(false), 900)
    const id = Date.now() + Math.random()
    const items = Array.from({ length: 14 }, (_, k) => ({
      k,
      e: BOOM[Math.floor(Math.random() * BOOM.length)],
      dx: Math.round((Math.random() - 0.5) * 360),
      delay: Math.round(Math.random() * 250),
    }))
    setBursts((b) => [...b, { id, items }])
    setTimeout(() => setBursts((b) => b.filter((x) => x.id !== id)), 2000)
  }

  const message =
    todayProfit > 0
      ? `Mass da! ${money(todayProfit)} profit today ⚡`
      : monthOverall < 0
        ? 'Expenses jaasthi aayiduchu this month 😅'
        : 'No profit yet today... add some work boss 😴'

  return (
    <div
      onClick={hit}
      className={`relative overflow-hidden rounded-2xl text-white cursor-pointer select-none bg-gradient-to-br from-slate-800 via-indigo-900 to-slate-900 ${strike ? 'st-shake' : ''}`}
    >
      <style>{`
        @keyframes st-flash { 0%,100% { opacity: 0 } 8% { opacity: .85 } 16% { opacity: .1 } 28% { opacity: .7 } 45% { opacity: 0 } }
        @keyframes st-bolt { 0%,100% { opacity: .25; transform: scale(1) } 50% { opacity: .5; transform: scale(1.05) } }
        @keyframes st-bolt-hit { 0%,100% { opacity: 0 } 10%,40%,70% { opacity: 1; transform: scale(1.3) } 25%,55% { opacity: .2 } }
        @keyframes st-rain { 0% { transform: translateY(-30px); opacity: 0 } 20% { opacity: .7 } 100% { transform: translateY(200px); opacity: 0 } }
        @keyframes st-cloud { 0%,100% { transform: translateX(0) } 50% { transform: translateX(14px) } }
        @keyframes st-shake { 0%,100% { transform: translate(0,0) } 10% { transform: translate(-5px,2px) } 20% { transform: translate(5px,-2px) } 30% { transform: translate(-4px,-2px) } 40% { transform: translate(4px,2px) } 50% { transform: translate(-3px,1px) } 60% { transform: translate(3px,-1px) } }
        @keyframes st-rise { 0% { opacity: 1; transform: translate(0,0) scale(.6) rotate(0) } 100% { opacity: 0; transform: translate(var(--dx), -190px) scale(1.5) rotate(360deg) } }
        .st-flash { animation: st-flash .7s ease-out }
        .st-bolt { animation: st-bolt 2.4s ease-in-out infinite; filter: drop-shadow(0 0 8px #facc15) }
        .st-bolt-hit { animation: st-bolt-hit .9s ease-out; filter: drop-shadow(0 0 18px #fde047) }
        .st-rain { position: absolute; top: 0; width: 2px; height: 14px; background: linear-gradient(#93c5fd, transparent); animation: st-rain linear infinite }
        .st-cloud { animation: st-cloud 6s ease-in-out infinite }
        .st-shake { animation: st-shake .6s ease }
        .st-rise { position: absolute; bottom: 30px; left: 50%; animation: st-rise 1.8s ease-out forwards; pointer-events: none }
        @media (prefers-reduced-motion: reduce) {
          .st-flash, .st-bolt, .st-bolt-hit, .st-rain, .st-cloud, .st-shake, .st-rise { animation: none }
        }
      `}</style>

      {/* Rain */}
      {drops.map((d) => (
        <span
          key={d.i}
          className="st-rain"
          style={{ left: `${d.left}%`, animationDelay: `${d.delay}ms`, animationDuration: `${d.dur}ms` }}
        />
      ))}

      {/* Lightning screen flash */}
      {(flash || strike) && <div className="st-flash absolute inset-0 bg-yellow-100 pointer-events-none" />}

      {/* Big bolt (flickers) */}
      <svg
        className={`${strike ? 'st-bolt-hit' : 'st-bolt'} absolute right-10 top-2 h-24 w-14 pointer-events-none`}
        viewBox="0 0 24 40"
        aria-hidden="true"
      >
        <polygon points="14,0 2,22 11,22 7,40 22,16 13,16" fill="#facc15" />
      </svg>

      {/* Burst emojis */}
      {bursts.map((b) =>
        b.items.map((it) => (
          <span
            key={b.id + '-' + it.k}
            className="st-rise text-2xl"
            style={{ '--dx': `${it.dx}px`, animationDelay: `${it.delay}ms` }}
          >
            {it.e}
          </span>
        ))
      )}

      <div className="relative p-5 sm:p-6 flex items-center gap-4">
        <div className="st-cloud text-5xl sm:text-6xl" aria-hidden="true">⛈️</div>
        <div className="min-w-0">
          <p className="text-xs text-indigo-200">Overall profit this month (profit - expenses)</p>
          <p className={`text-3xl sm:text-4xl font-extrabold truncate ${shown < 0 ? 'text-red-300' : 'text-yellow-300'}`}>
            {money(Math.round(shown))}
          </p>
          <p className="text-sm text-indigo-100 mt-1">{message}</p>
          <p className="text-[11px] text-indigo-300 mt-1">Tap the storm for thunder ⚡</p>
        </div>
      </div>
    </div>
  )
}

export default function Dashboard() {
  const { data, loading, error } = useLive(['clients', 'applications', 'transactions', 'expenses'])
  const { clients, applications, transactions, expenses } = data

  // All numbers are calculated here from the records. Nothing is typed in by hand.
  const stats = useMemo(() => {
    const today = format(new Date(), 'yyyy-MM-dd')
    const month = today.slice(0, 7)

    // Rejected works give no profit
    const profitOf = (a) => (a.status === 'Rejected' ? 0 : Number(a.profit || 0))
    const paid = paidMap(transactions)

    let todayEarnings = 0
    let monthEarnings = 0
    transactions.forEach((t) => {
      const amt = netAmount(t)
      if (t.date === today) todayEarnings += amt
      if (t.date && t.date.startsWith(month)) monthEarnings += amt
    })

    let todayProfit = 0, monthProfit = 0, allProfit = 0
    applications.forEach((a) => {
      const p = profitOf(a)
      allProfit += p
      if (a.entryDate === today) todayProfit += p
      if (a.entryDate && a.entryDate.startsWith(month)) monthProfit += p
    })

    let todayExpenses = 0, monthExpenses = 0, allExpenses = 0
    expenses.forEach((e) => {
      const amt = Number(e.amount || 0)
      allExpenses += amt
      if (e.date === today) todayExpenses += amt
      if (e.date && e.date.startsWith(month)) monthExpenses += amt
    })

    // Pending balance per client
    let totalPending = 0
    const pendingByClient = {}
    applications.forEach((a) => {
      const balance = round2(Number(a.totalAmount || 0) - (paid[a.id] || 0))
      if (balance > 0) {
        totalPending += balance
        if (!pendingByClient[a.clientId]) {
          pendingByClient[a.clientId] = { clientId: a.clientId, name: a.clientName || 'Client', amount: 0 }
        }
        pendingByClient[a.clientId].amount += balance
      }
    })
    const topPending = Object.values(pendingByClient)
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5)

    // Status counts
    const counts = Object.fromEntries(STATUS_ORDER.map((s) => [s, 0]))
    applications.forEach((a) => {
      const s = normStatus(a.status)
      counts[s] = (counts[s] || 0) + 1
    })

    // Recent activity
    const clientName = {}
    clients.forEach((c) => (clientName[c.id] = c.name))
    const activity = [
      ...clients.map((c) => ({
        id: 'c' + c.id, kind: 'client', time: toMs(c.createdAt),
        text: `New client: ${c.name}`,
      })),
      ...applications.map((a) => ({
        id: 'a' + a.id, kind: 'work', time: toMs(a.createdAt),
        text: `${a.workTypeName || 'Work'} added for ${a.clientName || 'client'}`,
      })),
      ...transactions.map((t) => ({
        id: 't' + t.id, kind: t.type === 'refund' ? 'refund' : 'payment',
        time: toMs(t.createdAt),
        text: `${t.type === 'refund' ? 'Refund' : 'Payment'} of ${money(t.amount)} ${
          t.type === 'refund' ? 'to' : 'from'
        } ${clientName[t.clientId] || 'client'}`,
      })),
    ]
      .sort((a, b) => b.time - a.time)
      .slice(0, 8)

    return {
      totalClients: clients.length,
      totalWorks: applications.length,
      todayEarnings, monthEarnings,
      todayProfit, monthProfit, allProfit,
      todayExpenses, monthExpenses, allExpenses,
      todayOverall: todayProfit - todayExpenses,
      monthOverall: monthProfit - monthExpenses,
      allOverall: allProfit - allExpenses,
      totalPending, topPending, counts,
      pendingApps: counts['Not Started'] + counts['Processing'],
      activity,
    }
  }, [clients, applications, transactions, expenses])

  if (error) return <ErrorBox message={error} />
  if (loading) return <Spinner />

  const activityIcon = {
    client: { icon: UserPlus, color: 'blue' },
    work: { icon: Briefcase, color: 'violet' },
    payment: { icon: ArrowDownLeft, color: 'green' },
    refund: { icon: ArrowUpRight, color: 'red' },
  }
  const tone = (n) => (n >= 0 ? 'text-blue-600' : 'text-red-600')

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Heading */}
      <div>
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <p className="text-sm text-slate-500">{format(new Date(), 'EEEE, d MMMM yyyy')}</p>
      </div>

      {/* Funny thunder banner */}
      <ProfitStorm todayProfit={stats.todayProfit} monthOverall={stats.monthOverall} />

      {/* Quick actions */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <QuickAction to="/clients?add=1" label="Add Client" icon={UserPlus} color="bg-blue-600 hover:bg-blue-700" />
        <QuickAction to="/works?add=1" label="Add New Work" icon={FilePlus2} color="bg-violet-600 hover:bg-violet-700" />
        <QuickAction to="/works?pay=1" label="Record Payment" icon={HandCoins} color="bg-green-600 hover:bg-green-700" />
      </div>

      {/* Main numbers */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard title="Total Clients" value={stats.totalClients} icon={Users} color="blue" />
        <StatCard title="Today's Earnings" value={money(stats.todayEarnings)} hint="Money collected today" icon={IndianRupee} color="green" />
        <StatCard title="Monthly Earnings" value={money(stats.monthEarnings)} hint={`Collected in ${format(new Date(), 'MMMM')}`} icon={CalendarDays} color="green" />
        <StatCard title="Total Pending Balance" value={money(stats.totalPending)} hint="Still to be received" icon={Wallet} color="red" />
        <StatCard
          title="Pending Applications"
          value={stats.pendingApps}
          hint={`${stats.counts['Not Started']} not started, ${stats.counts.Processing} processing`}
          icon={Clock}
          color="amber"
        />
        <StatCard
          title="Completed Applications"
          value={stats.counts.Completed}
          hint={`${stats.counts.Printed} printed, ${stats.counts.Dispatched} dispatched`}
          icon={CheckCircle2}
          color="slate"
        />
      </div>

      {/* Profit */}
      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <div className="flex items-center gap-2 mb-3">
          <TrendingUp size={18} className="text-blue-600" />
          <h2 className="font-semibold">Profit: this month</h2>
        </div>
        <div className="grid grid-cols-3 gap-3 text-center">
          <div>
            <p className="text-xs text-slate-500">Work profit</p>
            <p className="font-bold text-green-600">{money(stats.monthProfit)}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Expenses</p>
            <p className="font-bold text-red-600">{money(stats.monthExpenses)}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Overall profit</p>
            <p className={`font-bold ${tone(stats.monthOverall)}`}>{money(stats.monthOverall)}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 mt-4 pt-4 border-t border-slate-100 text-center">
          <div>
            <p className="text-xs text-slate-500">Today's overall profit</p>
            <p className={`font-bold ${tone(stats.todayOverall)}`}>{money(stats.todayOverall)}</p>
            <p className="text-[11px] text-slate-400">
              {money(stats.todayProfit)} profit - {money(stats.todayExpenses)} expenses
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">All-time overall profit</p>
            <p className={`font-bold ${tone(stats.allOverall)}`}>{money(stats.allOverall)}</p>
            <p className="text-[11px] text-slate-400">
              {money(stats.allProfit)} profit - {money(stats.allExpenses)} expenses
            </p>
          </div>
        </div>
        <p className="text-xs text-slate-400 mt-3">
          Collected money is not profit. Overall profit = profit entered in Add Work minus expenses.
        </p>
      </div>

      {/* Status breakdown */}
      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <h2 className="font-semibold mb-3">Work status</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {STATUS_ORDER.map((s) => (
            <div key={s} className="rounded-lg border border-slate-100 p-3 text-center">
              <p className="text-2xl font-bold">{stats.counts[s]}</p>
              <span className={`inline-block mt-1 text-xs px-2 py-0.5 rounded-full ${STATUS_STYLE[s]}`}>{s}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top pending balances */}
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <h2 className="font-semibold mb-3">Highest pending balances</h2>
          {stats.topPending.length === 0 ? (
            <p className="text-sm text-slate-400 py-6 text-center">No pending balances. Everything is paid.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {stats.topPending.map((p) => (
                <li key={p.clientId} className="flex items-center justify-between py-2.5">
                  <Link
                    to={`/clients?client=${p.clientId}`}
                    className="text-sm font-medium truncate pr-3 hover:text-blue-600"
                  >
                    {p.name}
                  </Link>
                  <span className="text-sm font-bold text-red-600">{money(p.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Recent activity */}
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <h2 className="font-semibold mb-3">Recent activity</h2>
          {stats.activity.length === 0 ? (
            <p className="text-sm text-slate-400 py-6 text-center">
              No activity yet. Add your first client to get started.
            </p>
          ) : (
            <ul className="space-y-3">
              {stats.activity.map((a) => {
                const { icon: Icon, color } = activityIcon[a.kind]
                return (
                  <li key={a.id} className="flex items-start gap-3">
                    <div className={`h-8 w-8 shrink-0 rounded-full flex items-center justify-center ${COLORS[color]}`}>
                      <Icon size={15} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm truncate">{a.text}</p>
                      <p className="text-xs text-slate-400">
                        {formatDistanceToNow(new Date(a.time), { addSuffix: true })}
                      </p>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}