import { useEffect, useMemo, useRef, useState } from 'react'
import {
  addDoc, collection, deleteDoc, doc, onSnapshot,
  serverTimestamp, updateDoc,
} from 'firebase/firestore'
import { format, startOfMonth, subDays } from 'date-fns'
import toast from 'react-hot-toast'
import { Pencil, Trash2, Plus, X } from 'lucide-react'
import { db } from '../firebase'
import { Spinner, ErrorBox, Field } from '../components/Ui'
import { money, round2, todayStr, toMs, fmtDate, inputCls } from '../utils'

const ymd = (d) => format(d, 'yyyy-MM-dd')

const blankForm = () => ({
  date: todayStr(), name: '', work: '', amount: '', note: '',
})

export default function Notes() {
  const [allNotes, setAllNotes] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Filter: empty From and To means "All"
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  const [form, setForm] = useState(blankForm)
  const [errors, setErrors] = useState({})
  const [editId, setEditId] = useState(null)
  const [saving, setSaving] = useState(false)
  const nameRef = useRef(null)

  // Load all notes (text only, very small data)
  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'quickNotes'),
      (snap) => {
        setAllNotes(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
        setLoading(false)
      },
      (err) => {
        console.error(err)
        setError(
          err.code === 'permission-denied'
            ? 'Permission denied. Add the quickNotes rule in Firestore rules and publish.'
            : 'Could not load notes. Check your internet and refresh.'
        )
        setLoading(false)
      }
    )
    return unsub
  }, [])

  // Notes inside the selected date range
  const filtered = useMemo(
    () =>
      allNotes.filter((n) => {
        if (from && (n.date || '') < from) return false
        if (to && (n.date || '') > to) return false
        return true
      }),
    [allNotes, from, to]
  )

  // Group by date: newest day first, oldest entry first inside a day
  const groups = useMemo(() => {
    const m = {}
    filtered.forEach((n) => {
      if (!m[n.date]) m[n.date] = { date: n.date, items: [], total: 0 }
      m[n.date].items.push(n)
      m[n.date].total += Number(n.amount || 0)
    })
    return Object.values(m)
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
      .map((g) => ({
        ...g,
        items: g.items.sort((a, b) => toMs(a.createdAt) - toMs(b.createdAt)),
      }))
  }, [filtered])

  const rangeTotal = useMemo(
    () => filtered.reduce((s, n) => s + Number(n.amount || 0), 0),
    [filtered]
  )

  // Last 14 days list (always from all notes)
  const recentDays = useMemo(() => {
    const start = ymd(subDays(new Date(), 13))
    const m = {}
    allNotes.forEach((n) => {
      if ((n.date || '') < start) return
      if (!m[n.date]) m[n.date] = { date: n.date, count: 0, total: 0 }
      m[n.date].count += 1
      m[n.date].total += Number(n.amount || 0)
    })
    return Object.values(m).sort((a, b) => b.date.localeCompare(a.date))
  }, [allNotes])

  const today = todayStr()
  const yesterday = ymd(subDays(new Date(), 1))
  const presets = [
    { label: 'All', f: '', t: '' },
    { label: 'Today', f: today, t: today },
    { label: 'Yesterday', f: yesterday, t: yesterday },
    { label: 'Last 7 days', f: ymd(subDays(new Date(), 6)), t: today },
    { label: 'This month', f: ymd(startOfMonth(new Date())), t: today },
  ]
  const isAll = !from && !to

  const rangeLabel = () => {
    if (isAll) return 'All notes'
    if (from && to && from === to) return from === today ? 'Today' : fmtDate(from)
    if (from && to) return `${fmtDate(from)} to ${fmtDate(to)}`
    if (from) return `From ${fmtDate(from)}`
    return `Up to ${fmtDate(to)}`
  }

  const setF = (k, v) => setForm((p) => ({ ...p, [k]: v }))

  const resetForm = () => {
    setForm(blankForm())
    setErrors({})
    setEditId(null)
  }

  const startEdit = (n) => {
    setEditId(n.id)
    setForm({
      date: n.date || todayStr(),
      name: n.name || '',
      work: n.work || '',
      amount: n.amount ? String(n.amount) : '',
      note: n.note || '',
    })
    setErrors({})
    window.scrollTo({ top: 0, behavior: 'smooth' })
    nameRef.current?.focus()
  }

  const save = async (e) => {
    e.preventDefault()
    const errs = {}
    const amount = form.amount === '' ? 0 : parseFloat(form.amount)
    if (!form.date) errs.date = 'Select the date.'
    if (!form.name.trim() && !form.work.trim()) errs.name = 'Write a name or the work.'
    if (isNaN(amount) || amount < 0) errs.amount = 'Enter a valid amount.'
    setErrors(errs)
    if (Object.keys(errs).length) return

    const payload = {
      date: form.date,
      name: form.name.trim(),
      work: form.work.trim(),
      amount: round2(amount),
      note: form.note.trim(),
    }

    setSaving(true)
    try {
      if (editId) {
        await updateDoc(doc(db, 'quickNotes', editId), {
          ...payload,
          updatedAt: serverTimestamp(),
        })
        toast.success('Note updated')
        resetForm()
      } else {
        await addDoc(collection(db, 'quickNotes'), {
          ...payload,
          createdAt: serverTimestamp(),
        })
        toast.success('Note added')
        // Keep the same date for fast entry of the next note
        setForm({ ...blankForm(), date: form.date })
        setErrors({})
      }
      nameRef.current?.focus()
    } catch (err) {
      console.error(err)
      toast.error('Could not save. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const remove = async (n) => {
    if (!window.confirm('Delete this note?')) return
    try {
      await deleteDoc(doc(db, 'quickNotes', n.id))
      if (editId === n.id) resetForm()
      toast.success('Note deleted')
    } catch (err) {
      console.error(err)
      toast.error('Could not delete.')
    }
  }

  if (error) return <ErrorBox message={error} />
  if (loading) return <Spinner />

  const presetBtn = (active) =>
    `rounded-lg px-3 py-1.5 text-xs border ${
      active
        ? 'bg-blue-600 text-white border-blue-600'
        : 'border-slate-300 hover:bg-slate-50 text-slate-700'
    }`

  return (
    <div className="space-y-5 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold">Daily Notes</h1>
        <p className="text-sm text-slate-500">
          Quick register. The total counts only the notes shown by the filter.
        </p>
      </div>

      {/* Filter and total */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap gap-2">
          {presets.map((p) => (
            <button
              key={p.label}
              onClick={() => { setFrom(p.f); setTo(p.t) }}
              className={presetBtn(from === p.f && to === p.t)}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid grid-cols-2 gap-3 w-full sm:w-auto">
            <Field label="From date">
              <input
                type="date"
                value={from}
                max={to || undefined}
                onChange={(e) => setFrom(e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="To date">
              <input
                type="date"
                value={to}
                min={from || undefined}
                onChange={(e) => setTo(e.target.value)}
                className={inputCls}
              />
            </Field>
          </div>
          <div className="text-right">
            <p className="text-xs text-slate-500">
              {rangeLabel()} · {filtered.length} {filtered.length === 1 ? 'note' : 'notes'}
            </p>
            <p className="text-2xl font-bold text-green-600">{money(rangeTotal)}</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-5">
          {/* Add / edit form */}
          <form
            onSubmit={save}
            noValidate
            className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">{editId ? 'Edit note' : 'Add note'}</h2>
              {editId && (
                <button type="button" onClick={resetForm} className="text-sm text-slate-500 flex items-center gap-1">
                  <X size={14} /> Cancel
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Date" error={errors.date}>
                <input
                  type="date"
                  value={form.date}
                  onChange={(e) => setF('date', e.target.value)}
                  className={inputCls}
                />
              </Field>
              <Field label="Name" error={errors.name}>
                <input
                  ref={nameRef}
                  value={form.name}
                  onChange={(e) => setF('name', e.target.value)}
                  placeholder="Client name"
                  className={inputCls}
                />
              </Field>
              <Field label="Work">
                <input
                  value={form.work}
                  onChange={(e) => setF('work', e.target.value)}
                  placeholder="Example: LLR, RC transfer"
                  className={inputCls}
                />
              </Field>
              <Field label="Amount" error={errors.amount}>
                <input
                  type="number" min="0" step="0.01" inputMode="decimal"
                  value={form.amount}
                  onChange={(e) => setF('amount', e.target.value)}
                  placeholder="0"
                  className={inputCls}
                />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Note">
                  <input
                    value={form.note}
                    onChange={(e) => setF('note', e.target.value)}
                    placeholder="Any small detail"
                    className={inputCls}
                  />
                </Field>
              </div>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full sm:w-auto flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-medium rounded-lg px-5 py-2.5"
            >
              <Plus size={16} /> {saving ? 'Saving...' : editId ? 'Save changes' : 'Add note'}
            </button>
          </form>

          {/* Notes grouped by date */}
          {groups.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-sm text-slate-400 text-center py-8">
                {allNotes.length === 0
                  ? 'No notes yet. Add your first note above.'
                  : 'No notes in this date range.'}
              </p>
            </div>
          ) : (
            groups.map((g) => (
              <div key={g.date} className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="flex items-center justify-between mb-2">
                  <h2 className="font-semibold">
                    {fmtDate(g.date)}
                    {g.date === today && <span className="ml-2 text-xs text-blue-600 font-medium">Today</span>}
                    <span className="text-xs text-slate-400 font-normal"> · {g.items.length}</span>
                  </h2>
                  <span className="font-bold text-green-600">{money(g.total)}</span>
                </div>
                <ul className="divide-y divide-slate-100">
                  {g.items.map((n) => (
                    <li key={n.id} className="py-3 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-sm">
                          {n.name || '-'}
                          {n.work && <span className="text-slate-500 font-normal"> · {n.work}</span>}
                        </p>
                        {n.note && <p className="text-xs text-slate-400 mt-0.5 break-words">{n.note}</p>}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-semibold text-sm">{money(n.amount)}</span>
                        <button onClick={() => startEdit(n)} className="p-1.5 text-slate-400 hover:text-blue-600">
                          <Pencil size={15} />
                        </button>
                        <button onClick={() => remove(n)} className="p-1.5 text-slate-400 hover:text-red-600">
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </div>

        {/* Last 14 days */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 h-fit">
          <h2 className="font-semibold mb-3">Last 14 days</h2>
          {recentDays.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-6">Nothing yet.</p>
          ) : (
            <ul className="space-y-1">
              {recentDays.map((d) => (
                <li key={d.date}>
                  <button
                    onClick={() => { setFrom(d.date); setTo(d.date) }}
                    className={`w-full flex items-center justify-between rounded-lg px-3 py-2 text-sm hover:bg-slate-50 ${
                      from === d.date && to === d.date ? 'bg-blue-50' : ''
                    }`}
                  >
                    <span>
                      {fmtDate(d.date)}
                      <span className="text-xs text-slate-400"> · {d.count}</span>
                    </span>
                    <span className="font-semibold text-green-600">{money(d.total)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}