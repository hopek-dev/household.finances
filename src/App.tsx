import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider, useAuth } from '@/lib/auth'
import { Layout, navItems } from '@/components/Layout'
import { Login } from '@/pages/Login'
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
  '/wedding': 7,
  '/settings': 3,
}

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
              {navItems.map(([path, title]) => (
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
