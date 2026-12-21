import { useEffect, useMemo, useRef, useState } from 'react'
import {
  addDoc, collection, deleteDoc, doc, onSnapshot, query,
  serverTimestamp, updateDoc, where,
} from 'firebase/firestore'
import { addDays, format, parseISO, subDays } from 'date-fns'
import toast from 'react-hot-toast'
import { ChevronLeft, ChevronRight, Pencil, Trash2, Plus, X } from 'lucide-react'
import { db } from '../firebase'
import { Spinner, ErrorBox, Field } from '../components/Ui'
import { money, round2, todayStr, toMs, fmtDate, inputCls } from '../utils'

const blank = { name: '', work: '', amount: '', note: '' }

export default function Notes() {
  const [date, setDate] = useState(todayStr)
  const [dayNotes, setDayNotes] = useState([])
  const [recent, setRecent] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [form, setForm] = useState(blank)
  const [errors, setErrors] = useState({})
  const [editId, setEditId] = useState(null)
  const [saving, setSaving] = useState(false)
  const nameRef = useRef(null)

  // Notes of the selected day only
  useEffect(() => {
    setLoading(true)
    const unsub = onSnapshot(
      query(collection(db, 'quickNotes'), where('date', '==', date)),
      (snap) => {
        setDayNotes(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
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
  }, [date])

  // Last 14 days (for the daily totals list)
  useEffect(() => {
    const from = format(subDays(new Date(), 13), 'yyyy-MM-dd')
    return onSnapshot(
      query(collection(db, 'quickNotes'), where('date', '>=', from)),
      (snap) => setRecent(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (err) => console.error(err)
    )
  }, [])

  const notes = useMemo(
    () => [...dayNotes].sort((a, b) => toMs(a.createdAt) - toMs(b.createdAt)),
    [dayNotes]
  )
  const dayTotal = useMemo(
    () => notes.reduce((s, n) => s + Number(n.amount || 0), 0),
    [notes]
  )

  const days = useMemo(() => {
    const m = {}
    recent.forEach((n) => {
      if (!m[n.date]) m[n.date] = { date: n.date, count: 0, total: 0 }
      m[n.date].count += 1
      m[n.date].total += Number(n.amount || 0)
    })
    return Object.values(m).sort((a, b) => b.date.localeCompare(a.date))
  }, [recent])

  const setF = (k, v) => setForm((p) => ({ ...p, [k]: v }))
  const shift = (n) => setDate(format(addDays(parseISO(date), n), 'yyyy-MM-dd'))
  const isToday = date === todayStr()

  const resetForm = () => {
    setForm(blank)
    setErrors({})
    setEditId(null)
  }

  const startEdit = (n) => {
    setEditId(n.id)
    setForm({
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
    if (!form.name.trim() && !form.work.trim()) errs.name = 'Write a name or the work.'
    if (isNaN(amount) || amount < 0) errs.amount = 'Enter a valid amount.'
    setErrors(errs)
    if (Object.keys(errs).length) return

    const payload = {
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
      } else {
        await addDoc(collection(db, 'quickNotes'), {
          ...payload,
          date,
          createdAt: serverTimestamp(),
        })
        toast.success('Note added')
      }
      resetForm()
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

  return (
    <div className="space-y-5 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold">Daily Notes</h1>
        <p className="text-sm text-slate-500">
          Quick register for the day. The total counts only the selected day.
        </p>
      </div>

      {/* Day selector and total */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button onClick={() => shift(-1)} className="border border-slate-300 rounded-lg p-2 hover:bg-slate-50">
            <ChevronLeft size={18} />
          </button>
          <input
            type="date"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            className={inputCls + ' w-44'}
          />
          <button onClick={() => shift(1)} className="border border-slate-300 rounded-lg p-2 hover:bg-slate-50">
            <ChevronRight size={18} />
          </button>
          {!isToday && (
            <button
              onClick={() => setDate(todayStr())}
              className="text-sm text-blue-600 hover:underline px-2"
            >
              Today
            </button>
          )}
        </div>
        <div className="text-right">
          <p className="text-xs text-slate-500">
            {isToday ? "Today's total" : `Total for ${fmtDate(date)}`}
          </p>
          <p className="text-2xl font-bold text-green-600">{money(dayTotal)}</p>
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
              <Field label="Note">
                <input
                  value={form.note}
                  onChange={(e) => setF('note', e.target.value)}
                  placeholder="Any small detail"
                  className={inputCls}
                />
              </Field>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full sm:w-auto flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-medium rounded-lg px-5 py-2.5"
            >
              <Plus size={16} /> {saving ? 'Saving...' : editId ? 'Save changes' : 'Add note'}
            </button>
          </form>

          {/* Notes of the day */}
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <h2 className="font-semibold mb-3">
              Notes for {fmtDate(date)} ({notes.length})
            </h2>
            {loading ? (
              <Spinner />
            ) : notes.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-8">
                No notes for this day yet.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {notes.map((n) => (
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
            )}
          </div>
        </div>

        {/* Last 14 days */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 h-fit">
          <h2 className="font-semibold mb-3">Last 14 days</h2>
          {days.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-6">Nothing yet.</p>
          ) : (
            <ul className="space-y-1">
              {days.map((d) => (
                <li key={d.date}>
                  <button
                    onClick={() => setDate(d.date)}
                    className={`w-full flex items-center justify-between rounded-lg px-3 py-2 text-sm hover:bg-slate-50 ${
                      d.date === date ? 'bg-blue-50' : ''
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