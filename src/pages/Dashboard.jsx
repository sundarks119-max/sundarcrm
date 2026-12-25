import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { collection, onSnapshot } from 'firebase/firestore'
import { format, formatDistanceToNow } from 'date-fns'
import {
  Users, IndianRupee, CalendarDays, Wallet, Clock, CheckCircle2,
  UserPlus, FilePlus2, HandCoins, AlertCircle, TrendingUp,
  Briefcase, ArrowDownLeft, ArrowUpRight,
} from 'lucide-react'
import { db } from '../firebase'

const COLLECTIONS = ['clients', 'applications', 'transactions', 'expenses']

const money = (n) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(n || 0)

// Payment adds money, refund removes money
const netAmount = (t) =>
  t.type === 'refund' ? -Number(t.amount || 0) : Number(t.amount || 0)

// Convert Firestore timestamp to milliseconds (null = just saved, so use now)
const toMs = (v) => (v && v.toMillis ? v.toMillis() : Date.now())

// Colors written in full so Tailwind can find them
const COLORS = {
  blue: 'bg-blue-100 text-blue-600',
  green: 'bg-green-100 text-green-600',
  red: 'bg-red-100 text-red-600',
  amber: 'bg-amber-100 text-amber-600',
  slate: 'bg-slate-100 text-slate-600',
  violet: 'bg-violet-100 text-violet-600',
}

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

export default function Dashboard() {
  const [data, setData] = useState({
    clients: [], applications: [], transactions: [], expenses: [],
  })
  const [loaded, setLoaded] = useState({})
  const [error, setError] = useState('')

  // Live listeners: the dashboard updates by itself when data changes
  useEffect(() => {
    const unsubs = COLLECTIONS.map((name) =>
      onSnapshot(
        collection(db, name),
        (snap) => {
          setData((prev) => ({
            ...prev,
            [name]: snap.docs.map((d) => ({ id: d.id, ...d.data() })),
          }))
          setLoaded((prev) => ({ ...prev, [name]: true }))
        },
        (err) => {
          console.error(err)
          setError(
            err.code === 'permission-denied'
              ? 'Permission denied. Check that the Firestore rules are published and the owner email in the rules is correct.'
              : 'Could not load data. Check your internet and refresh the page.'
          )
        }
      )
    )
    return () => unsubs.forEach((u) => u())
  }, [])

  const loading = !error && COLLECTIONS.some((n) => !loaded[n])

  // All numbers are calculated here from the records. Nothing is typed in by hand.
  const stats = useMemo(() => {
    const { clients, applications, transactions, expenses } = data
    const today = format(new Date(), 'yyyy-MM-dd')
    const month = today.slice(0, 7)

    let todayEarnings = 0
    let monthEarnings = 0
    const paidByApp = {}

    transactions.forEach((t) => {
      const amt = netAmount(t)
      if (t.date === today) todayEarnings += amt
      if (t.date && t.date.startsWith(month)) monthEarnings += amt
      paidByApp[t.applicationId] = (paidByApp[t.applicationId] || 0) + amt
    })

    const monthExpenses = expenses
      .filter((e) => e.date && e.date.startsWith(month))
      .reduce((sum, e) => sum + Number(e.amount || 0), 0)

    // Pending balance per application and per client
    let totalPending = 0
    const pendingByClient = {}
    applications.forEach((a) => {
      const balance = Number(a.totalAmount || 0) - (paidByApp[a.id] || 0)
      if (balance > 0) {
        totalPending += balance
        const key = a.clientId
        if (!pendingByClient[key]) {
          pendingByClient[key] = { clientId: key, name: a.clientName || 'Client', amount: 0 }
        }
        pendingByClient[key].amount += balance
      }
    })
    const topPending = Object.values(pendingByClient)
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5)

    const pending = applications.filter((a) => a.status === 'Not Started' || a.status === 'Pending').length
    const processing = applications.filter((a) => a.status === 'Processing').length
    const completed = applications.filter((a) => a.status === 'Completed').length

    // Recent activity: new clients, new work and payments mixed together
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
      today, totalClients: clients.length,
      todayEarnings, monthEarnings, monthExpenses,
      monthProfit: monthEarnings - monthExpenses,
      totalPending, topPending, pending, processing, completed,
      activity, totalWorks: applications.length,
    }
  }, [data])

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 flex gap-3 max-w-xl">
        <AlertCircle className="shrink-0" size={20} />
        <p className="text-sm">{error}</p>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <div className="h-10 w-10 rounded-full border-4 border-blue-200 border-t-blue-600 animate-spin" />
      </div>
    )
  }

  const activityIcon = {
    client: { icon: UserPlus, color: 'blue' },
    work: { icon: Briefcase, color: 'violet' },
    payment: { icon: ArrowDownLeft, color: 'green' },
    refund: { icon: ArrowUpRight, color: 'red' },
  }

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Heading */}
      <div>
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <p className="text-sm text-slate-500">
          {format(new Date(), 'EEEE, d MMMM yyyy')}
        </p>
      </div>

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
        <StatCard title="Pending Applications" value={stats.pending + stats.processing} hint={`${stats.pending} pending, ${stats.processing} processing`} icon={Clock} color="amber" />
        <StatCard title="Completed Applications" value={stats.completed} hint={`Out of ${stats.totalWorks} total works`} icon={CheckCircle2} color="slate" />
      </div>

      {/* Collection vs profit */}
      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <div className="flex items-center gap-2 mb-3">
          <TrendingUp size={18} className="text-blue-600" />
          <h2 className="font-semibold">This month: collection vs profit</h2>
        </div>
        <div className="grid grid-cols-3 gap-3 text-center">
          <div>
            <p className="text-xs text-slate-500">Collected</p>
            <p className="font-bold text-green-600">{money(stats.monthEarnings)}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Expenses</p>
            <p className="font-bold text-red-600">{money(stats.monthExpenses)}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Actual profit</p>
            <p className={`font-bold ${stats.monthProfit >= 0 ? 'text-blue-600' : 'text-red-600'}`}>
              {money(stats.monthProfit)}
            </p>
          </div>
        </div>
        <p className="text-xs text-slate-400 mt-3">
          Collected money is not profit. Profit = collected money minus expenses.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top pending balances */}
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <h2 className="font-semibold mb-3">Highest pending balances</h2>
          {stats.topPending.length === 0 ? (
            <p className="text-sm text-slate-400 py-6 text-center">
              No pending balances. Everything is paid.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {stats.topPending.map((p) => (
                <li key={p.clientId} className="flex items-center justify-between py-2.5">
                  <span className="text-sm font-medium truncate pr-3">{p.name}</span>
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