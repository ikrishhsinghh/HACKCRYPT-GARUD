import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  sublabel?: string;
}

interface CustomSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  className?: string;
  size?: 'sm' | 'md';
  ariaLabel?: string;
  disabled?: boolean;
  align?: 'left' | 'right';
}

interface MenuCoords {
  top: number;
  left: number;
  minWidth: number;
  openUp: boolean;
}

export const CustomSelect: React.FC<CustomSelectProps> = ({
  value,
  onChange,
  options,
  placeholder = 'Select...',
  className = '',
  size = 'md',
  ariaLabel,
  disabled = false,
  align = 'left',
}) => {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const estHeight = Math.min(256, options.length * 40 + 12);
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < estHeight && rect.top > estHeight;
    const minWidth = Math.max(rect.width, 168);
    let left = align === 'right' ? rect.right - minWidth : rect.left;
    left = Math.max(12, Math.min(left, window.innerWidth - minWidth - 12));
    const top = openUp ? rect.top - 6 : rect.bottom + 6;
    setCoords({ top, left, minWidth, openUp });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, options.length, align]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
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

  const heightCls =
    size === 'sm' ? 'h-9 px-3 text-[12px]' : 'h-10 px-3.5 text-[13px]';

  const menu =
    open && coords
      ? createPortal(
          <div
            ref={menuRef}
            role="listbox"
            data-open-up={coords.openUp ? 'true' : 'false'}
            style={{
              position: 'fixed',
              top: coords.openUp ? undefined : coords.top,
              bottom: coords.openUp ? window.innerHeight - coords.top : undefined,
              left: coords.left,
              minWidth: coords.minWidth,
              maxWidth: 'min(340px, calc(100vw - 24px))',
              zIndex: 9999,
            }}
            className="ms-dropdown-menu overflow-hidden rounded-[3px] border border-[#AEB7B2] bg-white p-1 shadow-[0_14px_32px_rgba(16,36,58,0.12)]"
          >
            <div className="max-h-64 overflow-y-auto divide-y divide-[#F0F1EC]">
              {options.map((opt) => {
                const active = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors ${
                      active
                        ? 'bg-[#F3F4EF] text-[#10243A] font-semibold'
                        : 'text-[#24384C] font-medium hover:bg-[#F8F8F4]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-[12.5px] leading-snug whitespace-normal">
                        {opt.label}
                      </p>
                      {opt.sublabel && (
                        <p className="text-[10.5px] font-normal text-[#6B7C8D] mt-0.5">
                          {opt.sublabel}
                        </p>
                      )}
                    </div>
                    {active && <Check className="h-3.5 w-3.5 shrink-0 text-[#176B87]" />}
                  </button>
                );
              })}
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
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => !disabled && setOpen((v) => !v)}
        className={`flex w-full items-center justify-between gap-2.5 rounded-[3px] border bg-white text-left font-medium transition-all ${heightCls} ${
          open
            ? 'border-[#10243A] ring-[2px] ring-[#10243A]/10 text-[#14222F]'
            : 'border-[#C5CCC6] text-[#14222F] hover:border-[#8A9AA6]'
        } disabled:bg-[#F0F1EC] disabled:text-[#7D8992] disabled:cursor-not-allowed`}
      >
        <span
          className={`min-w-0 flex-1 truncate ${
            selected ? 'text-[#132333]' : 'text-[#8798A8] font-normal'
          }`}
        >
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-[#5C6E80] transition-transform duration-200 ease-out ${
            open ? 'rotate-180 text-[#176B87]' : ''
          }`}
        />
      </button>
      {menu}
    </div>
  );
};
