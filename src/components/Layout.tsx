import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  ArrowLeftRight,
  Banknote,
  ChartPie,
  FileUp,
  GraduationCap,
  LayoutDashboard,
  LineChart,
  LogOut,
  Menu,
  PiggyBank,
  Receipt,
  Settings,
  TrendingUp,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'
import { fitTables } from '@/lib/fit-tables'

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

type Path = (typeof navItems)[number][0]
const icons: Record<Path, LucideIcon> = {
  '/': LayoutDashboard,
  '/accounts': Wallet,
  '/investments': TrendingUp,
  '/transactions': ArrowLeftRight,
  '/statements': FileUp,
  '/budget': ChartPie,
  '/income-tax': Receipt,
  '/pensions': PiggyBank,
  '/wealth': LineChart,
  '/student-loans': GraduationCap,
  '/fx': Banknote,
  '/settings': Settings,
}
const labels = Object.fromEntries(navItems) as Record<Path, string>
const groups: [string, Path[]][] = [
  ['Overview', ['/', '/accounts', '/investments']],
  ['Money', ['/transactions', '/statements', '/budget', '/income-tax']],
  ['Planning', ['/pensions', '/wealth', '/student-loans']],
  ['Setup', ['/fx', '/settings']],
]
/** The pages one tap away on a phone; the rest are under "More". */
const phoneTabs: Path[] = ['/', '/accounts', '/budget', '/transactions']

const signOut = () => supabase.auth.signOut()

function Item({ to, rail, onClick }: { to: Path; rail?: boolean; onClick?: () => void }) {
  const Icon = icons[to]
  return (
    <NavLink
      to={to}
      end={to === '/'}
      onClick={onClick}
      title={labels[to]}
      className={({ isActive }) =>
        cn(
          'flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors',
          rail && 'justify-center lg:justify-start',
          isActive ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
        )
      }
    >
      <Icon aria-hidden className="size-4.5 shrink-0" />
      <span className={cn(rail && 'sr-only lg:not-sr-only')}>{labels[to]}</span>
    </NavLink>
  )
}

const Brand = ({ compact }: { compact?: boolean }) => (
  <span className="flex items-center gap-2 font-semibold tracking-tight">
    <span aria-hidden className="grid size-8 place-items-center rounded-xl bg-blue-600 text-sm text-white">
      HF
    </span>
    <span className={cn(compact && 'hidden lg:inline')}>Household Finances</span>
  </span>
)

export function Layout() {
  const [more, setMore] = useState(false)
  const { pathname } = useLocation()
  const main = useRef<HTMLElement>(null)
  useEffect(() => (main.current ? fitTables(main.current) : undefined), [])

  return (
    <div className="min-h-screen md:flex">
      {/* Phone: title bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/90 px-4 py-2 backdrop-blur md:hidden">
        <Brand />
        <span className="text-sm text-slate-500">{labels[pathname as Path]}</span>
      </header>

      {/* Tablet: icon rail. Desktop: full sidebar. */}
      <nav aria-label="Main" className="sticky top-0 hidden h-screen w-16 shrink-0 flex-col gap-1 overflow-y-auto border-r border-slate-200 bg-white p-2 md:flex lg:w-56 lg:p-3">
        <div className="mb-3 flex justify-center px-1 pt-1 lg:justify-start">
          <Brand compact />
        </div>
        {groups.map(([name, paths]) => (
          <div key={name} className="flex flex-col gap-0.5">
            <p className="mt-2 hidden px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400 lg:block">{name}</p>
            {paths.map((to) => (
              <Item key={to} to={to} rail />
            ))}
          </div>
        ))}
        <button type="button" onClick={signOut} title="Sign out" className="mt-auto flex min-h-10 items-center justify-center gap-3 rounded-xl px-3 text-sm font-medium text-slate-600 hover:bg-slate-100 lg:justify-start">
          <LogOut aria-hidden className="size-4.5" />
          <span className="sr-only lg:not-sr-only">Sign out</span>
        </button>
      </nav>

      <main ref={main} className="mx-auto w-full max-w-[1600px] min-w-0 flex-1 px-3 pt-4 pb-24 sm:px-5 md:pb-8 lg:px-8 lg:pt-6">
        <Outlet />
      </main>

      {/* Phone: bottom tabs and a "More" sheet */}
      {more && (
        <div className="fixed inset-0 z-40 md:hidden">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-slate-900/40" onClick={() => setMore(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-3xl bg-white p-4 pb-24 shadow-2xl">
            <div className="grid grid-cols-2 gap-1">
              {navItems
                .filter(([to]) => !phoneTabs.includes(to))
                .map(([to]) => (
                  <Item key={to} to={to} onClick={() => setMore(false)} />
                ))}
              <button type="button" onClick={signOut} className="flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium text-slate-600">
                <LogOut aria-hidden className="size-4.5" />
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}
      <nav aria-label="Quick" className="fixed inset-x-0 bottom-0 z-50 grid grid-cols-5 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
        {phoneTabs.map((to) => {
          const Icon = icons[to]
          return (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              onClick={() => setMore(false)}
              className={({ isActive }) => cn('flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium', isActive ? 'text-blue-600' : 'text-slate-500')}
            >
              <Icon aria-hidden className="size-5" />
              {labels[to]}
            </NavLink>
          )
        })}
        <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className={cn('flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium', more ? 'text-blue-600' : 'text-slate-500')}>
          {more ? <X aria-hidden className="size-5" /> : <Menu aria-hidden className="size-5" />}
          More
        </button>
      </nav>
    </div>
  )
}
