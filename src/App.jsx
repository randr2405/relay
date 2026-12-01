import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import { homeFor } from './lib/modules'
import Layout from './components/Layout'
import ProtectedRoute from './components/ProtectedRoute'
import Login from './pages/Login'
import ModulePage from './pages/ModulePage'

function Home() {
  const { profile } = useAuth()
  return <Navigate to={homeFor(profile.role)} replace />
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Home />} />
        <Route
          path="/admin"
          element={
            <ProtectedRoute roles={['admin']}>
              <ModulePage title="Admin" description="Both factories, profitability, users." />
            </ProtectedRoute>
          }
        />
        <Route
          path="/production"
          element={
            <ProtectedRoute roles={['admin', 'site_manager', 'production']}>
              <ModulePage title="Production" description="Live output and scoreboard." />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dispatch"
          element={
            <ProtectedRoute roles={['admin', 'site_manager', 'dispatch']}>
              <ModulePage title="Dispatch" description="Queue, received, shipped, remaining." />
            </ProtectedRoute>
          }
        />
        <Route
          path="/stock"
          element={
            <ProtectedRoute roles={['admin', 'site_manager', 'stock']}>
              <ModulePage title="Stock" description="Items, movements, reorder levels." />
            </ProtectedRoute>
          }
        />
        <Route
          path="/invoicing"
          element={
            <ProtectedRoute roles={['admin', 'invoicing']}>
              <ModulePage title="Invoicing" description="Invoice imports and costs." />
            </ProtectedRoute>
          }
        />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}