export const MODULES = [
  { path: '/admin', label: 'Admin', roles: ['admin'] },
  { path: '/production', label: 'Production', roles: ['admin', 'site_manager', 'production'] },
  { path: '/station', label: 'Station', roles: ['admin', 'site_manager', 'production'] },
  { path: '/schedule', label: 'Schedule', roles: ['admin', 'site_manager', 'production'] },
  { path: '/dispatch', label: 'Dispatch', roles: ['admin', 'site_manager', 'dispatch'] },
  { path: '/stock', label: 'Stock', roles: ['admin', 'site_manager', 'stock'] },
  { path: '/invoicing', label: 'Invoicing', roles: ['admin', 'invoicing'] },
  { path: '/staff', label: 'Staff', roles: ['admin', 'site_manager'] },
  { path: '/users', label: 'Users', roles: ['admin'] },
]

export const SITE_NAMES = {
  newcastle: 'Newcastle',
  isithebe: 'Isithebe',
}

export const ROLE_LABELS = {
  admin: 'Admin',
  site_manager: 'Site Manager',
  production: 'Production',
  dispatch: 'Dispatch',
  stock: 'Stock',
  invoicing: 'Invoicing',
}

export function modulesFor(role) {
  return MODULES.filter((m) => m.roles.includes(role))
}

export function homeFor(role) {
  const list = modulesFor(role)
  return list.length ? list[0].path : '/login'
}