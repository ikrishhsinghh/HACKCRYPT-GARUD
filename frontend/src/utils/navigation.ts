import type { UserRole } from '../types';

export interface NavItem {
  label: string;
  path: string;
  icon: string;
  group: string;
  roles: UserRole[];
  /** All URL paths that belong to this parent sidebar item (keeps active state synced across tabs) */
  matchPaths?: string[];
}

export interface QuickJumpItem {
  label: string;
  path: string;
  icon: string;
  group: string;
  roles: UserRole[];
}

/**
 * Simplified 8-section sidebar structure (preserving 100% of existing features via internal tabs).
 */
export const NAV_ITEMS: NavItem[] = [
  // OVERVIEW
  {
    label: 'Dashboard',
    path: '/dashboard',
    icon: 'LayoutDashboard',
    group: 'Overview',
    roles: ['main_admin', 'resource_manager', 'department_manager', 'medical_staff'],
    matchPaths: ['/dashboard', '/departments'],
  },

  // OPERATIONS
  {
    label: 'Hospital Operations',
    path: '/admissions',
    icon: 'ClipboardList',
    group: 'Operations',
    roles: ['main_admin', 'resource_manager', 'department_manager', 'medical_staff'],
    matchPaths: ['/operations', '/admissions', '/beds', '/staff', '/doctors', '/shifts'],
  },
  {
    label: 'Resources',
    path: '/inventory',
    icon: 'Package',
    group: 'Operations',
    roles: ['main_admin', 'resource_manager', 'department_manager'],
    matchPaths: ['/resources', '/inventory', '/equipment'],
  },
  {
    label: 'Equipment',
    path: '/equipment',
    icon: 'Activity',
    group: 'Operations',
    roles: ['medical_staff'],
    matchPaths: ['/resources', '/equipment'],
  },

  // INTELLIGENCE
  {
    label: 'Intelligence',
    path: '/analytics',
    icon: 'TrendingUp',
    group: 'Intelligence',
    roles: ['main_admin', 'resource_manager', 'department_manager'],
    matchPaths: ['/intelligence', '/analytics', '/emergency-forecast', '/optimization'],
  },
  {
    label: 'GARUD AI',
    path: '/garud-ai',
    icon: 'Sparkles',
    group: 'Intelligence',
    roles: ['main_admin', 'resource_manager', 'department_manager'],
    matchPaths: ['/garud-ai'],
  },

  // MANAGEMENT
  {
    label: 'Administration',
    path: '/users',
    icon: 'UserCog',
    group: 'Management',
    roles: ['main_admin', 'resource_manager'],
    matchPaths: ['/administration', '/users', '/audit-logs', '/settings'],
  },
  {
    label: 'Alerts & Notifications',
    path: '/alerts',
    icon: 'Bell',
    group: 'Management',
    roles: ['main_admin', 'resource_manager', 'department_manager', 'medical_staff'],
    matchPaths: ['/alerts'],
  },
  {
    label: 'Reports',
    path: '/reports',
    icon: 'FileBarChart2',
    group: 'Management',
    roles: ['main_admin', 'resource_manager', 'department_manager'],
    matchPaths: ['/reports'],
  },
];

/**
 * Complete direct-tab catalog for Ctrl+K Quick Jump search and breadcrumb labels.
 */
export const QUICK_JUMP_ITEMS: QuickJumpItem[] = [
  { label: 'Hospital Overview', path: '/dashboard', icon: 'LayoutDashboard', group: 'Dashboard', roles: ['main_admin'] },
  { label: 'Resource Overview', path: '/dashboard', icon: 'LayoutDashboard', group: 'Dashboard', roles: ['resource_manager'] },
  { label: 'Department Overview', path: '/dashboard', icon: 'LayoutDashboard', group: 'Dashboard', roles: ['department_manager'] },
  { label: 'My Dashboard', path: '/dashboard', icon: 'LayoutDashboard', group: 'Dashboard', roles: ['medical_staff'] },
  { label: 'All Departments', path: '/departments', icon: 'Building2', group: 'Dashboard', roles: ['main_admin', 'resource_manager'] },
  { label: 'My Department', path: '/departments', icon: 'Building2', group: 'Dashboard', roles: ['department_manager', 'medical_staff'] },

  { label: 'Admissions', path: '/admissions', icon: 'ClipboardList', group: 'Hospital Operations', roles: ['main_admin', 'resource_manager', 'department_manager', 'medical_staff'] },
  { label: 'Bed Management', path: '/beds', icon: 'BedDouble', group: 'Hospital Operations', roles: ['main_admin', 'resource_manager', 'department_manager', 'medical_staff'] },
  { label: 'Staff Directory', path: '/staff', icon: 'Users', group: 'Hospital Operations', roles: ['main_admin', 'resource_manager', 'department_manager'] },
  { label: 'Doctors', path: '/doctors', icon: 'Stethoscope', group: 'Hospital Operations', roles: ['main_admin', 'resource_manager', 'department_manager', 'medical_staff'] },
  { label: 'Shifts & Scheduling', path: '/shifts', icon: 'CalendarClock', group: 'Hospital Operations', roles: ['main_admin', 'resource_manager', 'department_manager', 'medical_staff'] },
  { label: 'Operational Overview', path: '/operations', icon: 'Building2', group: 'Hospital Operations', roles: ['main_admin', 'resource_manager', 'department_manager', 'medical_staff'] },

  { label: 'Inventory Management', path: '/inventory', icon: 'Package', group: 'Resources', roles: ['main_admin', 'resource_manager', 'department_manager'] },
  { label: 'Equipment Management', path: '/equipment', icon: 'Activity', group: 'Resources', roles: ['main_admin', 'resource_manager', 'department_manager', 'medical_staff'] },

  { label: 'Predictive Analytics', path: '/analytics', icon: 'TrendingUp', group: 'Intelligence', roles: ['main_admin', 'resource_manager', 'department_manager'] },
  { label: 'Emergency Forecast', path: '/emergency-forecast', icon: 'Siren', group: 'Intelligence', roles: ['main_admin', 'resource_manager'] },
  { label: 'Resource Optimization', path: '/optimization', icon: 'Sliders', group: 'Intelligence', roles: ['main_admin', 'resource_manager', 'department_manager'] },
  { label: 'GARUD AI', path: '/garud-ai', icon: 'Sparkles', group: 'Intelligence', roles: ['main_admin', 'resource_manager', 'department_manager'] },

  { label: 'User Management', path: '/users', icon: 'UserCog', group: 'Administration', roles: ['main_admin', 'resource_manager'] },
  { label: 'Audit Logs', path: '/audit-logs', icon: 'ScrollText', group: 'Administration', roles: ['main_admin'] },
  { label: 'System Settings', path: '/settings', icon: 'Settings', group: 'Administration', roles: ['main_admin'] },

  { label: 'Alerts & Notifications', path: '/alerts', icon: 'Bell', group: 'Management', roles: ['main_admin', 'resource_manager', 'department_manager', 'medical_staff'] },
  { label: 'Reports', path: '/reports', icon: 'FileBarChart2', group: 'Management', roles: ['main_admin', 'resource_manager', 'department_manager'] },
  { label: 'My Profile', path: '/profile', icon: 'UserCircle', group: 'Account', roles: ['main_admin', 'resource_manager', 'department_manager', 'medical_staff'] },
];

export function getNavForRole(role: UserRole): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role));
}

export function getQuickJumpForRole(role: UserRole): QuickJumpItem[] {
  return QUICK_JUMP_ITEMS.filter((item) => item.roles.includes(role));
}

export function resolveActiveNavItem(role: UserRole, pathname: string): NavItem | undefined {
  const nav = getNavForRole(role);
  return nav.find(
    (item) =>
      item.path === pathname ||
      (item.matchPaths &&
        item.matchPaths.some((m) => m === pathname || pathname.startsWith(`${m}/`)))
  );
}

export function resolveSubLabel(role: UserRole, pathname: string): string | null {
  if (/^\/users\/[^/]+\/edit$/.test(pathname)) return 'Edit User';
  const hit = getQuickJumpForRole(role).find((item) => item.path === pathname);
  return hit ? hit.label : null;
}

export function canAccessPath(role: UserRole, path: string): boolean {
  const match = QUICK_JUMP_ITEMS.find((i) => i.path === path);
  if (!match) return true;
  return match.roles.includes(role);
}
