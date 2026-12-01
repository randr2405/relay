import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import { homeFor } from './lib/modules'
import Layout from './components/Layout'
import ProtectedRoute from './components/ProtectedRoute'
import Login from './pages/Login'
import Admin from './pages/Admin'
import Production from './pages/Production'
import Station from './pages/Station'
import Schedule from './pages/Schedule'
import Dispatch from './pages/Dispatch'
import Stock from './pages/Stock'
import Invoicing from './pages/Invoicing'
import Staff from './pages/Staff'
import Users from './pages/Users'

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
              <Admin />
            </ProtectedRoute>
          }
        />
        <Route
          path="/production"
          element={
            <ProtectedRoute roles={['admin', 'site_manager', 'production']}>
              <Production />
            </ProtectedRoute>
          }
        />
        <Route
          path="/station"
          element={
            <ProtectedRoute roles={['admin', 'site_manager', 'production']}>
              <Station />
            </ProtectedRoute>
          }
        />
        <Route
          path="/schedule"
          element={
            <ProtectedRoute roles={['admin', 'site_manager', 'production']}>
              <Schedule />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dispatch"
          element={
            <ProtectedRoute roles={['admin', 'site_manager', 'dispatch']}>
              <Dispatch />
            </ProtectedRoute>
          }
        />
        <Route
          path="/stock"
          element={
            <ProtectedRoute roles={['admin', 'site_manager', 'stock']}>
              <Stock />
            </ProtectedRoute>
          }
        />
        <Route
          path="/invoicing"
          element={
            <ProtectedRoute roles={['admin', 'invoicing']}>
              <Invoicing />
            </ProtectedRoute>
          }
        />
        <Route
          path="/staff"
          element={
            <ProtectedRoute roles={['admin', 'site_manager']}>
              <Staff />
            </ProtectedRoute>
          }
        />
        <Route
          path="/users"
          element={
            <ProtectedRoute roles={['admin']}>
              <Users />
            </ProtectedRoute>
          }
        />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}