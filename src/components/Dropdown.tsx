import React, { useState, useRef, useEffect, useId } from 'react';
import { ChevronDown, Check } from 'lucide-react';
import { cn } from '../lib/utils.ts';

export interface DropdownOption {
  value: string;
  label: string;
}

interface DropdownProps {
  id?: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  /** Set true when rendered inside an already-bordered card to avoid double borders */
  nested?: boolean;
  className?: string;
}

export const Dropdown: React.FC<DropdownProps> = ({
  id,
  ariaLabel,
  ariaLabelledBy,
  value,
  options,
  onChange,
  disabled = false,
  nested = false,
  className,
}) => {
  const [open, setOpen] = useState<boolean>(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(() => {
    const idx = options.findIndex((o) => o.value === value);
    return idx >= 0 ? idx : 0;
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const typeAheadRef = useRef<{ buffer: string; timer: number | null }>({
    buffer: '',
    timer: null,
  });

  const listboxId = useId();
  const selectedIndex = options.findIndex((o) => o.value === value);
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : options[0];

  // Sync highlight when value changes externally
  useEffect(() => {
    const idx = options.findIndex((o) => o.value === value);
    if (idx >= 0) setHighlightedIndex(idx);
  }, [value, options]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  // Scroll highlighted option into view
  useEffect(() => {
    if (!open) return;
    const el = optionRefs.current[highlightedIndex];
    if (el) {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [open, highlightedIndex]);

  // Cleanup typeahead timer
  useEffect(() => {
    return () => {
      if (typeAheadRef.current.timer !== null) {
        window.clearTimeout(typeAheadRef.current.timer);
      }
    };
  }, []);

  const selectOption = (opt: DropdownOption) => {
    if (opt.value !== value) {
      onChange(opt.value);
    }
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled || options.length === 0) return;

    switch (e.key) {
      case 'Enter':
      case ' ': {
        e.preventDefault();
        if (!open) {
          setHighlightedIndex(selectedIndex >= 0 ? selectedIndex : 0);
          setOpen(true);
        } else {
          const opt = options[highlightedIndex];
          if (opt) selectOption(opt);
        }
        break;
      }
      case 'ArrowDown': {
        e.preventDefault();
        if (!open) {
          setHighlightedIndex(selectedIndex >= 0 ? selectedIndex : 0);
          setOpen(true);
        } else {
          setHighlightedIndex((prev) => (prev + 1) % options.length);
        }
        break;
      }
      case 'ArrowUp': {
        e.preventDefault();
        if (!open) {
          setHighlightedIndex(selectedIndex >= 0 ? selectedIndex : options.length - 1);
          setOpen(true);
        } else {
          setHighlightedIndex((prev) => (prev - 1 + options.length) % options.length);
        }
        break;
      }
      case 'Home': {
        if (open) {
          e.preventDefault();
          setHighlightedIndex(0);
        }
        break;
      }
      case 'End': {
        if (open) {
          e.preventDefault();
          setHighlightedIndex(options.length - 1);
        }
        break;
      }
      case 'Escape': {
        if (open) {
          e.preventDefault();
          setOpen(false);
          triggerRef.current?.focus();
        }
        break;
      }
      case 'Tab': {
        if (open) {
          setOpen(false);
        }
        break;
      }
      default: {
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          const char = e.key.toLowerCase();
          if (typeAheadRef.current.timer !== null) {
            window.clearTimeout(typeAheadRef.current.timer);
          }
          typeAheadRef.current.buffer += char;
          typeAheadRef.current.timer = window.setTimeout(() => {
            typeAheadRef.current.buffer = '';
          }, 600);

          const query = typeAheadRef.current.buffer;
          const matchIdx = options.findIndex((o) =>
            o.label.toLowerCase().startsWith(query)
          );
          if (matchIdx >= 0) {
            setHighlightedIndex(matchIdx);
            if (!open) {
              setOpen(true);
            }
          }
        }
        break;
      }
    }
  };

  return (
    <div ref={containerRef} className={cn('relative min-w-[180px]', className)}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        data-dropdown-trigger="true"
        disabled={disabled}
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={listboxId}
        aria-activedescendant={open && options[highlightedIndex] ? `${listboxId}-opt-${highlightedIndex}` : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        onClick={() => {
          if (!disabled) {
            setOpen((prev) => {
              if (!prev) {
                setHighlightedIndex(selectedIndex >= 0 ? selectedIndex : 0);
              }
              return !prev;
            });
          }
        }}
        onKeyDown={handleKeyDown}
        className={cn(
          'w-full flex items-center justify-between gap-3 rounded-[14px] px-4 py-2.5 text-left text-[16px] text-[#F5F5F5] border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
          nested ? 'bg-[#0A0A0A]' : 'bg-[#131313]',
          open
            ? 'border-[#C6F10E]'
            : nested
            ? 'border-transparent hover:border-[rgba(198,241,14,0.5)] focus:border-[#C6F10E]'
            : 'border-[rgba(255,255,255,0.08)] hover:border-[rgba(198,241,14,0.5)] focus:border-[#C6F10E]'
        )}
      >
        <span className="truncate">{selectedOption?.label || ''}</span>
        <ChevronDown
          className={cn(
            'w-4 h-4 text-[#A3A3A3] shrink-0 transition-transform duration-150',
            open && 'rotate-180 text-[#C6F10E]'
          )}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledBy}
          className="animate-dropdown-enter absolute left-0 right-0 top-full mt-[6px] min-w-[180px] z-50 bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[16px] p-[6px] max-h-[280px] overflow-y-auto"
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isHighlighted = idx === highlightedIndex;
            return (
              <button
                key={opt.value}
                id={`${listboxId}-opt-${idx}`}
                ref={(el) => {
                  optionRefs.current[idx] = el;
                }}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setHighlightedIndex(idx)}
                onClick={() => selectOption(opt)}
                className={cn(
                  'w-full flex items-center justify-between gap-3 rounded-[12px] py-[10px] px-[12px] min-h-[44px] text-left text-[16px] transition-colors cursor-pointer',
                  isHighlighted
                    ? 'bg-[rgba(198,241,14,0.12)] text-[#C6F10E]'
                    : isSelected
                    ? 'text-[#C6F10E]'
                    : 'text-[#F5F5F5]'
                )}
              >
                <span className="leading-snug">{opt.label}</span>
                {isSelected && (
                  <Check className="w-4 h-4 text-[#C6F10E] shrink-0" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
