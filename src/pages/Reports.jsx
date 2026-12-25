import { useMemo, useState } from 'react'
import { addDoc, collection, deleteDoc, doc, serverTimestamp } from 'firebase/firestore'
import {
  format, subDays, subMonths, startOfMonth, endOfMonth,
} from 'date-fns'
import toast from 'react-hot-toast'
import { Download, Plus, Trash2, Search } from 'lucide-react'
import { db } from '../firebase'
import Modal from '../components/Modal'
import { Spinner, ErrorBox, Field } from '../components/Ui'
import {
  useLive, money, round2, netAmount, paidMap, fmtDate, todayStr, inputCls,
} from '../utils'

const ymd = (d) => format(d, 'yyyy-MM-dd')

function Stat({ title, value, hint, color = 'text-slate-900' }) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4">
      <p className="text-xs text-slate-500">{title}</p>
      <p className={`text-xl font-bold truncate ${color}`}>{value}</p>
      {hint && <p className="text-xs text-slate-400 mt-0.5">{hint}</p>}
    </div>
  )
}

function Section({ title, children, action }) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4">
      <div className="flex items-center justify-between mb-3 gap-3">
        <h2 className="font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </div>
  )
}

const Empty = ({ text }) => (
  <p className="text-sm text-slate-400 text-center py-6">{text}</p>
)

/* ---------------- Funny animated credit ---------------- */


export default function Reports() {
  const { data, loading, error } = useLive([
    'clients', 'applications', 'transactions', 'expenses',
  ])
  const { clients, applications, transactions, expenses } = data

  const [from, setFrom] = useState(() => ymd(startOfMonth(new Date())))
  const [to, setTo] = useState(todayStr)
  const [clientQuery, setClientQuery] = useState('')
  const [historyId, setHistoryId] = useState(null)

  const [expOpen, setExpOpen] = useState(false)
  const [expForm, setExpForm] = useState({ description: '', amount: '', date: todayStr() })
  const [expErrors, setExpErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const R = useMemo(() => {
    const today = todayStr()
    const inRange = (d) => !!d && d >= from && d <= to
    const appById = {}
    applications.forEach((a) => { appById[a.id] = a })
    const clientById = {}
    clients.forEach((c) => { clientById[c.id] = c })
    const paid = paidMap(transactions)

    // Profit is counted on the work entry date. Rejected works give no profit.
    const profitOf = (a) => (a.status === 'Rejected' ? 0 : Number(a.profit || 0))

    // ----- Transactions in the selected range -----
    const tx = transactions
      .filter((t) => inRange(t.date))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))

    let payments = 0
    let refunds = 0
    const days = {}
    const byType = {}
    const dayRow = (d) => {
      if (!days[d]) days[d] = { date: d, payments: 0, refunds: 0, profit: 0, expenses: 0 }
      return days[d]
    }
    const typeRow = (name) => {
      if (!byType[name]) byType[name] = { name, works: 0, billed: 0, collected: 0, profit: 0 }
      return byType[name]
    }

    tx.forEach((t) => {
      const amt = Number(t.amount || 0)
      if (t.type === 'refund') {
        refunds += amt
        dayRow(t.date).refunds += amt
      } else {
        payments += amt
        dayRow(t.date).payments += amt
      }
      typeRow(appById[t.applicationId]?.workTypeName || 'Unknown').collected += netAmount(t)
    })

    // ----- Works entered in range: profit -----
    let workProfit = 0
    applications
      .filter((a) => inRange(a.entryDate))
      .forEach((a) => {
        const p = profitOf(a)
        workProfit += p
        dayRow(a.entryDate).profit += p
        const r = typeRow(a.workTypeName || 'Unknown')
        r.works += 1
        r.billed += Number(a.totalAmount || 0)
        r.profit += p
      })

    // ----- Expenses in range -----
    const exp = expenses
      .filter((e) => inRange(e.date))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    let expenseTotal = 0
    exp.forEach((e) => {
      const amt = Number(e.amount || 0)
      expenseTotal += amt
      dayRow(e.date).expenses += amt
    })

    const net = payments - refunds
    const todayCollection = transactions
      .filter((t) => t.date === today)
      .reduce((s, t) => s + netAmount(t), 0)
    const todayProfit = applications
      .filter((a) => a.entryDate === today)
      .reduce((s, a) => s + profitOf(a), 0)

    // ----- Outstanding balances (all time) -----
    const outstanding = applications
      .map((a) => ({
        ...a,
        paid: paid[a.id] || 0,
        balance: round2(Number(a.totalAmount || 0) - (paid[a.id] || 0)),
      }))
      .filter((a) => a.balance > 0)
      .sort((a, b) => b.balance - a.balance)
    const outstandingTotal = outstanding.reduce((s, a) => s + a.balance, 0)

    // ----- Client-wise summary (all time) -----
    const per = {}
    clients.forEach((c) => {
      per[c.id] = { id: c.id, name: c.name || '', mobile: c.mobile || '', billed: 0, paid: 0 }
    })
    applications.forEach((a) => {
      const p = per[a.clientId]
      if (p) {
        p.billed += Number(a.totalAmount || 0)
        p.paid += paid[a.id] || 0
      }
    })
    const clientRows = Object.values(per)
      .map((p) => ({ ...p, balance: round2(p.billed - p.paid) }))
      .sort((a, b) => a.name.localeCompare(b.name))

    // ----- Last 12 months -----
    const months = Array.from({ length: 12 }, (_, i) => {
      const d = subMonths(new Date(), i)
      const key = format(d, 'yyyy-MM')
      const collected = transactions
        .filter((t) => (t.date || '').startsWith(key))
        .reduce((s, t) => s + netAmount(t), 0)
      const profit = applications
        .filter((a) => (a.entryDate || '').startsWith(key))
        .reduce((s, a) => s + profitOf(a), 0)
      const spent = expenses
        .filter((e) => (e.date || '').startsWith(key))
        .reduce((s, e) => s + Number(e.amount || 0), 0)
      return { key, label: format(d, 'MMM yyyy'), collected, profit, spent, overall: profit - spent }
    })

    // rows used for the CSV download
    const csvRows = tx.map((t) => [
      fmtDate(t.date),
      clientById[t.clientId]?.name || '',
      appById[t.applicationId]?.workTypeName || '',
      t.type === 'refund' ? 'Refund' : 'Payment',
      t.method || '',
      t.amount,
      t.note || '',
    ])

    return {
      payments, refunds, net, workProfit, expenseTotal,
      overall: workProfit - expenseTotal,
      todayCollection, todayProfit,
      outstanding, outstandingTotal, clientRows, months,
      exp, csvRows, appById,
      days: Object.values(days).sort((a, b) => b.date.localeCompare(a.date)),
      types: Object.values(byType).sort((a, b) => b.profit - a.profit || b.collected - a.collected),
    }
  }, [clients, applications, transactions, expenses, from, to])

  const setRange = (f, t) => {
    setFrom(f)
    setTo(t)
  }
  const now = new Date()

  const downloadCsv = () => {
    const header = ['Date', 'Client', 'Work', 'Type', 'Method', 'Amount', 'Note']
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const csv = [header, ...R.csvRows].map((r) => r.map(esc).join(',')).join('\n')
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `collection_${from}_to_${to}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const saveExpense = async (e) => {
    e.preventDefault()
    const errs = {}
    const amount = parseFloat(expForm.amount)
    if (expForm.description.trim().length < 2) errs.description = 'Enter what the expense was for.'
    if (isNaN(amount) || amount <= 0) errs.amount = 'Enter an amount greater than 0.'
    if (!expForm.date) errs.date = 'Select the date.'
    setExpErrors(errs)
    if (Object.keys(errs).length) return

    setSaving(true)
    try {
      await addDoc(collection(db, 'expenses'), {
        description: expForm.description.trim(),
        amount: round2(amount),
        date: expForm.date,
        createdAt: serverTimestamp(),
      })
      toast.success('Expense added')
      setExpOpen(false)
    } catch (err) {
      console.error(err)
      toast.error('Could not save. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const removeExpense = async (x) => {
    if (!window.confirm(`Delete expense "${x.description}"?`)) return
    try {
      await deleteDoc(doc(db, 'expenses', x.id))
      toast.success('Expense deleted')
    } catch (err) {
      console.error(err)
      toast.error('Could not delete.')
    }
  }

  if (error) return <ErrorBox message={error} />
  if (loading) return <Spinner />

  const rangeBad = from > to
  const q = clientQuery.trim().toLowerCase()
  const clientList = R.clientRows.filter(
    (c) => !q || c.name.toLowerCase().includes(q) || c.mobile.includes(q.replace(/\D/g, '') || '@@')
  )
  const historyClient = R.clientRows.find((c) => c.id === historyId)
  const history = historyClient
    ? transactions
        .filter((t) => t.clientId === historyClient.id)
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    : []
  const maxMonth = Math.max(1, ...R.months.map((m) => m.profit))

  const presetBtn = 'border border-slate-300 hover:bg-slate-50 rounded-lg px-3 py-1.5 text-xs'
  const tone = (n) => (n >= 0 ? 'text-blue-600' : 'text-red-600')

  return (
    <div className="space-y-5 max-w-6xl">
      <div>
        <h1 className="text-2xl font-bold">Reports</h1>
        <p className="text-sm text-slate-500">
          Collected money is not profit. Overall profit = work profit minus expenses.
        </p>
      </div>

      {/* Date range */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap gap-2">
          <button className={presetBtn} onClick={() => setRange(todayStr(), todayStr())}>Today</button>
          <button className={presetBtn} onClick={() => setRange(ymd(startOfMonth(now)), todayStr())}>This month</button>
          <button className={presetBtn} onClick={() => setRange(ymd(startOfMonth(subMonths(now, 1))), ymd(endOfMonth(subMonths(now, 1))))}>Last month</button>
          <button className={presetBtn} onClick={() => setRange(ymd(subDays(now, 29)), todayStr())}>Last 30 days</button>
        </div>
        <div className="grid grid-cols-2 gap-3 max-w-md">
          <Field label="From">
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
          </Field>
          <Field label="To">
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} />
          </Field>
        </div>
        {rangeBad && <p className="text-sm text-red-600">The "From" date must be before the "To" date.</p>}
      </div>

      {/* Profit summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat
          title="Profit from works"
          value={money(R.workProfit)}
          hint="Profit entered in Add Work"
          color="text-green-600"
        />
        <Stat
          title="Expenses"
          value={money(R.expenseTotal)}
          hint="Rent, fees, other costs"
          color="text-red-600"
        />
        <Stat
          title="Overall profit"
          value={money(R.overall)}
          hint="Profit - Expenses"
          color={tone(R.overall)}
        />
        <Stat
          title="Money collected"
          value={money(R.net)}
          hint={`${money(R.payments)} received - ${money(R.refunds)} refunded`}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Stat title="Today's collection" value={money(R.todayCollection)} />
        <Stat title="Today's work profit" value={money(R.todayProfit)} color="text-green-600" />
        <Stat
          title="Total outstanding balance (all time)"
          value={money(R.outstandingTotal)}
          hint={`${R.outstanding.length} works have a balance to receive`}
          color="text-red-600"
        />
      </div>

      {/* Daily earnings */}
      <Section
        title="Daily earnings"
        action={
          <button
            onClick={downloadCsv}
            disabled={R.csvRows.length === 0}
            className="flex items-center gap-1.5 text-sm text-blue-600 disabled:opacity-40 hover:underline"
          >
            <Download size={15} /> Download CSV
          </button>
        }
      >
        {R.days.length === 0 ? (
          <Empty text="No work, collections or expenses in this date range." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[560px]">
              <thead>
                <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
                  <th className="py-2">Date</th>
                  <th className="text-right">Collected</th>
                  <th className="text-right">Work profit</th>
                  <th className="text-right">Expenses</th>
                  <th className="text-right">Overall profit</th>
                </tr>
              </thead>
              <tbody>
                {R.days.map((d) => {
                  const net = d.payments - d.refunds
                  const overall = d.profit - d.expenses
                  return (
                    <tr key={d.date} className="border-b border-slate-100">
                      <td className="py-2.5">{fmtDate(d.date)}</td>
                      <td className="text-right text-slate-600">{money(net)}</td>
                      <td className="text-right font-medium text-green-600">{money(d.profit)}</td>
                      <td className="text-right text-red-600">{d.expenses ? money(d.expenses) : '-'}</td>
                      <td className={`text-right font-semibold ${tone(overall)}`}>{money(overall)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {/* Monthly */}
      <Section title="Monthly profit (last 12 months)">
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[600px]">
            <thead>
              <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
                <th className="py-2">Month</th>
                <th className="w-1/4"></th>
                <th className="text-right">Collected</th>
                <th className="text-right">Work profit</th>
                <th className="text-right">Expenses</th>
                <th className="text-right">Overall profit</th>
              </tr>
            </thead>
            <tbody>
              {R.months.map((m) => (
                <tr key={m.key} className="border-b border-slate-100">
                  <td className="py-2.5 whitespace-nowrap">{m.label}</td>
                  <td className="pr-3">
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-green-500" style={{ width: `${(Math.max(m.profit, 0) / maxMonth) * 100}%` }} />
                    </div>
                  </td>
                  <td className="text-right text-slate-600">{money(m.collected)}</td>
                  <td className="text-right text-green-600">{money(m.profit)}</td>
                  <td className="text-right text-red-600">{money(m.spent)}</td>
                  <td className={`text-right font-semibold ${tone(m.overall)}`}>{money(m.overall)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {/* Work-wise income */}
      <Section title="Work-wise income (selected range)">
        {R.types.length === 0 ? (
          <Empty text="No work or collections in this date range." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[520px]">
              <thead>
                <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
                  <th className="py-2">Work type</th>
                  <th className="text-center">New works</th>
                  <th className="text-right">Billed</th>
                  <th className="text-right">Collected</th>
                  <th className="text-right">Profit</th>
                </tr>
              </thead>
              <tbody>
                {R.types.map((t) => (
                  <tr key={t.name} className="border-b border-slate-100">
                    <td className="py-2.5">{t.name}</td>
                    <td className="text-center">{t.works}</td>
                    <td className="text-right">{money(t.billed)}</td>
                    <td className="text-right text-slate-600">{money(t.collected)}</td>
                    <td className="text-right font-medium text-green-600">{money(t.profit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {/* Outstanding */}
      <Section title={`Outstanding balances (${R.outstanding.length})`}>
        {R.outstanding.length === 0 ? (
          <Empty text="No pending balances. Everything is paid." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[560px]">
              <thead>
                <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
                  <th className="py-2">Client</th>
                  <th>Work</th>
                  <th>Date</th>
                  <th className="text-right">Total</th>
                  <th className="text-right">Balance</th>
                </tr>
              </thead>
              <tbody>
                {R.outstanding.map((a) => (
                  <tr key={a.id} className="border-b border-slate-100">
                    <td className="py-2.5 font-medium">{a.clientName}</td>
                    <td>{a.workTypeName}</td>
                    <td className="whitespace-nowrap">{fmtDate(a.entryDate)}</td>
                    <td className="text-right">{money(a.totalAmount)}</td>
                    <td className="text-right font-semibold text-red-600">{money(a.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {/* Client-wise */}
      <Section title="Client-wise payment history">
        <div className="relative mb-3">
          <Search className="absolute left-3 top-2.5 text-slate-400" size={18} />
          <input
            value={clientQuery}
            onChange={(e) => setClientQuery(e.target.value)}
            placeholder="Search client by name or mobile"
            className={inputCls + ' pl-10'}
          />
        </div>
        {clientList.length === 0 ? (
          <Empty text="No clients found." />
        ) : (
          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-sm min-w-[520px]">
              <thead className="sticky top-0 bg-white">
                <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
                  <th className="py-2">Client</th>
                  <th className="text-right">Billed</th>
                  <th className="text-right">Paid</th>
                  <th className="text-right">Balance</th>
                </tr>
              </thead>
              <tbody>
                {clientList.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => setHistoryId(c.id)}
                    className={`border-b border-slate-100 cursor-pointer hover:bg-slate-50 ${historyId === c.id ? 'bg-blue-50' : ''}`}
                  >
                    <td className="py-2.5">
                      <span className="font-medium">{c.name}</span>
                      <span className="block text-xs text-slate-400">{c.mobile}</span>
                    </td>
                    <td className="text-right">{money(c.billed)}</td>
                    <td className="text-right text-green-600">{money(c.paid)}</td>
                    <td className={`text-right font-semibold ${c.balance > 0 ? 'text-red-600' : 'text-green-600'}`}>
                      {c.balance > 0 ? money(c.balance) : 'Paid'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {historyClient && (
          <div className="mt-4 border-t border-slate-200 pt-4">
            <p className="font-medium mb-2">Payments by {historyClient.name}</p>
            {history.length === 0 ? (
              <Empty text="No payments recorded for this client." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {history.map((t) => (
                  <li key={t.id} className="py-2 flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p>{t.type === 'refund' ? 'Refund' : 'Payment'} - {R.appById[t.applicationId]?.workTypeName || 'Work'}</p>
                      <p className="text-xs text-slate-400">{fmtDate(t.date)} · {t.method}{t.note ? ` · ${t.note}` : ''}</p>
                    </div>
                    <span className={`font-semibold whitespace-nowrap ${t.type === 'refund' ? 'text-red-600' : 'text-green-600'}`}>
                      {t.type === 'refund' ? '-' : '+'}{money(t.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Section>

      {/* Expenses */}
      <Section
        title="Expenses (selected range)"
        action={
          <button
            onClick={() => {
              setExpForm({ description: '', amount: '', date: todayStr() })
              setExpErrors({})
              setExpOpen(true)
            }}
            className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm rounded-lg px-3 py-2"
          >
            <Plus size={16} /> Add expense
          </button>
        }
      >
        {R.exp.length === 0 ? (
          <Empty text="No expenses in this date range." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {R.exp.map((x) => (
              <li key={x.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate">{x.description}</p>
                  <p className="text-xs text-slate-400">{fmtDate(x.date)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-red-600">{money(x.amount)}</span>
                  <button onClick={() => removeExpense(x)} className="text-slate-400 hover:text-red-600">
                    <Trash2 size={15} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

   

      <Modal open={expOpen} onClose={() => setExpOpen(false)} title="Add Expense">
        <form onSubmit={saveExpense} className="space-y-4" noValidate>
          <Field label="What was it for? *" error={expErrors.description}>
            <input
              value={expForm.description}
              onChange={(e) => setExpForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="Example: Rent, electricity, stationery"
              className={inputCls}
              autoFocus
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount *" error={expErrors.amount}>
              <input
                type="number" min="0" step="0.01" inputMode="decimal"
                value={expForm.amount}
                onChange={(e) => setExpForm((p) => ({ ...p, amount: e.target.value }))}
                className={inputCls}
              />
            </Field>
            <Field label="Date *" error={expErrors.date}>
              <input
                type="date"
                value={expForm.date}
                onChange={(e) => setExpForm((p) => ({ ...p, date: e.target.value }))}
                className={inputCls}
              />
            </Field>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-medium rounded-lg py-2.5"
          >
            {saving ? 'Saving...' : 'Save expense'}
          </button>
        </form>
      </Modal>
    </div>
  )
}