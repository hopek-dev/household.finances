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
          isActive ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/30' : 'text-slate-600 hover:bg-white/8 hover:text-slate-900',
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
  // Which item of the floating bar is lit: the page's own tab, or More while its sheet is open or the page is not a tab.
  const tab = phoneTabs.indexOf(pathname as Path)
  const highlight = more ? phoneTabs.length : tab >= 0 ? tab : -1

  return (
    <div className="min-h-screen md:flex">
      {/* Phone: title bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-white/8 bg-surface/70 px-4 py-2 backdrop-blur-xl md:hidden">
        <Brand />
        <span className="text-sm text-slate-500">{labels[pathname as Path]}</span>
      </header>

      {/* Tablet: icon rail. Desktop: full sidebar. */}
      <nav aria-label="Main" className="sticky top-0 hidden h-screen w-16 shrink-0 flex-col gap-1 overflow-y-auto border-r border-white/8 bg-surface/70 p-2 backdrop-blur-xl md:flex lg:w-56 lg:p-3">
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
        <button type="button" onClick={signOut} title="Sign out" className="mt-auto flex min-h-10 items-center justify-center gap-3 rounded-xl px-3 text-sm font-medium text-slate-600 hover:bg-white/8 lg:justify-start">
          <LogOut aria-hidden className="size-4.5" />
          <span className="sr-only lg:not-sr-only">Sign out</span>
        </button>
      </nav>

      <main ref={main} className="mx-auto w-full max-w-[1600px] min-w-0 flex-1 px-3 pt-4 pb-32 sm:px-5 md:pb-8 lg:px-8 lg:pt-6">
        <div key={pathname} className="page-in">
          <Outlet />
        </div>
      </main>

      {/* Phone: a "More" sheet that slides up, and a floating bar with a highlight that slides between items */}
      {more && (
        <div className="fixed inset-0 z-40 md:hidden">
          <button type="button" aria-label="Close menu" className="fade-in absolute inset-0 bg-black/60" onClick={() => setMore(false)} />
          <div className="sheet-up absolute inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-3xl border-t border-white/10 bg-surface p-4 pb-28 shadow-2xl">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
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
      <nav
        aria-label="Quick"
        className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-50 rounded-full border border-white/12 bg-surface/80 p-1.5 shadow-2xl shadow-black/60 backdrop-blur-xl md:hidden"
      >
        <div className="relative grid grid-cols-5">
          <span
            aria-hidden
            className="absolute inset-y-0 left-0 w-1/5 rounded-full bg-white/12 transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)]"
            style={{ transform: `translateX(${Math.max(0, highlight) * 100}%)`, opacity: highlight < 0 ? 0 : 1 }}
          />
          {phoneTabs.map((to) => {
            const Icon = icons[to]
            return (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                onClick={() => setMore(false)}
                className={({ isActive }) =>
                  cn('relative flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-medium transition-colors', isActive && !more ? 'text-white' : 'text-slate-500')
                }
              >
                <Icon aria-hidden className="size-5" />
                {labels[to]}
              </NavLink>
            )
          })}
          <button
            type="button"
            aria-expanded={more}
            onClick={() => setMore(!more)}
            className={cn('relative flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-medium transition-colors', more ? 'text-white' : 'text-slate-500')}
          >
            {more ? <X aria-hidden className="size-5" /> : <Menu aria-hidden className="size-5" />}
            More
          </button>
        </div>
      </nav>
    </div>
  )
}
