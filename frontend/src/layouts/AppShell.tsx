import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  BedDouble,
  Bell,
  Building2,
  CalendarClock,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  CornerDownLeft,
  FileBarChart2,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ScrollText,
  Search,
  Settings,
  ShieldCheck,
  Siren,
  Sliders,
  Sparkles,
  Stethoscope,
  TrendingUp,
  UserCircle,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { DEPARTMENT_NAMES, ROLE_DISPLAY_NAMES } from '../types';
import {
  getNavForRole,
  getQuickJumpForRole,
  resolveActiveNavItem,
  resolveSubLabel,
} from '../utils/navigation';

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  Building2,
  ClipboardList,
  BedDouble,
  Users,
  CalendarClock,
  Package,
  Activity,
  TrendingUp,
  Siren,
  Sliders,
  Sparkles,
  Stethoscope,
  UserCog,
  ShieldCheck,
  Bell,
  FileBarChart2,
  ScrollText,
  Settings,
  UserCircle,
};

const SIDEBAR_STORAGE_KEY = 'medsync_sidebar_collapsed';

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [paletteIdx, setPaletteIdx] = useState(0);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const userMenuRef = useRef<HTMLDivElement>(null);
  const paletteInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, String(collapsed));
    } catch {
      // ignore storage errors
    }
  }, [collapsed]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 6);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Global shortcuts: Ctrl+K / Cmd+K Quick Jump, Escape closes overlays
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        setPaletteQuery('');
        setPaletteIdx(0);
      } else if (e.key === 'Escape') {
        setPaletteOpen(false);
        setUserMenuOpen(false);
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (paletteOpen) {
      const id = window.setTimeout(() => paletteInputRef.current?.focus(), 20);
      return () => window.clearTimeout(id);
    }
  }, [paletteOpen]);

  useEffect(() => {
    if (!userMenuOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (!userMenuRef.current?.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [userMenuOpen]);

  useEffect(() => {
    setMobileOpen(false);
    setUserMenuOpen(false);
    setPaletteOpen(false);
  }, [location.pathname]);

  if (!user) return null;

  const sidebarNavItems = getNavForRole(user.role);
  const quickJumpItems = getQuickJumpForRole(user.role);
  const groups = Array.from(new Set(sidebarNavItems.map((i) => i.group)));
  const activeNav = resolveActiveNavItem(user.role, location.pathname);
  const subLabel = resolveSubLabel(user.role, location.pathname);
  const showSubCrumb = subLabel && activeNav && subLabel !== activeNav.label;

  const paletteMatches = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase();
    if (!q) return quickJumpItems;
    return quickJumpItems.filter(
      (i) =>
        i.label.toLowerCase().includes(q) ||
        i.group.toLowerCase().includes(q) ||
        i.path.toLowerCase().includes(q)
    );
  }, [quickJumpItems, paletteQuery]);

  // Simplified mobile bottom bar (role-safe)
  const mobileBottomItems = useMemo(() => {
    const candidates = [
      { path: '/dashboard', match: ['/dashboard', '/departments'], label: 'Dashboard', icon: 'LayoutDashboard' },
      { path: '/admissions', match: ['/operations', '/admissions', '/beds', '/staff', '/doctors', '/shifts'], label: 'Operations', icon: 'ClipboardList' },
      {
        path: user.role === 'medical_staff' ? '/equipment' : '/inventory',
        match: ['/resources', '/inventory', '/equipment'],
        label: user.role === 'medical_staff' ? 'Equipment' : 'Resources',
        icon: user.role === 'medical_staff' ? 'Activity' : 'Package',
      },
      { path: '/alerts', match: ['/alerts'], label: 'Alerts', icon: 'Bell' },
    ];
    return candidates;
  }, [user.role]);

  const handleLogout = async () => {
    setUserMenuOpen(false);
    await logout();
    navigate('/login');
  };

  const handlePaletteKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setPaletteIdx((i) => Math.min(Math.max(paletteMatches.length - 1, 0), i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setPaletteIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && paletteMatches[paletteIdx]) {
      e.preventDefault();
      navigate(paletteMatches[paletteIdx].path);
      setPaletteOpen(false);
    }
  };

  const deptLabel = user.departmentId
    ? DEPARTMENT_NAMES[user.departmentId] || user.departmentId
    : 'Hospital-Wide';

  const initials = user.name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

  const renderSidebarContent = (isMobile = false) => {
    const compact = collapsed && !isMobile;
    return (
      <div className="flex h-full w-full flex-col bg-[#10243A] text-white select-none">
        {/* Brand Masthead */}
        <div
          className={`flex h-[68px] shrink-0 items-center border-b border-white/12 ${
            compact ? 'justify-center px-2' : 'justify-between px-5'
          }`}
        >
          <Link
            to="/dashboard"
            className="flex items-center gap-3 min-w-0"
            onClick={() => setMobileOpen(false)}
          >
            <img
              src="/assets/medsync-logo-white.png"
              alt="MedSync"
              className="h-9 w-9 shrink-0 object-contain"
            />
            {!compact && (
              <div className="min-w-0 leading-tight">
                <p className="truncate text-[18px] font-bold tracking-[-0.02em] text-white">
                  MedSync
                </p>
                <p className="truncate text-[11px] font-semibold tracking-[0.04em] text-[#8CD0CC]">
                  by GARUD
                </p>
              </div>
            )}
          </Link>
          {isMobile && (
            <button
              type="button"
              aria-label="Close navigation"
              onClick={() => setMobileOpen(false)}
              className="rounded p-1.5 text-white/75 hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Clean Simplified Navigation — 4 calm groups, at most 8 items */}
        <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6" aria-label="Main Navigation">
          {groups.map((group) => {
            const groupItems = sidebarNavItems.filter((i) => i.group === group);
            return (
              <div key={group} className="space-y-1">
                {!compact && (
                  <p className="px-3 pb-1 text-[10.5px] font-bold uppercase tracking-[0.08em] text-white/45">
                    {group}
                  </p>
                )}
                <ul className="space-y-0.5">
                  {groupItems.map((item) => {
                    const Icon = ICONS[item.icon] || LayoutDashboard;
                    const active = activeNav?.label === item.label;
                    return (
                      <li key={item.label} className="relative group/item">
                        <Link
                          to={item.path}
                          onClick={() => setMobileOpen(false)}
                          aria-current={active ? 'page' : undefined}
                          className={`relative flex items-center gap-3 rounded-[6px] py-[10px] text-[13.5px] transition-colors ${
                            compact ? 'justify-center px-2' : 'px-3'
                          } ${
                            active
                              ? 'bg-[#176B87] font-semibold text-white'
                              : 'font-medium text-white/78 hover:bg-white/[0.08] hover:text-white'
                          }`}
                        >
                          {active && !compact && (
                            <span className="ms-nav-accent absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-[#8CD0CC]" />
                          )}
                          <Icon
                            className={`h-[17px] w-[17px] shrink-0 transition-transform duration-150 ${
                              active
                                ? 'text-white'
                                : 'text-white/62 group-hover/item:text-white group-hover/item:scale-[1.06]'
                            }`}
                          />
                          {!compact && <span className="truncate">{item.label}</span>}
                        </Link>

                        {compact && (
                          <span
                            role="tooltip"
                            className="pointer-events-none absolute left-[calc(100%+10px)] top-1/2 -translate-y-1/2 z-50 whitespace-nowrap rounded-[5px] bg-[#0B1928] border border-white/15 px-2.5 py-1.5 text-[12px] font-semibold text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover/item:opacity-100"
                          >
                            {item.label}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>

        {/* Bottom Collapse Toggle + Hospital Attribution */}
        <div className="shrink-0 border-t border-white/12 bg-[#0B1928]">
          {!isMobile && (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              className={`hidden lg:flex w-full items-center border-b border-white/10 py-2.5 text-[12px] font-semibold text-white/65 hover:bg-white/[0.05] hover:text-white ${
                compact ? 'justify-center px-0' : 'justify-between px-4'
              }`}
              title={compact ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {!compact && <span>Collapse Menu</span>}
              {compact ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            </button>
          )}
          <div className={`flex items-center gap-2.5 py-3 ${compact ? 'justify-center px-2' : 'px-4'}`}>
            <img
              src="/assets/blount-logo-white.png"
              alt="Blount Memorial Foundation Hospital"
              className="h-7 w-7 shrink-0 object-contain"
            />
            {!compact && (
              <div className="min-w-0 flex-1 leading-tight">
                <p className="truncate text-[11.5px] font-semibold text-white/92">Blount Memorial</p>
                <p className="truncate text-[10.5px] font-medium text-white/55">Foundation Hospital</p>
              </div>
            )}
            {!compact && (
              <img
                src="/assets/garud-logo.png"
                alt="GARUD"
                className="h-7 w-7 shrink-0 object-contain"
              />
            )}
          </div>
        </div>
      </div>
    );
  };

  const pageTitle = activeNav?.label || subLabel || 'Dashboard';

  return (
    <div className="ms-shell min-h-screen w-full bg-[#F5F5F0] overflow-x-hidden">
      {/* Fixed Desktop Sidebar */}
      <aside
        className={`hidden lg:flex fixed inset-y-0 left-0 z-40 border-r border-[#08131F] transition-[width] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          collapsed ? 'w-[70px]' : 'w-[248px]'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="ms-backdrop-in fixed inset-0 bg-[#0B1928]/65"
            onClick={() => setMobileOpen(false)}
          />
          <div className="ms-drawer-in relative z-10 w-[264px] max-w-[85vw] h-full">
            {renderSidebarContent(true)}
          </div>
        </div>
      )}

      {/* Main Content Wrapper */}
      <div
        className={`flex min-h-screen flex-col transition-[padding-left] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          collapsed ? 'lg:pl-[70px]' : 'lg:pl-[248px]'
        }`}
      >
        {/* Topbar */}
        <header
          className={`sticky top-0 z-30 flex h-[68px] shrink-0 items-center justify-between gap-3 border-b px-4 sm:px-6 lg:px-7 transition-[background-color,border-color,box-shadow] duration-200 ${
            scrolled
              ? 'bg-white border-[#CFD4CE] shadow-[0_3px_12px_rgba(16,36,58,0.06)]'
              : 'bg-[#F5F5F0] border-[#D9DDD6]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
              className="flex lg:hidden h-9 w-9 shrink-0 items-center justify-center rounded-[5px] border border-[#CFD4CE] bg-white text-[#10243A] hover:border-[#10243A]"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <nav
                aria-label="Breadcrumb"
                className="hidden sm:flex items-center gap-1.5 text-[11.5px] font-medium text-[#5C6B77]"
              >
                <Link to="/dashboard" className="hover:text-[#10243A] font-semibold">
                  MedSync
                </Link>
                {activeNav && (
                  <>
                    <ChevronRight className="h-3 w-3 text-[#99A3AC]" />
                    <span className="truncate">{activeNav.group}</span>
                  </>
                )}
                {showSubCrumb && (
                  <>
                    <ChevronRight className="h-3 w-3 text-[#99A3AC]" />
                    <span className="font-semibold text-[#10243A] truncate">{subLabel}</span>
                  </>
                )}
                <ChevronRight className="h-3 w-3 text-[#99A3AC]" />
                <span className="font-semibold text-[#176B87] truncate">{deptLabel}</span>
              </nav>
              <h1 className="truncate text-[19px] sm:text-[21px] font-bold leading-tight text-[#10243A]">
                {pageTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setPaletteOpen(true);
                setPaletteQuery('');
                setPaletteIdx(0);
              }}
              aria-label="Quick search navigation"
              className="inline-flex h-9 items-center gap-2 rounded-[5px] border border-[#CFD4CE] bg-white px-2.5 md:px-3 text-[12.5px] font-medium text-[#4A5A67] hover:border-[#10243A] hover:text-[#10243A]"
            >
              <Search className="h-4 w-4 shrink-0" />
              <span className="hidden md:inline">Jump to...</span>
              <span className="hidden xl:inline-block rounded-[3px] border border-[#D9DDD6] bg-[#F5F5F0] px-1.5 py-0.5 text-[10px] font-semibold text-[#5C6B77]">
                Ctrl K
              </span>
            </button>

            <Link
              to="/alerts"
              aria-label="Alerts & Notifications"
              title="Alerts"
              className="flex h-9 w-9 items-center justify-center rounded-[5px] border border-[#CFD4CE] bg-white text-[#4A5A67] hover:border-[#10243A] hover:text-[#10243A]"
            >
              <Bell className="h-[16px] w-[16px]" />
            </Link>

            {/* Topbar Account Menu */}
            <div ref={userMenuRef} className="relative border-l border-[#D9DDD6] pl-2.5 sm:pl-3">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={userMenuOpen}
                onClick={() => setUserMenuOpen((v) => !v)}
                className="flex items-center gap-2.5 rounded-[6px] px-1.5 py-1 hover:bg-black/[0.04]"
              >
                <div className="hidden md:block text-right leading-tight">
                  <p className="text-[13px] font-semibold text-[#10243A] max-w-[155px] truncate">
                    {user.name}
                  </p>
                  <p className="text-[11px] font-medium text-[#5C6B77]">
                    {ROLE_DISPLAY_NAMES[user.role]}
                  </p>
                </div>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#10243A] text-[12px] font-bold text-white">
                  {initials}
                </span>
                <ChevronDown
                  className={`hidden sm:block h-3.5 w-3.5 text-[#5C6B77] transition-transform duration-150 ${
                    userMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {userMenuOpen && (
                <div
                  role="menu"
                  className="ms-dropdown-menu absolute right-0 top-[calc(100%+8px)] w-60 rounded-[10px] border border-[#C5CCC6] bg-white shadow-[0_14px_32px_rgba(16,36,58,0.14)] overflow-hidden z-50"
                >
                  <div className="border-b border-[#E7EAE4] bg-[#FAFAF7] px-4 py-3">
                    <p className="text-[13.5px] font-bold text-[#10243A] truncate">{user.name}</p>
                    <p className="text-[11.5px] font-medium text-[#5C6B77] truncate">{user.email}</p>
                    <p className="mt-1 text-[11px] font-semibold text-[#176B87]">
                      {ROLE_DISPLAY_NAMES[user.role]} · {deptLabel}
                    </p>
                  </div>
                  <div className="p-1.5 space-y-0.5">
                    <Link
                      to="/profile"
                      role="menuitem"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-[5px] px-3 py-2 text-[13px] font-semibold text-[#14222F] hover:bg-[#F5F5F0]"
                    >
                      <UserCircle className="h-4 w-4 text-[#5C6B77]" />
                      <span>My Profile</span>
                    </Link>
                    <Link
                      to="/alerts"
                      role="menuitem"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-[5px] px-3 py-2 text-[13px] font-semibold text-[#14222F] hover:bg-[#F5F5F0]"
                    >
                      <Bell className="h-4 w-4 text-[#5C6B77]" />
                      <span>Alerts &amp; Notifications</span>
                    </Link>
                    <div className="my-1 border-t border-[#E7EAE4]" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2.5 rounded-[5px] px-3 py-2 text-[13px] font-semibold text-[#A93636] hover:bg-[#FDF2F2]"
                    >
                      <LogOut className="h-4 w-4" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 w-full max-w-[1580px] mx-auto px-4 py-6 pb-24 lg:pb-7 sm:px-6 lg:px-7 min-w-0">
          {children}
        </main>

        {/* Footer */}
        <footer className="mt-auto border-t border-[#D9DDD6] bg-[#EFEFE9] px-4 py-5 pb-24 lg:pb-5 sm:px-6 lg:px-7">
          <div className="mx-auto flex max-w-[1580px] flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-[12px] text-[#4A5A67]">
            <div className="flex items-center gap-3.5">
              <img
                src="/assets/garud-logo.png"
                alt="GARUD"
                className="h-8 w-8 shrink-0 object-contain"
              />
              <div className="space-y-0.5">
                <p className="font-bold text-[#10243A]">
                  MedSync by GARUD · Blount Memorial Foundation Hospital
                </p>
                <p className="font-medium text-[#5C6B77]">
                  Smarter Resources. Better Hospital Operations. Developed by GARUD.
                </p>
              </div>
            </div>
            <div className="sm:text-right space-y-0.5">
              <p className="font-semibold text-[#10243A]">© 2026 MedSync. All Rights Reserved.</p>
              <p className="text-[11.5px] font-medium text-[#5C6B77]">
                Private &amp; Role-Restricted Platform. Authorized Hospital Personnel Only.
              </p>
            </div>
          </div>
        </footer>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile quick navigation"
        className="fixed bottom-0 inset-x-0 z-30 flex lg:hidden border-t border-[#CFD4CE] bg-white"
      >
        {mobileBottomItems.map((item) => {
          const Icon = ICONS[item.icon] || LayoutDashboard;
          const active = item.match.includes(location.pathname);
          return (
            <Link
              key={item.path}
              to={item.path}
              className={`flex flex-1 flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-semibold ${
                active
                  ? 'text-[#10243A] border-t-2 border-[#168C83] -mt-px'
                  : 'text-[#667582]'
              }`}
            >
              <Icon className="h-[18px] w-[18px]" />
              <span>{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="flex flex-1 flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-semibold text-[#667582]"
        >
          <Menu className="h-[18px] w-[18px]" />
          <span>Menu</span>
        </button>
      </nav>

      {/* Quick Jump Command Palette (Ctrl+K / Cmd+K) — searches hubs & individual tabs */}
      {paletteOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-start justify-center px-4 pt-[12vh]"
          role="dialog"
          aria-modal="true"
          aria-label="Quick navigation search"
        >
          <div
            className="ms-backdrop-in fixed inset-0 bg-[#0B1928]/55"
            onClick={() => setPaletteOpen(false)}
          />
          <div className="ms-panel-in relative z-10 w-full max-w-lg rounded-[12px] border border-[#B9C2BA] bg-white shadow-[0_24px_56px_rgba(16,36,58,0.22)] overflow-hidden">
            <div className="flex items-center gap-3 border-b border-[#E3E6E0] px-4 py-3">
              <Search className="h-4.5 w-4.5 text-[#5C6B77] shrink-0" />
              <input
                ref={paletteInputRef}
                type="text"
                value={paletteQuery}
                onChange={(e) => {
                  setPaletteQuery(e.target.value);
                  setPaletteIdx(0);
                }}
                onKeyDown={handlePaletteKey}
                placeholder="Jump to any page or tab..."
                className="flex-1 !border-0 !shadow-none !p-0 text-[14.5px] font-medium text-[#10243A] focus:!ring-0"
              />
              <button
                type="button"
                onClick={() => setPaletteOpen(false)}
                className="rounded-[4px] border border-[#D9DDD6] px-2 py-0.5 text-[11px] font-semibold text-[#5C6B77] hover:text-[#10243A]"
              >
                Esc
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto p-2">
              {paletteMatches.length === 0 ? (
                <p className="py-8 text-center text-[13px] font-medium text-[#667582]">
                  No authorized pages match &ldquo;{paletteQuery}&rdquo;.
                </p>
              ) : (
                paletteMatches.map((item, idx) => {
                  const Icon = ICONS[item.icon] || LayoutDashboard;
                  const selected = idx === paletteIdx;
                  return (
                    <button
                      key={`${item.path}-${item.label}`}
                      type="button"
                      onMouseEnter={() => setPaletteIdx(idx)}
                      onClick={() => {
                        navigate(item.path);
                        setPaletteOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-3 rounded-[6px] px-3 py-2.5 text-left ${
                        selected ? 'bg-[#10243A] text-white' : 'text-[#14222F] hover:bg-[#F5F5F0]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Icon className={`h-4 w-4 shrink-0 ${selected ? 'text-[#8CD0CC]' : 'text-[#5C6B77]'}`} />
                        <div className="min-w-0">
                          <p className="text-[13.5px] font-semibold truncate">{item.label}</p>
                          <p className={`text-[11px] font-medium ${selected ? 'text-white/70' : 'text-[#667582]'}`}>
                            {item.group}
                          </p>
                        </div>
                      </div>
                      {selected && <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-white/80" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
