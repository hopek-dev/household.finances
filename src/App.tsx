import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider, useAuth } from '@/lib/auth'
import { Layout } from '@/components/Layout'
import { Accounts } from '@/pages/Accounts'
import { Budget } from '@/pages/Budget'
import { Dashboard } from '@/pages/Dashboard'
import { Fx } from '@/pages/Fx'
import { IncomeTax } from '@/pages/IncomeTax'
import { Investments } from '@/pages/Investments'
import { Pensions } from '@/pages/Pensions'
import { Settings } from '@/pages/Settings'
import { Statements } from '@/pages/Statements'
import { StudentLoans } from '@/pages/StudentLoans'
import { Wealth } from '@/pages/Wealth'
import { Login } from '@/pages/Login'
import { Transactions } from '@/pages/Transactions'

const queryClient = new QueryClient()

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
              <Route path="/income-tax" element={<IncomeTax />} />
              <Route path="/pensions" element={<Pensions />} />
              <Route path="/student-loans" element={<StudentLoans />} />
              <Route path="/wealth" element={<Wealth />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/statements" element={<Statements />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}
