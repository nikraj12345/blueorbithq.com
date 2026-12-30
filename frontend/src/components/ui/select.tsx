'use client';

import * as Menu from '@radix-ui/react-dropdown-menu';
import { Check, ChevronDown } from 'lucide-react';
import * as React from 'react';
import { cn } from '@/lib/utils';

interface Option {
  value: string;
  label: string;
  disabled: boolean;
  group: string | null;
}

const readOptions = (el: HTMLSelectElement): Option[] =>
  [...el.options].map((o) => ({
    value: o.value,
    label: o.text,
    disabled: o.disabled,
    group: o.parentElement instanceof HTMLOptGroupElement ? o.parentElement.label : null,
  }));

/**
 * The app's dropdown. A hidden native <select> still holds the value, so `register()`,
 * `onChange`, `required` and <option>/<optgroup> children work as they did; only the list
 * people see is ours.
 */
export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, id, disabled, 'aria-label': ariaLabel, ...props }, ref) => {
    const native = React.useRef<HTMLSelectElement | null>(null);
    const [shown, setShown] = React.useState({ value: '', label: '' });
    const [options, setOptions] = React.useState<Option[]>([]);

    const setRefs = React.useCallback(
      (el: HTMLSelectElement | null) => {
        native.current = el;
        if (typeof ref === 'function') ref(el);
        else if (ref) ref.current = el;
      },
      [ref],
    );

    const sync = React.useCallback(() => {
      const el = native.current;
      if (!el) return;
      const next = { value: el.value, label: el.selectedOptions[0]?.text ?? '' };
      setShown((now) => (now.value === next.value && now.label === next.label ? now : next));
    }, []);

    // After every render: the value or the options may have been changed by the form.
    React.useLayoutEffect(sync);

    const pick = (value: string) => {
      const el = native.current;
      if (!el || el.value === value) return;
      el.value = value;
      el.dispatchEvent(new Event('change', { bubbles: true }));
      sync();
    };

    return (
      <div className="relative min-w-0">
        <select
          ref={setRefs}
          disabled={disabled}
          tabIndex={-1}
          aria-hidden
          className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
          {...props}
        >
          {children}
        </select>
        <Menu.Root
          onOpenChange={(open) => {
            if (open && native.current) setOptions(readOptions(native.current));
          }}
        >
          <Menu.Trigger
            type="button"
            id={id}
            disabled={disabled}
            aria-label={ariaLabel}
            className={cn(
              'group relative flex h-10 w-full items-center justify-between gap-2 rounded-[10px] border border-slate-200 bg-slate-50 px-3 text-left text-[13px] text-slate-900 transition-colors outline-none',
              'focus-visible:border-gold-500 data-[state=open]:border-gold-500 hover:border-slate-300 data-[state=open]:bg-white',
              'disabled:cursor-not-allowed disabled:text-slate-500 disabled:hover:border-slate-200',
              className,
            )}
          >
            <span className="min-w-0 flex-1 truncate">{shown.label}</span>
            <ChevronDown className="size-4 shrink-0 text-slate-400 transition-transform group-data-[state=open]:rotate-180" />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Content
              align="start"
              sideOffset={6}
              className="shadow-pop data-[state=open]:animate-fade-in z-[70] max-h-[min(320px,var(--radix-dropdown-menu-content-available-height))] max-w-[calc(100vw-1rem)] min-w-[var(--radix-dropdown-menu-trigger-width)] overflow-y-auto rounded-xl border border-[#E7EAF3] bg-white p-1.5"
            >
              <Menu.RadioGroup value={shown.value} onValueChange={pick}>
                {options.map((o, i) => (
                  <React.Fragment key={`${o.group}-${o.value}-${i}`}>
                    {o.group && o.group !== options[i - 1]?.group && (
                      <Menu.Label className="px-2.5 pt-2 pb-1 text-[10.5px] font-semibold tracking-[0.06em] text-slate-400 uppercase">
                        {o.group}
                      </Menu.Label>
                    )}
                    <Menu.RadioItem
                      value={o.value}
                      disabled={o.disabled}
                      className="flex cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-[12.5px] font-medium text-[#0F172A] outline-none select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-[#F5F6FA] data-[state=checked]:bg-[#FBF3DD] data-[state=checked]:font-semibold"
                    >
                      <span className="min-w-0 break-words">{o.label}</span>
                      <Menu.ItemIndicator>
                        <Check className="size-3.5 shrink-0 text-[#A8761B]" />
                      </Menu.ItemIndicator>
                    </Menu.RadioItem>
                  </React.Fragment>
                ))}
              </Menu.RadioGroup>
            </Menu.Content>
          </Menu.Portal>
        </Menu.Root>
      </div>
    );
  },
);
Select.displayName = 'Select';
