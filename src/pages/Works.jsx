import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc, writeBatch,
} from 'firebase/firestore'
import {
  ref as sRef, uploadBytesResumable, getDownloadURL, deleteObject,
} from 'firebase/storage'
import toast from 'react-hot-toast'
import {
  Plus, Search, Eye, Pencil, Trash2, HandCoins, Settings, Upload,
  FileText, Image as ImageIcon, RotateCcw,
} from 'lucide-react'
import { db, storage } from '../firebase'
import Modal from '../components/Modal'
import { Spinner, ErrorBox, Field } from '../components/Ui'
import {
  useLive, money, round2, paidMap, payStatus, fmtDate, todayStr, toMs, normStatus,
  inputCls, STATUSES, METHODS, STATUS_STYLE, PAY_STYLE, FIELD_LABELS, DEFAULT_TYPES,
} from '../utils'

const blankWork = () => ({
  clientId: '', workTypeId: '', entryDate: todayStr(),
  applicationNumber: '', dob: '', webNumber: '', pinNumber: '',
  status: 'Not Started', totalAmount: '', profit: '', advance: '', method: 'Cash',
  notes: '', extra: {},
})

const blankPay = () => ({
  applicationId: '', type: 'payment', amount: '',
  date: todayStr(), method: 'Cash', note: '',
})

function Row({ label, value }) {
  if (!value) return null
  return (
    <div>
      <p className="text-xs text-slate-400">{label}</p>
      <p className="text-sm break-words">{value}</p>
    </div>
  )
}

/* ---------------- Documents (upload, open, delete) ---------------- */
function DocumentsBox({ app, docs }) {
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState(0)

  const upload = async (e) => {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (!files.length) return
    setUploading(true)
    for (const file of files) {
      if (file.size > 10 * 1024 * 1024) {
        toast.error(`${file.name} is larger than 10 MB.`)
        continue
      }
      try {
        setProgress(0)
        const safe = file.name.replace(/[^\w.-]+/g, '_')
        const path = `documents/${app.clientId}/${app.id}/${Date.now()}_${safe}`
        const fileRef = sRef(storage, path)
        await new Promise((resolve, reject) => {
          const task = uploadBytesResumable(fileRef, file)
          task.on(
            'state_changed',
            (s) => setProgress(Math.round((s.bytesTransferred / s.totalBytes) * 100)),
            reject,
            resolve
          )
        })
        const url = await getDownloadURL(fileRef)
        await addDoc(collection(db, 'documents'), {
          clientId: app.clientId,
          applicationId: app.id,
          name: file.name,
          url,
          path,
          size: file.size,
          contentType: file.type || '',
          createdAt: serverTimestamp(),
        })
        toast.success(`${file.name} uploaded`)
      } catch (err) {
        console.error(err)
        toast.error('Upload failed. Check that Firebase Storage is enabled and its rules are published.')
      }
    }
    setUploading(false)
  }

  const remove = async (d) => {
    if (!window.confirm(`Delete ${d.name}?`)) return
    try {
      try {
        await deleteObject(sRef(storage, d.path))
      } catch {
        /* file may already be gone */
      }
      await deleteDoc(doc(db, 'documents', d.id))
      toast.success('Document deleted')
    } catch (err) {
      console.error(err)
      toast.error('Could not delete the document.')
    }
  }

  return (
    <div className="mt-5">
      <div className="flex items-center justify-between mb-2">
        <h3 className="font-semibold text-sm">Documents ({docs.length})</h3>
        <label className="flex items-center gap-1.5 text-sm text-blue-600 cursor-pointer hover:underline">
          <Upload size={15} /> Upload
          <input type="file" multiple className="hidden" onChange={upload} disabled={uploading} />
        </label>
      </div>
      {uploading && (
        <div className="mb-2">
          <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
            <div className="h-full bg-blue-600" style={{ width: `${progress}%` }} />
          </div>
          <p className="text-xs text-slate-400 mt-1">Uploading... {progress}%</p>
        </div>
      )}
      {docs.length === 0 ? (
        <p className="text-xs text-slate-400">PDF, images or any file up to 10 MB.</p>
      ) : (
        <ul className="space-y-1.5">
          {docs.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-2 text-sm">
              <a
                href={d.url}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 text-blue-600 hover:underline min-w-0"
              >
                {(d.contentType || '').startsWith('image/') ? <ImageIcon size={15} /> : <FileText size={15} />}
                <span className="truncate">{d.name}</span>
              </a>
              <button onClick={() => remove(d)} className="text-slate-400 hover:text-red-600 shrink-0">
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/* ---------------- Manage work types ---------------- */
function TypesManager({ open, onClose, types, onLoadDefaults }) {
  const [name, setName] = useState('')
  const [fields, setFields] = useState(['applicationNumber', 'webNumber'])
  const [newCustom, setNewCustom] = useState([])
  const [newText, setNewText] = useState('')
  const [rowText, setRowText] = useState({})
  const [saving, setSaving] = useState(false)

  const toggleNew = (k) =>
    setFields((f) => (f.includes(k) ? f.filter((x) => x !== k) : [...f, k]))

  const addNewCustom = () => {
    const label = newText.trim()
    if (!label) return
    if (newCustom.some((x) => x.toLowerCase() === label.toLowerCase())) {
      return toast.error('This field is already added.')
    }
    setNewCustom((c) => [...c, label])
    setNewText('')
  }

  const add = async (e) => {
    e.preventDefault()
    const n = name.trim()
    if (n.length < 2) return toast.error('Enter the work type name.')
    if (types.some((t) => (t.name || '').toLowerCase() === n.toLowerCase())) {
      return toast.error('This work type already exists.')
    }
    setSaving(true)
    try {
      const maxOrder = types.reduce((m, t) => Math.max(m, t.order || 0), 0)
      await addDoc(collection(db, 'workTypes'), {
        name: n,
        fields,
        customFields: newCustom,
        order: maxOrder + 1,
        createdAt: serverTimestamp(),
      })
      setName('')
      setNewCustom([])
      toast.success('Work type added')
    } catch (err) {
      console.error(err)
      toast.error('Could not add the work type.')
    } finally {
      setSaving(false)
    }
  }

  const toggleField = async (t, key) => {
    const cur = t.fields || []
    const next = cur.includes(key) ? cur.filter((f) => f !== key) : [...cur, key]
    try {
      await updateDoc(doc(db, 'workTypes', t.id), { fields: next })
    } catch (err) {
      console.error(err)
      toast.error('Could not update.')
    }
  }

  const addCustom = async (t) => {
    const label = (rowText[t.id] || '').trim()
    if (!label) return
    const cur = t.customFields || []
    if (cur.some((x) => x.toLowerCase() === label.toLowerCase())) {
      return toast.error('This field already exists.')
    }
    try {
      await updateDoc(doc(db, 'workTypes', t.id), { customFields: [...cur, label] })
      setRowText((p) => ({ ...p, [t.id]: '' }))
    } catch (err) {
      console.error(err)
      toast.error('Could not add the field.')
    }
  }

  const removeCustom = async (t, label) => {
    try {
      await updateDoc(doc(db, 'workTypes', t.id), {
        customFields: (t.customFields || []).filter((x) => x !== label),
      })
    } catch (err) {
      console.error(err)
      toast.error('Could not remove the field.')
    }
  }

  const remove = async (t) => {
    if (!window.confirm(`Delete work type "${t.name}"? Old work entries keep their name.`)) return
    try {
      await deleteDoc(doc(db, 'workTypes', t.id))
      toast.success('Work type deleted')
    } catch (err) {
      console.error(err)
      toast.error('Could not delete.')
    }
  }

  const chip = (active) =>
    `text-xs px-2 py-1 rounded-full border ${
      active ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-500 border-slate-300'
    }`

  const customChip =
    'text-xs px-2 py-1 rounded-full bg-violet-100 text-violet-700 flex items-center gap-1'

  return (
    <Modal open={open} onClose={onClose} title="Manage work types">
      <p className="text-xs text-slate-500 mb-3">
        Choose which fields each work type shows. You can also add your own fields.
      </p>

      {types.length === 0 && (
        <button
          onClick={onLoadDefaults}
          className="w-full mb-4 border border-blue-200 bg-blue-50 text-blue-700 text-sm font-medium rounded-lg py-2.5"
        >
          Load standard RTO work types
        </button>
      )}

      <ul className="space-y-3 mb-5">
        {types.map((t) => (
          <li key={t.id} className="border border-slate-200 rounded-lg p-3">
            <div className="flex items-center justify-between">
              <p className="font-medium text-sm">{t.name}</p>
              <button onClick={() => remove(t)} className="text-slate-400 hover:text-red-600">
                <Trash2 size={15} />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 mt-2">
              {Object.entries(FIELD_LABELS).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => toggleField(t, k)}
                  className={chip((t.fields || []).includes(k))}
                >
                  {label}
                </button>
              ))}
              {(t.customFields || []).map((label) => (
                <span key={label} className={customChip}>
                  {label}
                  <button type="button" onClick={() => removeCustom(t, label)} title="Remove">
                    ×
                  </button>
                </span>
              ))}
            </div>

            <div className="flex gap-2 mt-2">
              <input
                className={inputCls}
                value={rowText[t.id] || ''}
                onChange={(e) => setRowText((p) => ({ ...p, [t.id]: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addCustom(t)
                  }
                }}
                placeholder="Add your own field, e.g. Vehicle number"
              />
              <button
                type="button"
                onClick={() => addCustom(t)}
                className="shrink-0 border border-slate-300 rounded-lg px-3 text-sm hover:bg-slate-50"
              >
                Add
              </button>
            </div>
          </li>
        ))}
      </ul>

      <form onSubmit={add} className="border-t border-slate-200 pt-4 space-y-3">
        <p className="text-sm font-medium">Add a new work type</p>
        <input
          className={inputCls}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Work type name"
        />
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(FIELD_LABELS).map(([k, label]) => (
            <button key={k} type="button" onClick={() => toggleNew(k)} className={chip(fields.includes(k))}>
              {label}
            </button>
          ))}
          {newCustom.map((label) => (
            <span key={label} className={customChip}>
              {label}
              <button type="button" onClick={() => setNewCustom((c) => c.filter((x) => x !== label))}>
                ×
              </button>
            </span>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            className={inputCls}
            value={newText}
            onChange={(e) => setNewText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addNewCustom()
              }
            }}
            placeholder="Your own field name"
          />
          <button
            type="button"
            onClick={addNewCustom}
            className="shrink-0 border border-slate-300 rounded-lg px-3 text-sm hover:bg-slate-50"
          >
            Add field
          </button>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-medium rounded-lg py-2.5"
        >
          {saving ? 'Adding...' : 'Add work type'}
        </button>
      </form>
    </Modal>
  )
}

/* ---------------- Main page ---------------- */
export default function Works() {
  const { data, loading, error } = useLive([
    'clients', 'applications', 'transactions', 'workTypes', 'documents',
  ])
  const { clients, applications, transactions, workTypes, documents } = data
  const [params, setParams] = useSearchParams()

  // filters
  const [search, setSearch] = useState('')
  const [fStatus, setFStatus] = useState('')
  const [fType, setFType] = useState('')
  const [fPay, setFPay] = useState('')
  const [fFrom, setFFrom] = useState('')
  const [fTo, setFTo] = useState('')

  // work form
  const [formOpen, setFormOpen] = useState(false)
  const [editId, setEditId] = useState(null)
  const [form, setForm] = useState(blankWork)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [clientSearch, setClientSearch] = useState('')

  // payment form
  const [payOpen, setPayOpen] = useState(false)
  const [payForm, setPayForm] = useState(blankPay)
  const [payErrors, setPayErrors] = useState({})
  const [paying, setPaying] = useState(false)
  const [paySearch, setPaySearch] = useState('')

  const [typesOpen, setTypesOpen] = useState(false)
  const [viewId, setViewId] = useState(null)

  const sortedTypes = useMemo(
    () =>
      [...workTypes].sort(
        (a, b) =>
          (a.order || 999) - (b.order || 999) || (a.name || '').localeCompare(b.name || '')
      ),
    [workTypes]
  )
  const typeById = useMemo(() => {
    const m = {}
    workTypes.forEach((t) => { m[t.id] = t })
    return m
  }, [workTypes])
  const clientById = useMemo(() => {
    const m = {}
    clients.forEach((c) => { m[c.id] = c })
    return m
  }, [clients])

  // Every work row with totals calculated from the transactions
  const rows = useMemo(() => {
    const paid = paidMap(transactions)
    return applications
      .map((a) => {
        const p = round2(paid[a.id] || 0)
        const total = Number(a.totalAmount || 0)
        return {
          ...a,
          status: normStatus(a.status),
          total,
          profit: Number(a.profit || 0),
          paid: p,
          balance: round2(total - p),
          pay: payStatus(total, p),
          mobile: clientById[a.clientId]?.mobile || '',
        }
      })
      .sort(
        (x, y) =>
          (y.entryDate || '').localeCompare(x.entryDate || '') ||
          toMs(y.createdAt) - toMs(x.createdAt)
      )
  }, [applications, transactions, clientById])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const qd = q.replace(/\D/g, '')
    return rows.filter((r) => {
      if (q) {
        const hit =
          (r.clientName || '').toLowerCase().includes(q) ||
          (qd && r.mobile.includes(qd)) ||
          (r.applicationNumber || '').toLowerCase().includes(q) ||
          (r.webNumber || '').toLowerCase().includes(q)
        if (!hit) return false
      }
      if (fStatus && r.status !== fStatus) return false
      if (fType && r.workTypeId !== fType) return false
      if (fPay && r.pay !== fPay) return false
      if (fFrom && (r.entryDate || '') < fFrom) return false
      if (fTo && (r.entryDate || '') > fTo) return false
      return true
    })
  }, [rows, search, fStatus, fType, fPay, fFrom, fTo])

  const totals = useMemo(() => {
    let total = 0, paid = 0, balance = 0, profit = 0
    filtered.forEach((r) => {
      total += r.total
      paid += r.paid
      profit += r.profit
      if (r.balance > 0) balance += r.balance
    })
    return { total, paid, balance, profit }
  }, [filtered])

  const setF = (k, v) => setForm((p) => ({ ...p, [k]: v }))
  const setP = (k, v) => setPayForm((p) => ({ ...p, [k]: v }))

  const openAdd = (clientId = '') => {
    setEditId(null)
    const f = blankWork()
    f.clientId = clientId
    setForm(f)
    setErrors({})
    setClientSearch('')
    setFormOpen(true)
  }

  const openEdit = (r) => {
    setEditId(r.id)
    setForm({
      clientId: r.clientId,
      workTypeId: r.workTypeId || '',
      entryDate: r.entryDate || todayStr(),
      applicationNumber: r.applicationNumber || '',
      dob: r.dob || '',
      webNumber: r.webNumber || '',
      pinNumber: r.pinNumber || '',
      status: normStatus(r.status),
      totalAmount: String(r.totalAmount ?? ''),
      profit: r.profit ? String(r.profit) : '',
      advance: '',
      method: 'Cash',
      notes: r.notes || '',
      extra: Object.fromEntries((r.extra || []).map((x) => [x.label, x.value])),
    })
    setErrors({})
    setFormOpen(true)
  }

  const openPay = (appId = '', type = 'payment') => {
    const r = rows.find((x) => x.id === appId)
    const f = blankPay()
    f.applicationId = appId
    f.type = type
    if (r && type === 'payment' && r.balance > 0) f.amount = String(r.balance)
    setPayForm(f)
    setPayErrors({})
    setPaySearch('')
    setPayOpen(true)
  }

  // Links from other pages: ?add=1 ?client=ID ?pay=1 ?pay=ID ?view=ID
  useEffect(() => {
    const add = params.get('add')
    const pay = params.get('pay')
    const view = params.get('view')
    const client = params.get('client')
    if (add) openAdd(client || '')
    else if (pay) openPay(pay === '1' ? '' : pay)
    else if (view) setViewId(view)
    if (add || pay || view || client) setParams({}, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const onClientChange = (id) => {
    setForm((p) => {
      const c = clientById[id]
      return { ...p, clientId: id, dob: p.dob || c?.dob || '' }
    })
  }

  const loadDefaults = async () => {
    const existing = new Set(workTypes.map((t) => (t.name || '').toLowerCase()))
    const toAdd = DEFAULT_TYPES.filter((t) => !existing.has(t.name.toLowerCase()))
    if (!toAdd.length) return
    try {
      const batch = writeBatch(db)
      toAdd.forEach((t, i) =>
        batch.set(doc(collection(db, 'workTypes')), {
          name: t.name, fields: t.fields, order: i + 1, createdAt: serverTimestamp(),
        })
      )
      await batch.commit()
      toast.success('Standard RTO work types added')
    } catch (err) {
      console.error(err)
      toast.error('Could not add the work types.')
    }
  }

  const editing = rows.find((r) => r.id === editId)
  const formType = typeById[form.workTypeId]
  const has = (k) => (formType?.fields || []).includes(k)

  const saveWork = async (e) => {
    e.preventDefault()
    const errs = {}
    const client = clientById[form.clientId]
    const total = parseFloat(form.totalAmount)
    const profit = form.profit === '' ? 0 : parseFloat(form.profit)
    const advance = form.advance === '' ? 0 : parseFloat(form.advance)
    const appNo = has('applicationNumber') ? form.applicationNumber.trim() : ''

    if (!editing && !client) errs.clientId = 'Select a client.'
    if (!formType) errs.workTypeId = 'Select the work type.'
    if (!form.entryDate) errs.entryDate = 'Select the date.'
    if (isNaN(total) || total < 0) errs.totalAmount = 'Enter the total service amount.'
    if (isNaN(profit) || profit < 0) errs.profit = 'Enter a valid profit amount.'
    else if (!isNaN(total) && profit > total) errs.profit = 'Profit cannot be more than the total amount.'
    if (
      appNo &&
      applications.some(
        (a) => a.id !== editId && (a.applicationNumber || '').toLowerCase() === appNo.toLowerCase()
      )
    ) {
      errs.applicationNumber = 'This application number is already used.'
    }
    if (has('dob') && form.dob && form.dob > todayStr()) errs.dob = 'Date of birth cannot be in the future.'

    if (!editing) {
      if (isNaN(advance) || advance < 0) errs.advance = 'Enter a valid amount.'
      else if (!isNaN(total) && advance > total) errs.advance = 'Cannot be more than the total amount.'
    } else if (!isNaN(total) && total < editing.paid) {
      errs.totalAmount = `Total cannot be less than the amount already received (${money(editing.paid)}). Record a refund first.`
    }

    setErrors(errs)
    if (Object.keys(errs).length) return

    const payload = {
      workTypeId: formType.id,
      workTypeName: formType.name,
      entryDate: form.entryDate,
      applicationNumber: appNo,
      dob: has('dob') ? form.dob : '',
      webNumber: has('webNumber') ? form.webNumber.trim() : '',
      pinNumber: has('pinNumber') ? form.pinNumber.trim() : '',
      status: form.status,
      totalAmount: round2(total),
      profit: round2(profit),
      notes: form.notes.trim(),
      extra: (formType.customFields || [])
        .map((label) => ({ label, value: (form.extra?.[label] || '').trim() }))
        .filter((x) => x.value),
    }

    setSaving(true)
    try {
      if (editing) {
        await updateDoc(doc(db, 'applications', editing.id), {
          ...payload,
          updatedAt: serverTimestamp(),
        })
        toast.success('Work updated')
      } else {
        const newDoc = await addDoc(collection(db, 'applications'), {
          ...payload,
          clientId: client.id,
          clientName: client.name,
          createdAt: serverTimestamp(),
        })
        // Advance received becomes the first payment record
        if (advance > 0) {
          await addDoc(collection(db, 'transactions'), {
            clientId: client.id,
            applicationId: newDoc.id,
            type: 'payment',
            amount: round2(advance),
            method: form.method,
            date: form.entryDate,
            note: 'Advance received',
            createdAt: serverTimestamp(),
          })
        }
        toast.success('Work added')
      }
      setFormOpen(false)
    } catch (err) {
      console.error(err)
      toast.error('Could not save. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const savePayment = async (e) => {
    e.preventDefault()
    const errs = {}
    const r = rows.find((x) => x.id === payForm.applicationId)
    const amount = parseFloat(payForm.amount)

    if (!r) errs.applicationId = 'Select the work.'
    if (isNaN(amount) || amount <= 0) errs.amount = 'Enter an amount greater than 0.'
    else if (r) {
      if (payForm.type === 'payment' && amount > r.balance) {
        errs.amount = `Amount is more than the balance (${money(r.balance)}).`
      }
      if (payForm.type === 'refund' && amount > r.paid) {
        errs.amount = `Refund is more than the amount received (${money(r.paid)}).`
      }
    }
    if (!payForm.date) errs.date = 'Select the date.'
    else if (payForm.date > todayStr()) errs.date = 'Date cannot be in the future.'
    if (payForm.type === 'refund' && !payForm.note.trim()) errs.note = 'Write the reason for the refund.'

    setPayErrors(errs)
    if (Object.keys(errs).length) return

    setPaying(true)
    try {
      await addDoc(collection(db, 'transactions'), {
        clientId: r.clientId,
        applicationId: r.id,
        type: payForm.type,
        amount: round2(amount),
        method: payForm.method,
        date: payForm.date,
        note: payForm.note.trim(),
        createdAt: serverTimestamp(),
      })
      toast.success(payForm.type === 'refund' ? 'Refund recorded' : 'Payment recorded')
      setPayOpen(false)
    } catch (err) {
      console.error(err)
      toast.error('Could not save. Please try again.')
    } finally {
      setPaying(false)
    }
  }

  const changeStatus = async (r, status) => {
    try {
      await updateDoc(doc(db, 'applications', r.id), { status, updatedAt: serverTimestamp() })
      toast.success('Status updated')
    } catch (err) {
      console.error(err)
      toast.error('Could not update the status.')
    }
  }

  const removeWork = async (r) => {
    if (transactions.some((t) => t.applicationId === r.id)) {
      toast.error('This work has payment records, so it cannot be deleted. Set the status to Rejected instead.')
      return
    }
    if (!window.confirm('Delete this work entry?')) return
    try {
      for (const d of documents.filter((x) => x.applicationId === r.id)) {
        try {
          await deleteObject(sRef(storage, d.path))
        } catch {
          /* file may already be gone */
        }
        await deleteDoc(doc(db, 'documents', d.id))
      }
      await deleteDoc(doc(db, 'applications', r.id))
      toast.success('Work deleted')
      setViewId(null)
    } catch (err) {
      console.error(err)
      toast.error('Could not delete. Please try again.')
    }
  }

  if (error) return <ErrorBox message={error} />
  if (loading) return <Spinner />

  const view = rows.find((r) => r.id === viewId)
  const viewTx = view
    ? transactions
        .filter((t) => t.applicationId === view.id)
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    : []
  const viewDocs = view ? documents.filter((d) => d.applicationId === view.id) : []

  const q = clientSearch.trim().toLowerCase()
  const clientOptions = clients
    .filter(
      (c) =>
        c.id === form.clientId ||
        !q ||
        (c.name || '').toLowerCase().includes(q) ||
        (c.mobile || '').includes(q.replace(/\D/g, '') || '@@')
    )
    .sort((a, b) => (a.name || '').localeCompare(b.name || ''))

  const pq = paySearch.trim().toLowerCase()
  const payOptions = rows.filter((r) => {
    if (r.id === payForm.applicationId) return true
    if (payForm.type === 'refund' ? r.paid <= 0 : r.balance <= 0) return false
    return !pq || (r.clientName || '').toLowerCase().includes(pq)
  })
  const payRow = rows.find((r) => r.id === payForm.applicationId)

  const formTotal = parseFloat(form.totalAmount)
  const formProfit = parseFloat(form.profit)
  const formAdvance = parseFloat(form.advance)
  const safeTotal = isNaN(formTotal) ? 0 : formTotal
  const previewBalance = editing
    ? round2(safeTotal - editing.paid)
    : round2(safeTotal - (isNaN(formAdvance) ? 0 : formAdvance))
  const previewCost = round2(safeTotal - (isNaN(formProfit) ? 0 : formProfit))

  const anyFilter = search || fStatus || fType || fPay || fFrom || fTo

  return (
    <div className="space-y-5 max-w-6xl">
      {/* Heading and buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Works</h1>
          <p className="text-sm text-slate-500">{rows.length} work entries</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setTypesOpen(true)}
            className="flex items-center gap-2 border border-slate-300 hover:bg-white text-sm rounded-lg px-3 py-2.5"
          >
            <Settings size={16} /> Manage Types
          </button>
          <button
            onClick={() => openPay('')}
            className="flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white text-sm font-medium rounded-lg px-4 py-2.5"
          >
            <HandCoins size={18} /> Record Payment
          </button>
          <button
            onClick={() => openAdd('')}
            className="flex items-center gap-2 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium rounded-lg px-4 py-2.5"
          >
            <Plus size={18} /> Add Work
          </button>
        </div>
      </div>

      {workTypes.length === 0 && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-blue-800">
            No work types yet. Add the standard RTO types (LLR, Driving Licence, RC Transfer...) to start.
          </p>
          <button
            onClick={loadDefaults}
            className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg px-4 py-2"
          >
            Load standard types
          </button>
        </div>
      )}

      {/* Search and filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-2.5 text-slate-400" size={18} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search client name, mobile, application number or web number"
            className={inputCls + ' pl-10'}
          />
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
          <select value={fStatus} onChange={(e) => setFStatus(e.target.value)} className={inputCls}>
            <option value="">All status</option>
            {STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
          <select value={fType} onChange={(e) => setFType(e.target.value)} className={inputCls}>
            <option value="">All work types</option>
            {sortedTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <select value={fPay} onChange={(e) => setFPay(e.target.value)} className={inputCls}>
            <option value="">All payments</option>
            <option value="Paid">Paid</option>
            <option value="Partial">Balance</option>
            <option value="Unpaid">Unpaid</option>
          </select>
          <input type="date" value={fFrom} onChange={(e) => setFFrom(e.target.value)} className={inputCls} title="From date" />
          <input type="date" value={fTo} onChange={(e) => setFTo(e.target.value)} className={inputCls} title="To date" />
          <button
            onClick={() => {
              setSearch(''); setFStatus(''); setFType(''); setFPay(''); setFFrom(''); setFTo('')
            }}
            disabled={!anyFilter}
            className="border border-slate-300 rounded-lg text-sm disabled:opacity-40 hover:bg-slate-50"
          >
            Clear filters
          </button>
        </div>
        <p className="text-xs text-slate-500">
          {filtered.length} works · Total {money(totals.total)} · Received{' '}
          <span className="text-green-600 font-medium">{money(totals.paid)}</span> · Pending{' '}
          <span className="text-red-600 font-medium">{money(totals.balance)}</span> · Profit{' '}
          <span className="text-blue-600 font-medium">{money(totals.profit)}</span>
        </p>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        {filtered.length === 0 ? (
          <p className="text-sm text-slate-400 text-center py-12">
            {rows.length === 0 ? 'No work added yet. Click "Add Work" to start.' : 'No work matches your filters.'}
          </p>
        ) : (
          <table className="w-full text-sm min-w-[900px]">
            <thead>
              <tr className="text-left text-xs text-slate-500 bg-slate-50 border-b border-slate-200">
                <th className="py-3 px-3">Date</th>
                <th className="px-3">Client</th>
                <th className="px-3">Work</th>
                <th className="px-3">Status</th>
                <th className="px-3 text-right">Total</th>
                <th className="px-3 text-right">Received</th>
                <th className="px-3 text-right">Balance</th>
                <th className="px-3"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id} className="border-b border-slate-100 hover:bg-slate-50">
                  <td className="py-3 px-3 whitespace-nowrap">{fmtDate(r.entryDate)}</td>
                  <td className="px-3">
                    <p className="font-medium">{r.clientName}</p>
                    <p className="text-xs text-slate-400">{r.mobile}</p>
                  </td>
                  <td className="px-3">
                    {r.workTypeName}
                    <p className="text-xs text-slate-400">
                      {[r.applicationNumber, r.webNumber].filter(Boolean).join(' · ')}
                    </p>
                  </td>
                  <td className="px-3">
                    <select
                      value={r.status}
                      onChange={(e) => changeStatus(r, e.target.value)}
                      className={`rounded-full px-2 py-1 text-xs font-medium outline-none cursor-pointer ${STATUS_STYLE[r.status]}`}
                    >
                      {STATUSES.map((s) => <option key={s}>{s}</option>)}
                    </select>
                  </td>
                  <td className="px-3 text-right">{money(r.total)}</td>
                  <td className="px-3 text-right text-green-600">{money(r.paid)}</td>
                  <td className="px-3 text-right">
                    <span className={`text-xs px-2 py-1 rounded-full font-medium ${PAY_STYLE[r.pay]}`}>
                      {r.balance > 0 ? money(r.balance) : 'Paid'}
                    </span>
                  </td>
                  <td className="px-3">
                    <div className="flex justify-end gap-1">
                      <button onClick={() => setViewId(r.id)} title="View" className="p-1.5 text-slate-500 hover:text-blue-600">
                        <Eye size={17} />
                      </button>
                      {r.balance > 0 && (
                        <button onClick={() => openPay(r.id)} title="Add payment" className="p-1.5 text-slate-500 hover:text-green-600">
                          <HandCoins size={17} />
                        </button>
                      )}
                      <button onClick={() => openEdit(r)} title="Edit" className="p-1.5 text-slate-500 hover:text-blue-600">
                        <Pencil size={17} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* ---------- Work details ---------- */}
      <Modal open={!!view} onClose={() => setViewId(null)} title="Work details">
        {view && (
          <div>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-lg font-bold">{view.workTypeName}</p>
                <Link to={`/clients?client=${view.clientId}`} className="text-sm text-blue-600 hover:underline">
                  {view.clientName}
                </Link>
              </div>
              <span className={`text-xs px-2 py-1 rounded-full ${STATUS_STYLE[view.status]}`}>{view.status}</span>
            </div>

            <div className="grid grid-cols-2 gap-3 mt-4">
              <Row label="Entry date" value={fmtDate(view.entryDate)} />
              <Row label="Application number" value={view.applicationNumber} />
              <Row label="Web number" value={view.webNumber} />
              <Row label="PIN / reference number" value={view.pinNumber} />
              <Row label="Date of birth" value={view.dob ? fmtDate(view.dob) : ''} />
              <Row label="Notes" value={view.notes} />
              {(view.extra || []).map((x) => (
                <Row key={x.label} label={x.label} value={x.value} />
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-4 text-center">
              <div className="bg-slate-50 rounded-lg p-2">
                <p className="text-xs text-slate-500">Total</p>
                <p className="font-bold text-sm">{money(view.total)}</p>
              </div>
              <div className="bg-slate-50 rounded-lg p-2">
                <p className="text-xs text-slate-500">Received</p>
                <p className="font-bold text-sm text-green-600">{money(view.paid)}</p>
              </div>
              <div className="bg-slate-50 rounded-lg p-2">
                <p className="text-xs text-slate-500">Balance</p>
                <p className={`font-bold text-sm ${view.balance > 0 ? 'text-red-600' : 'text-green-600'}`}>
                  {money(Math.max(view.balance, 0))}
                </p>
              </div>
              <div className="bg-slate-50 rounded-lg p-2">
                <p className="text-xs text-slate-500">Profit</p>
                <p className="font-bold text-sm text-blue-600">{money(view.profit)}</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 mt-4">
              {view.balance > 0 && (
                <button
                  onClick={() => openPay(view.id)}
                  className="flex items-center gap-1.5 bg-green-600 hover:bg-green-700 text-white text-sm rounded-lg px-3 py-2"
                >
                  <HandCoins size={16} /> Add payment
                </button>
              )}
              {view.paid > 0 && (
                <button
                  onClick={() => openPay(view.id, 'refund')}
                  className="flex items-center gap-1.5 border border-slate-300 hover:bg-slate-50 text-sm rounded-lg px-3 py-2"
                >
                  <RotateCcw size={16} /> Refund
                </button>
              )}
              <button
                onClick={() => openEdit(view)}
                className="flex items-center gap-1.5 border border-slate-300 hover:bg-slate-50 text-sm rounded-lg px-3 py-2"
              >
                <Pencil size={16} /> Edit
              </button>
              <button
                onClick={() => removeWork(view)}
                className="flex items-center gap-1.5 border border-red-200 text-red-600 hover:bg-red-50 text-sm rounded-lg px-3 py-2"
              >
                <Trash2 size={16} />
              </button>
            </div>

            <h3 className="font-semibold text-sm mt-5 mb-2">Payment history ({viewTx.length})</h3>
            {viewTx.length === 0 ? (
              <p className="text-xs text-slate-400">No payments yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {viewTx.map((t) => (
                  <li key={t.id} className="py-2 flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p>{t.type === 'refund' ? 'Refund' : 'Payment'} · {t.method}</p>
                      <p className="text-xs text-slate-400 truncate">
                        {fmtDate(t.date)}{t.note ? ` · ${t.note}` : ''}
                      </p>
                    </div>
                    <span className={`font-semibold whitespace-nowrap ${t.type === 'refund' ? 'text-red-600' : 'text-green-600'}`}>
                      {t.type === 'refund' ? '-' : '+'}{money(t.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-slate-400 mt-2">
              Entered a wrong amount? Record a refund for it, then add the correct payment.
              Old records are never changed.
            </p>

            <DocumentsBox app={view} docs={viewDocs} />
          </div>
        )}
      </Modal>

      {/* ---------- Add / edit work ---------- */}
      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'Edit Work' : 'Add New Work'}>
        <form onSubmit={saveWork} className="space-y-4" noValidate>
          {editing ? (
            <div className="text-sm bg-slate-50 rounded-lg p-3">
              Client: <b>{editing.clientName}</b>
            </div>
          ) : (
            <Field label="Client *" error={errors.clientId}>
              <input
                value={clientSearch}
                onChange={(e) => setClientSearch(e.target.value)}
                placeholder="Type to search client..."
                className={inputCls + ' mb-2'}
              />
              <select value={form.clientId} onChange={(e) => onClientChange(e.target.value)} className={inputCls}>
                <option value="">Select client</option>
                {clientOptions.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} - {c.mobile}</option>
                ))}
              </select>
              {clients.length === 0 && (
                <p className="text-xs text-amber-600 mt-1">
                  No clients yet. <Link to="/clients?add=1" className="underline">Add a client first.</Link>
                </p>
              )}
            </Field>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field label="Work type *" error={errors.workTypeId}>
              <select value={form.workTypeId} onChange={(e) => setF('workTypeId', e.target.value)} className={inputCls}>
                <option value="">Select</option>
                {sortedTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Field>
            <Field label="Entry date *" error={errors.entryDate}>
              <input type="date" value={form.entryDate} onChange={(e) => setF('entryDate', e.target.value)} className={inputCls} />
            </Field>
          </div>

          {!formType && (
            <p className="text-xs text-slate-400">Select a work type to see its fields.</p>
          )}

          {has('applicationNumber') && (
            <Field label="Application number" error={errors.applicationNumber}>
              <input value={form.applicationNumber} onChange={(e) => setF('applicationNumber', e.target.value)} className={inputCls} />
            </Field>
          )}
          {has('dob') && (
            <Field label="Date of birth" error={errors.dob}>
              <input type="date" value={form.dob} max={todayStr()} onChange={(e) => setF('dob', e.target.value)} className={inputCls} />
            </Field>
          )}
          {(has('webNumber') || has('pinNumber')) && (
            <div className="grid grid-cols-2 gap-3">
              {has('webNumber') && (
                <Field label="Web number">
                  <input value={form.webNumber} onChange={(e) => setF('webNumber', e.target.value)} className={inputCls} />
                </Field>
              )}
              {has('pinNumber') && (
                <Field label="PIN / reference number">
                  <input value={form.pinNumber} onChange={(e) => setF('pinNumber', e.target.value)} className={inputCls} />
                </Field>
              )}
            </div>
          )}

          {(formType?.customFields || []).map((label) => (
            <Field key={label} label={label}>
              <input
                value={form.extra?.[label] || ''}
                onChange={(e) =>
                  setForm((p) => ({ ...p, extra: { ...p.extra, [label]: e.target.value } }))
                }
                className={inputCls}
              />
            </Field>
          ))}

          <Field label="Status">
            <select value={form.status} onChange={(e) => setF('status', e.target.value)} className={inputCls}>
              {STATUSES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Total service amount *" error={errors.totalAmount}>
              <input
                type="number" min="0" step="0.01" inputMode="decimal"
                value={form.totalAmount}
                onChange={(e) => setF('totalAmount', e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Profit (your service charge)" error={errors.profit}>
              <input
                type="number" min="0" step="0.01" inputMode="decimal"
                value={form.profit}
                onChange={(e) => setF('profit', e.target.value)}
                placeholder="0"
                className={inputCls}
              />
            </Field>
          </div>

          {!editing && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Amount received now" error={errors.advance}>
                <input
                  type="number" min="0" step="0.01" inputMode="decimal"
                  value={form.advance}
                  onChange={(e) => setF('advance', e.target.value)}
                  placeholder="0"
                  className={inputCls}
                />
              </Field>
              <Field label="Payment method">
                <select value={form.method} onChange={(e) => setF('method', e.target.value)} className={inputCls}>
                  {METHODS.map((m) => <option key={m}>{m}</option>)}
                </select>
              </Field>
            </div>
          )}

          <div className="bg-slate-50 rounded-lg p-3 text-sm space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-500">Government fee / cost (total - profit)</span>
              <span className="font-semibold">{money(Math.max(previewCost, 0))}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">
                {editing ? `Already received ${money(editing.paid)}. Remaining balance` : 'Remaining balance'}
              </span>
              <span className={`font-bold ${previewBalance > 0 ? 'text-red-600' : 'text-green-600'}`}>
                {money(Math.max(previewBalance, 0))}
              </span>
            </div>
          </div>

          <Field label="Notes">
            <textarea rows={2} value={form.notes} onChange={(e) => setF('notes', e.target.value)} className={inputCls} />
          </Field>

          <button
            type="submit"
            disabled={saving}
            className="w-full bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white font-medium rounded-lg py-2.5"
          >
            {saving ? 'Saving...' : editing ? 'Save changes' : 'Add work'}
          </button>
        </form>
      </Modal>

      {/* ---------- Payment / refund ---------- */}
      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title={payForm.type === 'refund' ? 'Record Refund' : 'Record Payment'}
      >
        <form onSubmit={savePayment} className="space-y-4" noValidate>
          <div className="grid grid-cols-2 gap-2">
            {[['payment', 'Payment received'], ['refund', 'Refund given']].map(([v, label]) => (
              <button
                key={v}
                type="button"
                onClick={() => setP('type', v)}
                className={`rounded-lg py-2 text-sm font-medium border ${
                  payForm.type === v
                    ? v === 'refund'
                      ? 'bg-red-600 text-white border-red-600'
                      : 'bg-green-600 text-white border-green-600'
                    : 'bg-white text-slate-600 border-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <Field label="Work *" error={payErrors.applicationId}>
            <input
              value={paySearch}
              onChange={(e) => setPaySearch(e.target.value)}
              placeholder="Type client name to search..."
              className={inputCls + ' mb-2'}
            />
            <select value={payForm.applicationId} onChange={(e) => setP('applicationId', e.target.value)} className={inputCls}>
              <option value="">Select work</option>
              {payOptions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.clientName} - {r.workTypeName}
                  {r.applicationNumber ? ` (${r.applicationNumber})` : ''} - Balance {money(Math.max(r.balance, 0))}
                </option>
              ))}
            </select>
          </Field>

          {payRow && (
            <div className="bg-slate-50 rounded-lg p-3 text-sm grid grid-cols-3 gap-2 text-center">
              <div><p className="text-xs text-slate-500">Total</p><b>{money(payRow.total)}</b></div>
              <div><p className="text-xs text-slate-500">Received</p><b className="text-green-600">{money(payRow.paid)}</b></div>
              <div><p className="text-xs text-slate-500">Balance</p><b className="text-red-600">{money(Math.max(payRow.balance, 0))}</b></div>
            </div>
          )}

          <Field label="Amount *" error={payErrors.amount}>
            <div className="flex gap-2">
              <input
                type="number" min="0" step="0.01" inputMode="decimal"
                value={payForm.amount}
                onChange={(e) => setP('amount', e.target.value)}
                className={inputCls}
              />
              {payRow && payForm.type === 'payment' && payRow.balance > 0 && (
                <button
                  type="button"
                  onClick={() => setP('amount', String(payRow.balance))}
                  className="shrink-0 border border-slate-300 rounded-lg px-3 text-xs hover:bg-slate-50"
                >
                  Full balance
                </button>
              )}
            </div>
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Date *" error={payErrors.date}>
              <input type="date" value={payForm.date} max={todayStr()} onChange={(e) => setP('date', e.target.value)} className={inputCls} />
            </Field>
            <Field label="Method">
              <select value={payForm.method} onChange={(e) => setP('method', e.target.value)} className={inputCls}>
                {METHODS.map((m) => <option key={m}>{m}</option>)}
              </select>
            </Field>
          </div>

          <Field label={payForm.type === 'refund' ? 'Reason for refund *' : 'Note'} error={payErrors.note}>
            <input value={payForm.note} onChange={(e) => setP('note', e.target.value)} className={inputCls} />
          </Field>

          <button
            type="submit"
            disabled={paying}
            className={`w-full disabled:opacity-60 text-white font-medium rounded-lg py-2.5 ${
              payForm.type === 'refund' ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'
            }`}
          >
            {paying ? 'Saving...' : payForm.type === 'refund' ? 'Save refund' : 'Save payment'}
          </button>
        </form>
      </Modal>

      <TypesManager
        open={typesOpen}
        onClose={() => setTypesOpen(false)}
        types={sortedTypes}
        onLoadDefaults={loadDefaults}
      />
    </div>
  )
}