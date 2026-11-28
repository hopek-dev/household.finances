import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider, useAuth } from '@/lib/auth'
import { Layout, navItems } from '@/components/Layout'
import { Accounts } from '@/pages/Accounts'
import { Budget } from '@/pages/Budget'
import { Dashboard } from '@/pages/Dashboard'
import { Fx } from '@/pages/Fx'
import { Investments } from '@/pages/Investments'
import { Login } from '@/pages/Login'
import { Transactions } from '@/pages/Transactions'
import { Placeholder } from '@/pages/Placeholder'

const queryClient = new QueryClient()

// Phase in which each screen is delivered (see docs/plan.md).
const phases: Record<string, number> = {
  '/': 3,
  '/accounts': 3,
  '/investments': 4,
  '/transactions': 5,
  '/budget': 5,
  '/income-tax': 6,
  '/pensions': 6,
  '/wealth': 6,
  '/student-loans': 6,
  '/fx': 3,
  '/settings': 6,
}

// Screens built so far; the rest render a placeholder.
const live = new Set(['/', '/accounts', '/fx', '/investments', '/transactions', '/budget'])

function Protected() {
  const { session, loading } = useAuth()
  if (loading) return <p className="p-8">Loading…</p>
  if (!session) return <Login />
  return <Layout />
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<Protected />}>
              <Route path="/" element={<Dashboard />} />
              <Route path="/accounts" element={<Accounts />} />
              <Route path="/fx" element={<Fx />} />
              <Route path="/investments" element={<Investments />} />
              <Route path="/transactions" element={<Transactions />} />
              <Route path="/budget" element={<Budget />} />
              {navItems
                .filter(([path]) => !live.has(path))
                .map(([path, title]) => (
                  <Route key={path} path={path} element={<Placeholder title={title} phase={phases[path] ?? 0} />} />
                ))}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}
