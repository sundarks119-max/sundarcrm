import { NavLink } from 'react-router-dom'
import { signOut } from 'firebase/auth'
import toast from 'react-hot-toast'
import { LayoutDashboard, Users, Briefcase, TrendingUp, StickyNote, LogOut } from 'lucide-react'
import { auth } from '../firebase'

const links = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/clients', label: 'Clients', icon: Users },
  { to: '/works', label: 'Works', icon: Briefcase },
  { to: '/reports', label: 'Reports', icon: TrendingUp },
    { to: '/notes', label: 'Notes', icon: StickyNote },
]

export default function Sidebar({ email }) {
  const handleLogout = async () => {
    try {
      await signOut(auth)
    } catch {
      toast.error('Could not log out. Try again.')
    }
  }

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden md:flex fixed inset-y-0 left-0 w-64 flex-col bg-slate-900 text-white">
        <div className="px-6 py-5 border-b border-slate-700">
          <h1 className="text-xl font-bold">RTO CRM</h1>
          <p className="text-xs text-slate-400 mt-1 truncate">{email}</p>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {links.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                  isActive
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800'
                }`
              }
            >
              <Icon size={18} />
              {label}
            </NavLink>
          ))}
        </nav>

        <button
          onClick={handleLogout}
          className="m-3 flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-slate-300 hover:bg-slate-800"
        >
          <LogOut size={18} />
          Log out
        </button>
      </aside>

      {/* Mobile bottom bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 flex justify-around">
        {links.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 py-2 px-3 text-xs ${
                isActive ? 'text-blue-600' : 'text-slate-500'
              }`
            }
          >
            <Icon size={20} />
            {label}
          </NavLink>
        ))}
        <button
          onClick={handleLogout}
          className="flex flex-col items-center gap-0.5 py-2 px-3 text-xs text-slate-500"
        >
          <LogOut size={20} />
          Logout
        </button>
      </nav>
    </>
  )
}