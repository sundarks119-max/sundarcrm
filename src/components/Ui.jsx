import { AlertCircle } from 'lucide-react'

export function Spinner() {
  return (
    <div className="flex justify-center py-20">
      <div className="h-10 w-10 rounded-full border-4 border-blue-200 border-t-blue-600 animate-spin" />
    </div>
  )
}

export function ErrorBox({ message }) {
  return (
    <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 flex gap-3 max-w-xl">
      <AlertCircle className="shrink-0" size={20} />
      <p className="text-sm">{message}</p>
    </div>
  )
}

// Label + input + error text
export function Field({ label, error, hint, children }) {
  return (
    <div>
      <label className="text-sm font-medium text-slate-700">{label}</label>
      <div className="mt-1">{children}</div>
      {hint && !error && <p className="text-xs text-slate-400 mt-1">{hint}</p>}
      {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
    </div>
  )
}