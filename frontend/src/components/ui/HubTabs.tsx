import React from 'react';
import { Link } from 'react-router-dom';

export interface HubTabItem {
  id: string;
  label: string;
  to: string;
  icon?: React.ComponentType<{ className?: string }>;
}

interface HubTabsProps {
  tabs: HubTabItem[];
  activeId: string;
  ariaLabel?: string;
}

export const HubTabs: React.FC<HubTabsProps> = ({
  tabs,
  activeId,
  ariaLabel = 'Section navigation',
}) => {
  if (tabs.length <= 1) return null;

  return (
    <div className="mb-6 -mt-1 border-b border-[#D9DDD6] overflow-x-auto">
      <nav
        role="tablist"
        aria-label={ariaLabel}
        className="flex min-w-max items-center gap-1"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = tab.id === activeId;
          return (
            <Link
              key={tab.id}
              to={tab.to}
              role="tab"
              aria-selected={active}
              className={`group relative inline-flex items-center gap-2 whitespace-nowrap px-4 py-3 text-[13px] transition-colors ${
                active
                  ? 'font-bold text-[#10243A]'
                  : 'font-medium text-[#5C6B77] hover:text-[#10243A]'
              }`}
            >
              {Icon && (
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? 'text-[#168C83]' : 'text-[#788794] group-hover:text-[#10243A]'
                  }`}
                />
              )}
              <span>{tab.label}</span>
              {active && (
                <span
                  aria-hidden="true"
                  className="ms-rule-draw absolute left-0 right-0 bottom-0 h-[2.5px] bg-[#168C83]"
                />
              )}
            </Link>
          );
        })}
      </nav>
    </div>
  );
};
