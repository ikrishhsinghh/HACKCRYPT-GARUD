import React from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  BedDouble,
  Building2,
  CalendarClock,
  ClipboardList,
  LayoutDashboard,
  Package,
  ScrollText,
  Settings,
  Siren,
  Sliders,
  Stethoscope,
  TrendingUp,
  UserCog,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { HubTabs, type HubTabItem } from '../../components/ui/HubTabs';
import { DashboardPage } from '../DashboardPage';
import { DepartmentsPage } from '../operations/DepartmentsPage';
import { AdmissionsPage } from '../operations/AdmissionsPage';
import { BedsPage } from '../operations/BedsPage';
import { StaffPage } from '../operations/StaffPage';
import { DoctorsPage } from '../operations/DoctorsPage';
import { ShiftsPage } from '../operations/ShiftsPage';
import { InventoryPage } from '../operations/InventoryPage';
import { EquipmentPage } from '../operations/EquipmentPage';
import { PredictiveAnalyticsPage } from '../intelligence/PredictiveAnalyticsPage';
import { OptimizationPage } from '../intelligence/OptimizationPage';
import { UsersPage } from '../admin/UsersPage';
import { AuditLogsPage } from '../admin/AuditLogsPage';
import { SettingsPage } from '../admin/SettingsPage';

/* 1. Dashboard Hub: Overview + Departments */
export const DashboardHubPage: React.FC<{ activeTab: 'overview' | 'departments' }> = ({
  activeTab,
}) => {
  const { user } = useAuth();
  const isHospitalWide = user?.role === 'main_admin' || user?.role === 'resource_manager';
  const tabs: HubTabItem[] = [
    {
      id: 'overview',
      label: isHospitalWide ? 'Hospital Overview' : 'Department Overview',
      to: '/dashboard',
      icon: LayoutDashboard,
    },
    {
      id: 'departments',
      label: isHospitalWide ? 'All Departments' : 'My Department',
      to: '/departments',
      icon: Building2,
    },
  ];

  return (
    <div>
      <HubTabs tabs={tabs} activeId={activeTab} ariaLabel="Dashboard views" />
      <div key={activeTab} className="ms-page-enter">
        {activeTab === 'departments' ? <DepartmentsPage /> : <DashboardPage />}
      </div>
    </div>
  );
};

/* 2. Hospital Operations Hub: Admissions, Beds, Staff & Doctors, Shifts, Operational Overview */
export type OperationsTab = 'admissions' | 'beds' | 'staff' | 'doctors' | 'shifts' | 'overview';

export const HospitalOperationsHubPage: React.FC<{ activeTab: OperationsTab }> = ({
  activeTab,
}) => {
  const { user } = useAuth();
  const canViewStaffDirectory =
    user?.role === 'main_admin' ||
    user?.role === 'resource_manager' ||
    user?.role === 'department_manager';

  const effectiveActiveTop =
    activeTab === 'staff' || activeTab === 'doctors' ? 'personnel' : activeTab;

  const tabs: HubTabItem[] = [
    { id: 'admissions', label: 'Admissions', to: '/admissions', icon: ClipboardList },
    { id: 'beds', label: 'Beds', to: '/beds', icon: BedDouble },
    {
      id: 'personnel',
      label: canViewStaffDirectory ? 'Staff & Doctors' : 'Doctors',
      to: canViewStaffDirectory ? '/staff' : '/doctors',
      icon: canViewStaffDirectory ? Users : Stethoscope,
    },
    { id: 'shifts', label: 'Shifts & Scheduling', to: '/shifts', icon: CalendarClock },
    { id: 'overview', label: 'Operational Overview', to: '/operations', icon: Building2 },
  ];

  const showStaffSubToggle =
    canViewStaffDirectory && (activeTab === 'staff' || activeTab === 'doctors');

  return (
    <div>
      <HubTabs tabs={tabs} activeId={effectiveActiveTop} ariaLabel="Hospital Operations views" />

      {showStaffSubToggle && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-[6px] border border-[#C5CCC6] bg-white p-0.5">
            <Link
              to="/staff"
              className={`inline-flex items-center gap-1.5 rounded-[4px] px-3.5 py-1.5 text-[12.5px] font-semibold transition-colors ${
                activeTab === 'staff'
                  ? 'bg-[#10243A] text-white'
                  : 'text-[#5C6B77] hover:text-[#10243A]'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>Staff Directory</span>
            </Link>
            <Link
              to="/doctors"
              className={`inline-flex items-center gap-1.5 rounded-[4px] px-3.5 py-1.5 text-[12.5px] font-semibold transition-colors ${
                activeTab === 'doctors'
                  ? 'bg-[#10243A] text-white'
                  : 'text-[#5C6B77] hover:text-[#10243A]'
              }`}
            >
              <Stethoscope className="h-3.5 w-3.5" />
              <span>Doctors (Permanent Timing)</span>
            </Link>
          </div>
        </div>
      )}

      <div key={activeTab} className="ms-page-enter">
        {activeTab === 'admissions' && <AdmissionsPage />}
        {activeTab === 'beds' && <BedsPage />}
        {activeTab === 'staff' && (canViewStaffDirectory ? <StaffPage /> : <DoctorsPage />)}
        {activeTab === 'doctors' && <DoctorsPage />}
        {activeTab === 'shifts' && <ShiftsPage />}
        {activeTab === 'overview' && <DepartmentsPage />}
      </div>
    </div>
  );
};

/* 3. Resources Hub: Inventory + Equipment */
export const ResourcesHubPage: React.FC<{ activeTab: 'inventory' | 'equipment' }> = ({
  activeTab,
}) => {
  const { user } = useAuth();
  const canViewInventory =
    user?.role === 'main_admin' ||
    user?.role === 'resource_manager' ||
    user?.role === 'department_manager';

  const tabs: HubTabItem[] = [
    ...(canViewInventory
      ? [{ id: 'inventory', label: 'Inventory Management', to: '/inventory', icon: Package }]
      : []),
    { id: 'equipment', label: 'Equipment Management', to: '/equipment', icon: Activity },
  ];

  const resolvedTab = activeTab === 'inventory' && !canViewInventory ? 'equipment' : activeTab;

  return (
    <div>
      <HubTabs tabs={tabs} activeId={resolvedTab} ariaLabel="Resources views" />
      <div key={resolvedTab} className="ms-page-enter">
        {resolvedTab === 'inventory' ? <InventoryPage /> : <EquipmentPage />}
      </div>
    </div>
  );
};

/* 4. Intelligence Hub: Predictive Analytics, Emergency Forecast, Resource Optimization */
export type IntelligenceTab = 'analytics' | 'emergency' | 'optimization';

export const IntelligenceHubPage: React.FC<{ activeTab: IntelligenceTab }> = ({ activeTab }) => {
  const { user } = useAuth();
  const canViewEmergency =
    user?.role === 'main_admin' || user?.role === 'resource_manager';

  const tabs: HubTabItem[] = [
    { id: 'analytics', label: 'Predictive Analytics', to: '/analytics', icon: TrendingUp },
    ...(canViewEmergency
      ? [{ id: 'emergency', label: 'Emergency Forecast', to: '/emergency-forecast', icon: Siren }]
      : []),
    { id: 'optimization', label: 'Resource Optimization', to: '/optimization', icon: Sliders },
  ];

  const resolvedTab =
    activeTab === 'emergency' && !canViewEmergency ? 'analytics' : activeTab;

  return (
    <div>
      <HubTabs tabs={tabs} activeId={resolvedTab} ariaLabel="Intelligence views" />
      <div key={resolvedTab} className="ms-page-enter">
        {resolvedTab === 'analytics' && <PredictiveAnalyticsPage />}
        {resolvedTab === 'emergency' && <PredictiveAnalyticsPage emergencyFocus />}
        {resolvedTab === 'optimization' && <OptimizationPage />}
      </div>
    </div>
  );
};

/* 5. Administration Hub: User Management, Audit Logs, System Settings */
export type AdministrationTab = 'users' | 'audit' | 'settings';

export const AdministrationHubPage: React.FC<{ activeTab: AdministrationTab }> = ({
  activeTab,
}) => {
  const { user } = useAuth();
  const isMainAdmin = user?.role === 'main_admin';

  const tabs: HubTabItem[] = [
    { id: 'users', label: 'User Management', to: '/users', icon: UserCog },
    ...(isMainAdmin
      ? [
          { id: 'audit', label: 'Audit Logs', to: '/audit-logs', icon: ScrollText },
          { id: 'settings', label: 'System Settings', to: '/settings', icon: Settings },
        ]
      : []),
  ];

  const resolvedTab =
    (activeTab === 'audit' || activeTab === 'settings') && !isMainAdmin ? 'users' : activeTab;

  const headingByTab: Record<AdministrationTab, { title: string; subtitle: string; index: string }> = {
    users: {
      index: 'Access Directory',
      title: 'User Management',
      subtitle: isMainAdmin
        ? 'Provision accounts, monitor encrypted credential status, and manage roles across the hospital.'
        : 'Create and manage Department Manager, Medical Staff, and non-admin access across departments.',
    },
    audit: {
      index: 'Governance Ledger',
      title: 'Audit Logs',
      subtitle: 'Immutable trail of account provisioning, credential updates, approvals, and system changes.',
    },
    settings: {
      index: 'Hospital Configuration',
      title: 'System Settings',
      subtitle: 'Set occupancy warning limits, supply buffers, and default operational forecasting windows.',
    },
  };
  const currentMeta = headingByTab[resolvedTab];

  return (
    <div className="space-y-6">
      {/* Editorial Administration Masthead */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#10243A] pb-5">
        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#5C6B77]">
            Administration · {currentMeta.index}
          </p>
          <h2 className="font-display mt-1.5 text-[26px] sm:text-[30px] font-bold leading-[1.1] tracking-[-0.03em] text-[#10243A]">
            {currentMeta.title}
          </h2>
          <p className="mt-1.5 max-w-2xl text-[13px] text-[#5C6B77] leading-relaxed">
            {currentMeta.subtitle}
          </p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-[3px] border border-[#C5CCC6] bg-white px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[#10243A]">
          <span className={`h-1.5 w-1.5 rounded-full ${isMainAdmin ? 'bg-[#10243A]' : 'bg-[#168C83]'}`} />
          {isMainAdmin ? 'Full Administrative Access' : 'Resource Manager Scope'}
        </span>
      </div>

      <HubTabs tabs={tabs} activeId={resolvedTab} ariaLabel="Administration views" />
      <div key={resolvedTab} className="ms-page-enter">
        {resolvedTab === 'users' && <UsersPage />}
        {resolvedTab === 'audit' && <AuditLogsPage />}
        {resolvedTab === 'settings' && <SettingsPage />}
      </div>
    </div>
  );
};
