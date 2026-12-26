import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';

interface CustomDatePickerProps {
  value: string; // YYYY-MM-DD
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
  disabled?: boolean;
  align?: 'left' | 'right';
}

interface MenuCoords {
  top: number;
  left: number;
  openUp: boolean;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseIsoDate(iso: string): Date {
  const parts = iso.split('-').map(Number);
  if (parts.length === 3 && !parts.some(isNaN)) {
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }
  return new Date();
}

function formatDisplayDate(iso: string): string {
  if (!iso) return '';
  const d = parseIsoDate(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export const CustomDatePicker: React.FC<CustomDatePickerProps> = ({
  value,
  onChange,
  placeholder = 'Select date...',
  className = '',
  ariaLabel = 'Choose date',
  disabled = false,
  align = 'left',
}) => {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const initial = value ? parseIsoDate(value) : new Date();
  const [viewYear, setViewYear] = useState(initial.getFullYear());
  const [viewMonth, setViewMonth] = useState(initial.getMonth());

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const todayIso = useMemo(() => toIsoDate(new Date()), []);
  const tomorrowIso = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return toIsoDate(d);
  }, []);

  useEffect(() => {
    if (open && value) {
      const parsed = parseIsoDate(value);
      if (!isNaN(parsed.getTime())) {
        setViewYear(parsed.getFullYear());
        setViewMonth(parsed.getMonth());
      }
    }
  }, [open, value]);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popW = 296;
    const popH = 344;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < popH && rect.top > popH;
    let left = align === 'right' ? rect.right - popW : rect.left;
    left = Math.max(12, Math.min(left, window.innerWidth - popW - 12));
    const top = openUp ? rect.top - 8 : rect.bottom + 8;
    setCoords({ top, left, openUp });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleReposition = () => updatePosition();

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open]);

  const daysGrid = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();
    const cells: { iso: string; day: number; inMonth: boolean }[] = [];

    // Leading days from previous month
    for (let i = firstDay - 1; i >= 0; i--) {
      const d = new Date(viewYear, viewMonth - 1, prevMonthDays - i);
      cells.push({ iso: toIsoDate(d), day: d.getDate(), inMonth: false });
    }
    // Current month days
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(viewYear, viewMonth, day);
      cells.push({ iso: toIsoDate(d), day, inMonth: true });
    }
    // Trailing days to complete 42 cells (6 clean rows)
    const remaining = 42 - cells.length;
    for (let day = 1; day <= remaining; day++) {
      const d = new Date(viewYear, viewMonth + 1, day);
      cells.push({ iso: toIsoDate(d), day, inMonth: false });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const selectDate = (iso: string) => {
    onChange(iso);
    setOpen(false);
  };

  const popover =
    open && coords
      ? createPortal(
          <div
            ref={menuRef}
            role="dialog"
            aria-label="Calendar date picker"
            data-open-up={coords.openUp ? 'true' : 'false'}
            style={{
              position: 'fixed',
              top: coords.openUp ? undefined : coords.top,
              bottom: coords.openUp ? window.innerHeight - coords.top : undefined,
              left: coords.left,
              width: 296,
              zIndex: 10000,
            }}
            className="ms-dropdown-menu overflow-hidden rounded-[12px] border border-[#C5CCC6] bg-white shadow-[0_18px_42px_rgba(16,36,58,0.16),0_2px_8px_rgba(16,36,58,0.06)]"
          >
            {/* Header Month & Year Nav */}
            <div className="flex items-center justify-between border-b border-[#E7EAE4] bg-[#FAFAF7] px-3.5 py-3">
              <button
                type="button"
                aria-label="Previous month"
                onClick={prevMonth}
                className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-[#D9DDD6] bg-white text-[#10243A] hover:border-[#10243A]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <p className="text-[13.5px] font-bold text-[#10243A]">
                {MONTHS[viewMonth]} {viewYear}
              </p>
              <button
                type="button"
                aria-label="Next month"
                onClick={nextMonth}
                className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-[#D9DDD6] bg-white text-[#10243A] hover:border-[#10243A]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Weekday Strip & Day Grid */}
            <div className="p-3">
              <div className="grid grid-cols-7 mb-1.5">
                {WEEKDAYS.map((wd) => (
                  <span
                    key={wd}
                    className="py-1 text-center text-[11px] font-bold text-[#667582]"
                  >
                    {wd}
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {daysGrid.map((cell) => {
                  const selected = cell.iso === value;
                  const isToday = cell.iso === todayIso;
                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => selectDate(cell.iso)}
                      className={`flex h-9 w-full items-center justify-center rounded-[7px] text-[12.5px] tabular-nums transition-colors ${
                        selected
                          ? 'bg-[#10243A] font-bold text-white'
                          : isToday
                            ? 'border-[1.5px] border-[#168C83] font-bold text-[#10243A] hover:bg-[#EDF5F4]'
                            : cell.inMonth
                              ? 'font-medium text-[#14222F] hover:bg-[#F2F4F0]'
                              : 'font-normal text-[#A2ACB5] hover:bg-[#F5F5F0]'
                      }`}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick Shortcuts Footer */}
            <div className="flex items-center justify-between border-t border-[#E7EAE4] bg-[#FAFAF7] px-3 py-2.5 gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => selectDate(todayIso)}
                  className="rounded-[5px] border border-[#D9DDD6] bg-white px-2.5 py-1 text-[11.5px] font-semibold text-[#10243A] hover:border-[#168C83] hover:text-[#168C83]"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => selectDate(tomorrowIso)}
                  className="rounded-[5px] border border-[#D9DDD6] bg-white px-2.5 py-1 text-[11.5px] font-semibold text-[#4A5A67] hover:border-[#10243A] hover:text-[#10243A]"
                >
                  Tomorrow
                </button>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-[11.5px] font-semibold text-[#5C6B77] hover:text-[#10243A] px-1.5 py-1"
              >
                Close
              </button>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className={`relative min-w-0 ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => !disabled && setOpen((v) => !v)}
        className={`flex h-10 w-full items-center justify-between gap-2.5 rounded-[4px] border bg-white px-3 text-left text-[13px] font-medium transition-all ${
          open
            ? 'border-[#10243A] ring-[2.5px] ring-[#10243A]/12 text-[#14222F]'
            : 'border-[#C5CCC6] text-[#14222F] hover:border-[#8A9AA6]'
        } disabled:bg-[#F0F1EC] disabled:text-[#7D8992] disabled:cursor-not-allowed`}
      >
        <span className={`truncate tabular-nums ${value ? 'text-[#14222F]' : 'text-[#7D8994] font-normal'}`}>
          {value ? formatDisplayDate(value) : placeholder}
        </span>
        <CalendarIcon
          className={`h-4 w-4 shrink-0 transition-colors ${
            open ? 'text-[#168C83]' : 'text-[#5C6B77]'
          }`}
        />
      </button>
      {popover}
    </div>
  );
};
