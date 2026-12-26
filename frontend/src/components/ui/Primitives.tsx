import React from 'react';
import { useScrollReveal } from '../../hooks/useScrollReveal';

export const StatusBadge: React.FC<{
  status: string;
  size?: 'sm' | 'md';
}> = ({ status, size = 'sm' }) => {
  const s = (status || '').toLowerCase();
  let tone = 'text-[#4A5A67] border-[#CFD4CF]';
  if (['active', 'available', 'healthy', 'approved', 'implemented', 'resolved', 'completed', 'normal', 'adequate', 'ok'].includes(s)) {
    tone = 'text-[#1F614A] border-[#1F614A]/35';
  } else if (['warning', 'low', 'pending_approval', 'pending_review', 'maintenance', 'reserved', 'moderate', 'on_leave', 'conflict', 'acknowledged'].includes(s)) {
    tone = 'text-[#965F12] border-[#965F12]/40';
  } else if (['critical', 'offline', 'suspended', 'deactivated', 'rejected', 'shortage', 'high'].includes(s)) {
    tone = 'text-[#A03030] border-[#A03030]/40';
  } else if (['occupied', 'in_use', 'on_duty', 'admitted', 'scheduled', 'info', 'open'].includes(s)) {
    tone = 'text-[#145870] border-[#145870]/35';
  }

  const label = status.replace(/_/g, ' ');
  return (
    <span
      className={`inline-block border-b-2 font-semibold capitalize whitespace-nowrap leading-none pb-[2px] ${tone} ${
        size === 'sm' ? 'text-[11.5px]' : 'text-[12.5px]'
      }`}
    >
      {label}
    </span>
  );
};

const ACCENT_RULE: Record<string, string> = {
  navy: 'bg-[#10243A]',
  blue: 'bg-[#176B87]',
  teal: 'bg-[#168C83]',
  warning: 'bg-[#A96E18]',
  critical: 'bg-[#A93636]',
  success: 'bg-[#256B52]',
};

/**
 * Architectural Ledger Metric Block.
 * Inside a grid, sits flush on white paper separated by hairline rules.
 */
export const KpiCard: React.FC<{
  label: string;
  value: string | number;
  subtext?: string;
  icon?: React.ReactNode;
  accent?: 'navy' | 'blue' | 'teal' | 'warning' | 'critical' | 'success';
  delayMs?: number;
  index?: string;
}> = ({ label, value, subtext, accent, delayMs = 0, index }) => {
  return (
    <div
      style={{ ['--ms-delay' as any]: `${delayMs}ms` }}
      className="ms-stagger group relative overflow-hidden border border-[#D9DDD6] rounded-[10px] bg-white px-5 py-4.5 transition-colors hover:border-[#9DA9B2]"
    >
      {accent && (
        <span
          aria-hidden="true"
          className={`ms-rule-draw absolute left-0 right-0 top-0 h-[2px] ${ACCENT_RULE[accent]}`}
          style={{ ['--ms-delay' as any]: `${delayMs + 80}ms` }}
        />
      )}
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[12px] font-semibold text-[#4A5A67]">
          {label}
        </p>
        {index && (
          <span className="text-[11px] font-semibold text-[#8A949E] tabular-nums">{index}</span>
        )}
      </div>
      <p
        className="mt-2.5 text-[34px] font-bold leading-[1.02] tracking-[-0.03em] text-[#10243A] tabular-nums"
        style={{ fontFamily: 'var(--font-display)' }}
      >
        {value}
      </p>
      {subtext && (
        <p className="mt-2.5 text-[12px] text-[#5C6B77] leading-snug border-t border-[#ECEDE8] pt-2">
          {subtext}
        </p>
      )}
    </div>
  );
};

/**
 * Unified shared-hairline horizontal ledger strip (anti-boxy SaaS alternative).
 */
export const LedgerStrip: React.FC<{
  items: Array<{
    index?: string;
    label: string;
    value: string | number;
    subtext?: string;
    tone?: 'default' | 'critical' | 'warning' | 'success' | 'teal' | 'blue';
  }>;
  className?: string;
}> = ({ items, className = '' }) => {
  const toneColor: Record<string, string> = {
    default: 'text-[#10243A]',
    critical: 'text-[#A93636]',
    warning: 'text-[#A96E18]',
    success: 'text-[#256B52]',
    teal: 'text-[#168C83]',
    blue: 'text-[#176B87]',
  };

  return (
    <div
      className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-[#D9DDD6] rounded-[12px] bg-white overflow-hidden ${className}`}
    >
      {items.map((item, idx) => (
        <div
          key={item.label}
          style={{ ['--ms-delay' as any]: `${idx * 55}ms` }}
          className={`ms-stagger group relative px-5 py-5 transition-colors hover:bg-[#FAFAF7] ${
            idx > 0 ? 'border-t sm:border-t-0 border-[#E1E4DE]' : ''
          } ${
            idx % 2 === 1 ? 'sm:border-l border-[#E1E4DE]' : ''
          } ${
            idx >= 2 ? 'sm:border-t lg:border-t-0 border-[#E1E4DE]' : ''
          } ${
            idx > 0 ? 'lg:border-l border-[#E1E4DE]' : ''
          }`}
        >
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[12px] font-semibold text-[#4A5A67]">
              {item.label}
            </span>
            {item.index && (
              <span className="text-[11px] font-semibold text-[#8A949E] tabular-nums">{item.index}</span>
            )}
          </div>
          <p
            className={`mt-3 text-[36px] font-bold leading-none tracking-[-0.035em] tabular-nums ${
              toneColor[item.tone || 'default']
            }`}
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {item.value}
          </p>
          {item.subtext && (
            <p className="mt-2.5 text-[12px] text-[#63727E] leading-snug">{item.subtext}</p>
          )}
        </div>
      ))}
    </div>
  );
};

export const SectionCard: React.FC<{
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
  className?: string;
  delayMs?: number;
  serifTitle?: boolean;
  index?: string;
  children: React.ReactNode;
}> = ({ title, subtitle, action, className = '', delayMs = 0, serifTitle = false, index, children }) => (
  <section
    style={delayMs ? { ['--ms-delay' as any]: `${delayMs}ms` } : undefined}
    className={`ms-card rounded-[12px] border border-[#D9DDD6] bg-white overflow-hidden ${delayMs ? 'ms-stagger' : ''} ${className}`}
  >
    {(title || action) && (
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3E6E0] px-5 py-3.5 bg-[#FCFCFA]">
        <div className="min-w-0">
          {title && (
            <div className="flex items-baseline gap-2">
              {index && (
                <span className="text-[11.5px] font-semibold text-[#7A858F] tabular-nums">{index}</span>
              )}
              <h2
                className={
                  serifTitle
                    ? 'text-[17px] font-bold leading-tight text-[#10243A]'
                    : 'text-[15.5px] font-bold leading-tight text-[#10243A]'
                }
              >
                {title}
              </h2>
            </div>
          )}
          {subtitle && (
            <p className="mt-0.5 text-[12px] text-[#63727E]">{subtitle}</p>
          )}
        </div>
        {action && <div className="flex flex-wrap items-center gap-2.5">{action}</div>}
      </div>
    )}
    <div className="p-5">{children}</div>
  </section>
);

export const RevealBlock: React.FC<{
  children: React.ReactNode;
  delayMs?: number;
  className?: string;
}> = ({ children, delayMs = 0, className = '' }) => {
  const { ref, visible } = useScrollReveal<HTMLDivElement>();
  return (
    <div
      ref={ref}
      style={{ ['--ms-delay' as any]: `${delayMs}ms` }}
      className={`ms-reveal ${visible ? 'is-visible' : ''} ${className}`}
    >
      {children}
    </div>
  );
};

export const LoadingState: React.FC<{ message?: string }> = ({ message = 'Loading...' }) => (
  <div className="ms-fade-in space-y-5 py-3" role="status" aria-live="polite">
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-[#DFE2DC] rounded-[12px] bg-white overflow-hidden">
      {[0, 1, 2, 3].map((idx) => (
        <div
          key={idx}
          className={`px-5 py-5 space-y-3 ${idx > 0 ? 'border-t sm:border-t-0 lg:border-l border-[#E7EAE4]' : ''}`}
        >
          <div className="ms-skeleton h-2.5 w-24" />
          <div className="ms-skeleton h-8 w-20" />
          <div className="ms-skeleton h-2.5 w-36" />
        </div>
      ))}
    </div>
    <div className="border border-[#DFE2DC] rounded-[12px] bg-white px-5 py-6 space-y-3.5">
      <div className="ms-skeleton h-3.5 w-44" />
      <div className="ms-skeleton h-2.5 w-full" />
      <div className="ms-skeleton h-2.5 w-5/6" />
      <div className="ms-skeleton h-2.5 w-2/3" />
    </div>
    <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#707F8C] text-center pt-1">
      {message}
    </p>
  </div>
);

export const ErrorState: React.FC<{ message: string; onRetry?: () => void }> = ({ message, onRetry }) => (
  <div className="ms-panel-in flex flex-col items-center justify-center gap-3 border border-[#D9B6B6] border-l-[3px] border-l-[#A93636] rounded-[10px] bg-white p-6 text-center">
    <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#A93636]">Notice</p>
    <p className="max-w-md text-[13px] font-medium text-[#14222F]">{message}</p>
    {onRetry && (
      <button
        onClick={onRetry}
        className="rounded-[2px] border border-[#10243A] bg-white px-4 py-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-[#10243A] hover:bg-[#10243A] hover:text-white"
      >
        Retry
      </button>
    )}
  </div>
);

export const EmptyState: React.FC<{ title: string; subtitle?: string }> = ({ title, subtitle }) => (
  <div className="ms-panel-in flex flex-col items-center justify-center gap-1.5 py-12 text-center border-y border-dashed border-[#D9DDD6]">
    <p className="font-display text-[15.5px] font-bold text-[#10243A]">{title}</p>
    {subtitle && <p className="max-w-md text-[12.5px] text-[#63727E]">{subtitle}</p>}
  </div>
);

export const DemoBanner: React.FC = () => (
  <span className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[#5C6B77]">
    DEMO DATA
  </span>
);
