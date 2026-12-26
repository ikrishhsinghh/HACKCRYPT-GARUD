import React from 'react';
import { Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { DEPARTMENT_NAMES, ROLE_DISPLAY_NAMES } from '../types';
import { SectionCard, StatusBadge } from '../components/ui/Primitives';

export const ProfilePage: React.FC = () => {
  const { user, health } = useAuth();
  if (!user) return null;

  return (
    <div className="space-y-6">
      <div className="border-b border-[#10243A] pb-4">
        <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#5C6B77]">
          Authorized Account Record
        </p>
        <h2 className="font-display mt-1 text-[26px] font-bold leading-tight text-[#10243A]">
          {user.name}
        </h2>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SectionCard
          index="01"
          serifTitle
          title="Profile Details"
          subtitle="Role and department assignments are managed centrally"
        >
          <dl className="divide-y divide-[#E7EAE4] text-[13px]">
            {[
              { dt: 'Full Name', dd: user.name, bold: true },
              { dt: 'Official Email', dd: user.email, mono: true },
              { dt: 'Assigned Role', dd: ROLE_DISPLAY_NAMES[user.role], accent: true },
              {
                dt: 'Department',
                dd: user.departmentId ? DEPARTMENT_NAMES[user.departmentId] : 'Hospital-Wide',
              },
              { dt: 'Designation', dd: user.designation },
            ].map((row) => (
              <div key={row.dt} className="flex items-baseline justify-between gap-4 py-3 first:pt-0">
                <dt className="font-mono text-[10.5px] uppercase tracking-[0.07em] text-[#63727E]">
                  {row.dt}
                </dt>
                <dd
                  className={`text-right ${
                    row.accent
                      ? 'font-semibold text-[#176B87]'
                      : row.bold
                        ? 'font-semibold text-[#10243A]'
                        : row.mono
                          ? 'font-mono text-[12px] text-[#14222F]'
                          : 'font-medium text-[#14222F]'
                  }`}
                >
                  {row.dd}
                </dd>
              </div>
            ))}
            <div className="flex items-center justify-between gap-4 pt-3">
              <dt className="font-mono text-[10.5px] uppercase tracking-[0.07em] text-[#63727E]">
                Account Status
              </dt>
              <dd>
                <StatusBadge status={user.accountStatus} />
              </dd>
            </div>
          </dl>
        </SectionCard>

        <SectionCard
          index="02"
          serifTitle
          title="Platform Governance"
          subtitle="Blount Memorial Foundation Hospital · MedSync by GARUD"
        >
          <div className="space-y-4">
            <div className="flex items-start gap-3 border-l-[2px] border-l-[#168C83] pl-3.5 py-1 text-[12.5px] text-[#4A5A67] leading-relaxed">
              <Shield className="h-4 w-4 text-[#168C83] shrink-0 mt-0.5" />
              <p>
                Roles and department assignments are controlled by hospital administration to
                enforce least-privilege access across all clinical and operational records.
              </p>
            </div>
            <dl className="divide-y divide-[#E7EAE4] text-[13px] pt-1">
              <div className="flex items-baseline justify-between gap-4 py-3">
                <dt className="font-mono text-[10.5px] uppercase tracking-[0.07em] text-[#63727E]">
                  Institution
                </dt>
                <dd className="font-medium text-[#10243A] text-right">
                  Blount Memorial Foundation Hospital
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="font-mono text-[10.5px] uppercase tracking-[0.07em] text-[#63727E]">
                  Platform Status
                </dt>
                <dd>
                  <StatusBadge status="active" />
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 pt-3">
                <dt className="font-mono text-[10.5px] uppercase tracking-[0.07em] text-[#63727E]">
                  GARUD AI Desk
                </dt>
                <dd>
                  <StatusBadge status={health?.geminiConfigured ? 'active' : 'normal'} />
                </dd>
              </div>
            </dl>
          </div>
        </SectionCard>
      </div>
    </div>
  );
};
