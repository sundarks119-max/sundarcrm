import { useEffect, useState } from 'react'
import { collection, onSnapshot } from 'firebase/firestore'
import { format } from 'date-fns'
import { db } from './firebase'

export const money = (n) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(n || 0)

// Avoids small decimal errors like 0.1 + 0.2
export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100

// Payment adds money, refund removes money
export const netAmount = (t) =>
  t.type === 'refund' ? -Number(t.amount || 0) : Number(t.amount || 0)

export const toMs = (v) => (v && v.toMillis ? v.toMillis() : Date.now())

export const todayStr = () => format(new Date(), 'yyyy-MM-dd')

// 2026-12-21 -> 21-12-2026
export const fmtDate = (s) => {
  if (!s || typeof s !== 'string') return '-'
  const p = s.split('-')
  return p.length === 3 ? `${p[2]}-${p[1]}-${p[0]}` : s
}

// Cleans a typed mobile number to 10 digits
export const cleanMobile = (v) => {
  let d = String(v || '').replace(/\D/g, '')
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2)
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
  return d
}

export const inputCls =
  'w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500 bg-white'

export const STATUSES = ['Not Started', 'Processing', 'Completed', 'Printed', 'Dispatched', 'Rejected']
export const METHODS = ['Cash', 'UPI']

// Old records saved as "Pending" are shown as "Not Started"
export const normStatus = (s) => (!s || s === 'Pending' ? 'Not Started' : s)

export const STATUS_STYLE = {
  'Not Started': 'bg-amber-100 text-amber-700',
  Pending: 'bg-amber-100 text-amber-700',
  Processing: 'bg-blue-100 text-blue-700',
  Completed: 'bg-green-100 text-green-700',
  Printed: 'bg-violet-100 text-violet-700',
  Dispatched: 'bg-teal-100 text-teal-700',
  Rejected: 'bg-red-100 text-red-700',
}

export const PAY_STYLE = {
  Paid: 'bg-green-100 text-green-700',
  Partial: 'bg-amber-100 text-amber-700',
  Unpaid: 'bg-red-100 text-red-700',
}

// Extra fields a work type can ask for
export const FIELD_LABELS = {
  dob: 'Date of birth',
  applicationNumber: 'Application number',
  webNumber: 'Web number',
  pinNumber: 'PIN / reference number',
}

const AW = ['applicationNumber', 'webNumber']
export const DEFAULT_TYPES = [
  { name: 'LLR', fields: ['dob', 'applicationNumber', 'webNumber', 'pinNumber'] },
  { name: 'Driving Licence', fields: ['dob', 'applicationNumber', 'webNumber', 'pinNumber'] },
  { name: 'DL Renewal', fields: ['dob', 'applicationNumber', 'webNumber'] },
  { name: 'RC Transfer', fields: AW },
  { name: 'RC Renewal', fields: AW },
  { name: 'Duplicate RC', fields: AW },
  { name: 'Address Change', fields: AW },
  { name: 'Hypothecation', fields: AW },
  { name: 'Fitness Certificate', fields: AW },
  { name: 'Other RTO Service', fields: ['dob', 'applicationNumber', 'webNumber', 'pinNumber'] },
]

// Total received per application (payments minus refunds)
export const paidMap = (transactions) => {
  const m = {}
  transactions.forEach((t) => {
    m[t.applicationId] = (m[t.applicationId] || 0) + netAmount(t)
  })
  return m
}

export const payStatus = (total, paid) => {
  if (round2(total - paid) <= 0) return 'Paid'
  return paid > 0 ? 'Partial' : 'Unpaid'
}

// Live data from Firestore: updates by itself when records change
export function useLive(names) {
  const key = names.join(',')
  const [data, setData] = useState(() =>
    Object.fromEntries(names.map((n) => [n, []]))
  )
  const [loaded, setLoaded] = useState({})
  const [error, setError] = useState('')

  useEffect(() => {
    const unsubs = key.split(',').map((name) =>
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
              ? 'Permission denied. Check the Firestore rules and the owner email.'
              : 'Could not load data. Check your internet and refresh.'
          )
        }
      )
    )
    return () => unsubs.forEach((u) => u())
  }, [key])

  const loading = !error && key.split(',').some((n) => !loaded[n])
  return { data, loading, error }
}