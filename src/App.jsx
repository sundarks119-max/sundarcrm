import { useEffect, useState } from 'react'
import { Routes, Route, Navigate, Outlet } from 'react-router-dom'
import { onAuthStateChanged, signOut } from 'firebase/auth'
import { Toaster } from 'react-hot-toast'
import { auth, OWNER_EMAIL } from './firebase'

import Sidebar from './components/Sidebar'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Clients from './pages/Clients'
import Works from './pages/Works'
import Reports from './pages/Reports'
import Notes from './pages/Notes'
import Footer from './components/Footer'

// True only if the logged-in user is the owner
const isOwner = (user) =>
  !!user?.email && !!OWNER_EMAIL &&
  user.email.toLowerCase() === OWNER_EMAIL.toLowerCase()

// Layout shown to a logged-in owner: sidebar + page content
function Layout({ user }) {
  if (!user) return <Navigate to="/login" replace />
  return (
    <div className="min-h-screen">
      <Sidebar email={user.email} />
      <main className="md:ml-64 p-4 md:p-8 pb-24 md:pb-8">
        <img src="/logo.png" alt="RTO CRM Logo" className="h-10 w-auto mb-6" />
        <Outlet />
        <Footer />
      </main>
    </div>
  )
}

export default function App() {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (u) => {
      if (u && !isOwner(u)) {
        // Not the owner: sign out immediately
        await signOut(auth)
        setUser(null)
      } else {
        setUser(u)
      }
      setLoading(false)
    })
    return unsubscribe
  }, [])

  // Show a clear message if .env is missing
  if (!OWNER_EMAIL || !import.meta.env.VITE_FIREBASE_API_KEY) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="bg-white border border-red-200 rounded-xl p-6 max-w-md">
          <h1 className="text-lg font-bold text-red-600">Setup problem</h1>
          <p className="text-slate-600 mt-2 text-sm">
            The .env file is missing or incomplete. Check that it is in the main
            rto-crm folder (next to package.json), fill all the values, then stop
            and restart <b>npm run dev</b>.
          </p>
        </div>
      </div>
    )
  }

  // Wait until Firebase tells us if someone is logged in
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="h-10 w-10 rounded-full border-4 border-blue-200 border-t-blue-600 animate-spin" />
      </div>
    )
  }

  return (
    <>
      <Toaster position="top-right" />
      <Routes>
        <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
        <Route element={<Layout user={user} />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/clients" element={<Clients />} />
          <Route path="/works" element={<Works />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/notes" element={<Notes />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  )
}