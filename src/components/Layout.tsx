import { NavLink, Outlet } from 'react-router-dom'
import { supabase } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export const navItems = [
  ['/', 'Dashboard'],
  ['/accounts', 'Accounts'],
  ['/investments', 'Investments'],
  ['/transactions', 'Transactions'],
  ['/statements', 'Statements'],
  ['/budget', 'Budget'],
  ['/income-tax', 'Income & Tax'],
  ['/pensions', 'Pensions'],
  ['/wealth', 'Wealth Model'],
  ['/student-loans', 'Student Loans'],
  ['/fx', 'FX'],
  ['/settings', 'Settings'],
] as const

export function Layout() {
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <nav
        aria-label="Main"
        className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-white p-2 md:w-44 md:shrink-0 md:flex-col md:border-r md:border-b-0"
      >
        {navItems.map(([to, label]) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              cn('whitespace-nowrap rounded-md px-3 py-2 text-sm', isActive ? 'bg-slate-900 text-white' : 'hover:bg-slate-100')
            }
          >
            {label}
          </NavLink>
        ))}
        <Button variant="ghost" size="sm" className="md:mt-auto" onClick={() => supabase.auth.signOut()}>
          Sign out
        </Button>
      </nav>
      <main className="min-w-0 flex-1 p-4 md:p-5">
        <Outlet />
      </main>
    </div>
  )
}
