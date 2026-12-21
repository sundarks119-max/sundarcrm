import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc,
} from 'firebase/firestore'
import toast from 'react-hot-toast'
import {
  Search, Plus, ArrowLeft, Pencil, Trash2, FilePlus2,
  Phone, MapPin, Cake, StickyNote, FileText,
} from 'lucide-react'
import { db } from '../firebase'
import Modal from '../components/Modal'
import { Spinner, ErrorBox, Field } from '../components/Ui'
import {
  useLive, money, round2, paidMap, payStatus, fmtDate, todayStr,
  cleanMobile, inputCls, STATUS_STYLE, PAY_STYLE,
} from '../utils'

const emptyForm = { name: '', mobile: '', address: '', dob: '', notes: '' }

export default function Clients() {
  const { data, loading, error } = useLive([
    'clients', 'applications', 'transactions', 'documents',
  ])
  const { clients, applications, transactions, documents } = data
  const [params, setParams] = useSearchParams()

  const [search, setSearch] = useState('')
  const [mode, setMode] = useState('all') // all | pending
  const [selectedId, setSelectedId] = useState(null)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const openAdd = () => {
    setEditing(null)
    setForm(emptyForm)
    setErrors({})
    setOpen(true)
  }

  const openEdit = (c) => {
    setEditing(c)
    setForm({
      name: c.name || '',
      mobile: c.mobile || '',
      address: c.address || '',
      dob: c.dob || '',
      notes: c.notes || '',
    })
    setErrors({})
    setOpen(true)
  }

  // Links from other pages: /clients?add=1 and /clients?client=ID
  useEffect(() => {
    if (params.get('add')) openAdd()
    if (params.get('client')) setSelectedId(params.get('client'))
    if (params.get('add') || params.get('client')) setParams({}, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // One row per client with totals (all calculated from records)
  const rows = useMemo(() => {
    const paid = paidMap(transactions)
    const by = {}
    clients.forEach((c) => { by[c.id] = { works: 0, billed: 0, paid: 0 } })
    applications.forEach((a) => {
      const b = by[a.clientId]
      if (!b) return
      b.works += 1
      b.billed += Number(a.totalAmount || 0)
      b.paid += paid[a.id] || 0
    })
    return clients.map((c) => ({
      ...c,
      ...by[c.id],
      balance: round2(by[c.id].billed - by[c.id].paid),
    }))
  }, [clients, applications, transactions])

  const list = useMemo(() => {
    const q = search.trim().toLowerCase()
    const qd = q.replace(/\D/g, '')
    return rows
      .filter((c) => {
        if (mode === 'pending' && c.balance <= 0) return false
        if (!q) return true
        return (
          (c.name || '').toLowerCase().includes(q) ||
          (qd && (c.mobile || '').includes(qd))
        )
      })
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
  }, [rows, search, mode])

  const setF = (k, v) => setForm((p) => ({ ...p, [k]: v }))

  const save = async (e) => {
    e.preventDefault()
    const errs = {}
    const name = form.name.trim().replace(/\s+/g, ' ')
    const mobile = cleanMobile(form.mobile)

    if (name.length < 2) errs.name = 'Enter the client name.'
    if (!/^[6-9]\d{9}$/.test(mobile)) {
      errs.mobile = 'Enter a valid 10-digit mobile number.'
    } else {
      const dup = clients.find((c) => c.mobile === mobile && c.id !== editing?.id)
      if (dup) errs.mobile = `This mobile number already belongs to ${dup.name}.`
    }
    if (form.dob && form.dob > todayStr()) errs.dob = 'Date of birth cannot be in the future.'

    setErrors(errs)
    if (Object.keys(errs).length) return

    setSaving(true)
    try {
      const payload = {
        name,
        mobile,
        address: form.address.trim(),
        dob: form.dob,
        notes: form.notes.trim(),
      }
      if (editing) {
        await updateDoc(doc(db, 'clients', editing.id), {
          ...payload,
          updatedAt: serverTimestamp(),
        })
        // Keep the client name on work entries in sync
        if (editing.name !== name) {
          await Promise.all(
            applications
              .filter((a) => a.clientId === editing.id)
              .map((a) => updateDoc(doc(db, 'applications', a.id), { clientName: name }))
          )
        }
        toast.success('Client updated')
      } else {
        await addDoc(collection(db, 'clients'), {
          ...payload,
          createdAt: serverTimestamp(),
        })
        toast.success('Client added')
      }
      setOpen(false)
    } catch (err) {
      console.error(err)
      toast.error('Could not save. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const remove = async (c) => {
    if (applications.some((a) => a.clientId === c.id)) {
      toast.error('This client has work records, so it cannot be deleted.')
      return
    }
    if (!window.confirm(`Delete client ${c.name}?`)) return
    try {
      await deleteDoc(doc(db, 'clients', c.id))
      toast.success('Client deleted')
      setSelectedId(null)
    } catch (err) {
      console.error(err)
      toast.error('Could not delete. Please try again.')
    }
  }

  if (error) return <ErrorBox message={error} />
  if (loading) return <Spinner />

  const selected = rows.find((c) => c.id === selectedId)

  const formModal = (
    <Modal
      open={open}
      onClose={() => setOpen(false)}
      title={editing ? 'Edit Client' : 'Add Client'}
    >
      <form onSubmit={save} className="space-y-4" noValidate>
        <Field label="Client name *" error={errors.name}>
          <input
            className={inputCls}
            value={form.name}
            onChange={(e) => setF('name', e.target.value)}
            placeholder="Full name"
            autoFocus
          />
        </Field>
        <Field label="Mobile number *" error={errors.mobile}>
          <input
            className={inputCls}
            value={form.mobile}
            onChange={(e) => setF('mobile', e.target.value)}
            placeholder="10-digit mobile number"
            inputMode="numeric"
          />
        </Field>
        <Field label="Address (optional)">
          <input
            className={inputCls}
            value={form.address}
            onChange={(e) => setF('address', e.target.value)}
          />
        </Field>
        <Field label="Date of birth (if required)" error={errors.dob}>
          <input
            type="date"
            className={inputCls}
            value={form.dob}
            max={todayStr()}
            onChange={(e) => setF('dob', e.target.value)}
          />
        </Field>
        <Field label="Notes">
          <textarea
            rows={3}
            className={inputCls}
            value={form.notes}
            onChange={(e) => setF('notes', e.target.value)}
          />
        </Field>
        <button
          type="submit"
          disabled={saving}
          className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-medium rounded-lg py-2.5"
        >
          {saving ? 'Saving...' : editing ? 'Save changes' : 'Add client'}
        </button>
      </form>
    </Modal>
  )

  // ---------- Client profile ----------
  if (selected) {
    const paid = paidMap(transactions)
    const appById = {}
    applications.forEach((a) => { appById[a.id] = a })

    const myWorks = applications
      .filter((a) => a.clientId === selected.id)
      .map((a) => {
        const p = round2(paid[a.id] || 0)
        const total = Number(a.totalAmount || 0)
        return { ...a, total, paid: p, balance: round2(total - p), pay: payStatus(total, p) }
      })
      .sort((a, b) => (b.entryDate || '').localeCompare(a.entryDate || ''))

    const myPayments = transactions
      .filter((t) => t.clientId === selected.id)
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))

    const myDocs = documents.filter((d) => d.clientId === selected.id)

    return (
      <div className="space-y-5 max-w-5xl">
        <button
          onClick={() => setSelectedId(null)}
          className="flex items-center gap-1 text-sm text-blue-600 hover:underline"
        >
          <ArrowLeft size={16} /> All clients
        </button>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold">{selected.name}</h1>
              <div className="mt-2 space-y-1 text-sm text-slate-600">
                <p className="flex items-center gap-2">
                  <Phone size={15} />
                  <a href={`tel:${selected.mobile}`} className="text-blue-600">{selected.mobile}</a>
                </p>
                {selected.address && (
                  <p className="flex items-center gap-2"><MapPin size={15} /> {selected.address}</p>
                )}
                {selected.dob && (
                  <p className="flex items-center gap-2"><Cake size={15} /> {fmtDate(selected.dob)}</p>
                )}
                {selected.notes && (
                  <p className="flex items-start gap-2"><StickyNote size={15} className="mt-0.5" /> {selected.notes}</p>
                )}
              </div>
            </div>
            <div className="flex gap-2">
              <Link
                to={`/works?add=1&client=${selected.id}`}
                className="flex items-center gap-1.5 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium rounded-lg px-3 py-2"
              >
                <FilePlus2 size={16} /> Add work
              </Link>
              <button
                onClick={() => openEdit(selected)}
                className="flex items-center gap-1.5 border border-slate-300 hover:bg-slate-50 text-sm rounded-lg px-3 py-2"
              >
                <Pencil size={16} /> Edit
              </button>
              <button
                onClick={() => remove(selected)}
                className="flex items-center gap-1.5 border border-red-200 text-red-600 hover:bg-red-50 text-sm rounded-lg px-3 py-2"
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Total billed</p>
            <p className="font-bold text-lg">{money(selected.billed)}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Received</p>
            <p className="font-bold text-lg text-green-600">{money(selected.paid)}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Pending balance</p>
            <p className={`font-bold text-lg ${selected.balance > 0 ? 'text-red-600' : 'text-green-600'}`}>
              {money(selected.balance)}
            </p>
          </div>
        </div>

        {/* Work history */}
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <h2 className="font-semibold mb-3">Work history ({myWorks.length})</h2>
          {myWorks.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-6">No work added for this client yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[640px]">
                <thead>
                  <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
                    <th className="py-2 pr-3">Date</th>
                    <th className="pr-3">Work</th>
                    <th className="pr-3">Status</th>
                    <th className="pr-3 text-right">Total</th>
                    <th className="pr-3 text-right">Received</th>
                    <th className="pr-3 text-right">Balance</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {myWorks.map((w) => (
                    <tr key={w.id} className="border-b border-slate-100">
                      <td className="py-2.5 pr-3 whitespace-nowrap">{fmtDate(w.entryDate)}</td>
                      <td className="pr-3">
                        {w.workTypeName}
                        {w.applicationNumber && (
                          <span className="block text-xs text-slate-400">{w.applicationNumber}</span>
                        )}
                      </td>
                      <td className="pr-3">
                        <span className={`text-xs px-2 py-1 rounded-full ${STATUS_STYLE[w.status] || ''}`}>{w.status}</span>
                      </td>
                      <td className="pr-3 text-right">{money(w.total)}</td>
                      <td className="pr-3 text-right text-green-600">{money(w.paid)}</td>
                      <td className="pr-3 text-right">
                        <span className={`text-xs px-2 py-1 rounded-full ${PAY_STYLE[w.pay]}`}>
                          {w.balance > 0 ? money(w.balance) : 'Paid'}
                        </span>
                      </td>
                      <td className="text-right">
                        <Link to={`/works?view=${w.id}`} className="text-blue-600 text-xs hover:underline">Open</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Payment history */}
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <h2 className="font-semibold mb-3">Payment history ({myPayments.length})</h2>
          {myPayments.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-6">No payments recorded yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {myPayments.map((t) => (
                <li key={t.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate">
                      {t.type === 'refund' ? 'Refund' : 'Payment'} - {appById[t.applicationId]?.workTypeName || 'Work'}
                    </p>
                    <p className="text-xs text-slate-400">
                      {fmtDate(t.date)} · {t.method}{t.note ? ` · ${t.note}` : ''}
                    </p>
                  </div>
                  <span className={`font-semibold whitespace-nowrap ${t.type === 'refund' ? 'text-red-600' : 'text-green-600'}`}>
                    {t.type === 'refund' ? '-' : '+'}{money(t.amount)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Documents */}
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <h2 className="font-semibold mb-3">Documents ({myDocs.length})</h2>
          {myDocs.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-6">
              No documents. Upload them from the work details page.
            </p>
          ) : (
            <ul className="space-y-2">
              {myDocs.map((d) => (
                <li key={d.id}>
                  <a
                    href={d.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2 text-sm text-blue-600 hover:underline"
                  >
                    <FileText size={16} /> {d.name}
                    <span className="text-xs text-slate-400">
                      ({appById[d.applicationId]?.workTypeName || 'Work'})
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>

        {formModal}
      </div>
    )
  }

  // ---------- Client list ----------
  return (
    <div className="space-y-5 max-w-5xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Clients</h1>
          <p className="text-sm text-slate-500">{clients.length} total</p>
        </div>
        <button
          onClick={openAdd}
          className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg px-4 py-2.5"
        >
          <Plus size={18} /> Add Client
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 text-slate-400" size={18} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or mobile number"
            className={inputCls + ' pl-10'}
          />
        </div>
        <select value={mode} onChange={(e) => setMode(e.target.value)} className={inputCls + ' sm:w-48'}>
          <option value="all">All clients</option>
          <option value="pending">With pending balance</option>
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        {list.length === 0 ? (
          <p className="text-sm text-slate-400 text-center py-12">
            {clients.length === 0
              ? 'No clients yet. Click "Add Client" to add the first one.'
              : 'No client matches your search.'}
          </p>
        ) : (
          <table className="w-full text-sm min-w-[560px]">
            <thead>
              <tr className="text-left text-xs text-slate-500 bg-slate-50 border-b border-slate-200">
                <th className="py-3 px-4">Name</th>
                <th className="px-4">Mobile</th>
                <th className="px-4 text-center">Works</th>
                <th className="px-4 text-right">Pending balance</th>
              </tr>
            </thead>
            <tbody>
              {list.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => setSelectedId(c.id)}
                  className="border-b border-slate-100 hover:bg-slate-50 cursor-pointer"
                >
                  <td className="py-3 px-4 font-medium">{c.name}</td>
                  <td className="px-4">{c.mobile}</td>
                  <td className="px-4 text-center">{c.works}</td>
                  <td className="px-4 text-right">
                    {c.works === 0 ? (
                      <span className="text-slate-400">-</span>
                    ) : c.balance > 0 ? (
                      <span className="font-semibold text-red-600">{money(c.balance)}</span>
                    ) : (
                      <span className="text-xs px-2 py-1 rounded-full bg-green-100 text-green-700">Paid</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {formModal}
    </div>
  )
}