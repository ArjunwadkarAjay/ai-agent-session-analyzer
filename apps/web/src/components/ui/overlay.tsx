import * as React from 'react';
import { useTranslation } from 'react-i18next';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import * as DropdownPrimitive from '@radix-ui/react-dropdown-menu';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import * as CheckboxPrimitive from '@radix-ui/react-checkbox';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import * as SliderPrimitive from '@radix-ui/react-slider';
import { Check, X, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

/* ───────── Dialog ───────── */
export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export function DialogContent({ className, children, title, description, wide, footer }: { className?: string; children: React.ReactNode; title: React.ReactNode; description?: React.ReactNode; wide?: boolean; footer?: React.ReactNode }) {
  const { t } = useTranslation();
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[var(--overlay)] backdrop-blur-[2px] data-[state=open]:animate-fade-in" />
      <DialogPrimitive.Content
        className={cn(
          'fixed left-1/2 top-1/2 z-50 flex max-h-[88vh] w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-ui-lg border border-border bg-card shadow-ui-lg focus:outline-none data-[state=open]:animate-pop-in',
          wide ? 'max-w-4xl' : 'max-w-lg',
          className,
        )}
      >
        <div className="flex items-start justify-between gap-4 px-5 pt-5 pb-3">
          <div>
            <DialogPrimitive.Title className="text-base font-semibold tracking-tight">{title}</DialogPrimitive.Title>
            {description ? <DialogPrimitive.Description className="mt-1 text-sm text-muted-foreground">{description}</DialogPrimitive.Description> : <DialogPrimitive.Description className="sr-only">{t('a11y.dialog')}</DialogPrimitive.Description>}
          </div>
          <DialogPrimitive.Close className="-me-1 rounded-ui-sm p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground" aria-label={t('common.close')}>
            <X className="size-4" />
          </DialogPrimitive.Close>
        </div>
        <div className="scroll-thin overflow-y-auto px-5 pb-5">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/40 px-5 py-3">{footer}</div>}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

/* ───────── Tooltip ───────── */
export const TooltipProvider = TooltipPrimitive.Provider;
export function Tip({ content, children, side = 'top' }: { content: React.ReactNode; children: React.ReactNode; side?: 'top' | 'bottom' | 'left' | 'right' }) {
  if (!content) return <>{children}</>;
  return (
    <TooltipPrimitive.Root delayDuration={300}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content side={side} sideOffset={6} className="z-[60] max-w-xs rounded-ui-sm bg-tooltip px-2 py-1 text-xs text-tooltip-foreground shadow-ui-md data-[state=delayed-open]:animate-fade-in">
          {content}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

/* ───────── Dropdown ───────── */
export const DropdownMenu = DropdownPrimitive.Root;
export const DropdownMenuTrigger = DropdownPrimitive.Trigger;
export function DropdownMenuContent({ children, align = 'end', className }: { children: React.ReactNode; align?: 'start' | 'end' | 'center'; className?: string }) {
  return (
    <DropdownPrimitive.Portal>
      <DropdownPrimitive.Content align={align} sideOffset={6} className={cn('z-50 min-w-48 rounded-ui border border-border bg-card p-1 shadow-ui-lg data-[state=open]:animate-fade-in', className)}>
        {children}
      </DropdownPrimitive.Content>
    </DropdownPrimitive.Portal>
  );
}
export function DropdownMenuItem({ className, ...props }: React.ComponentProps<typeof DropdownPrimitive.Item>) {
  return <DropdownPrimitive.Item className={cn('flex cursor-pointer select-none items-center gap-2 rounded-ui-sm px-2.5 py-1.5 text-sm outline-none transition-colors data-[highlighted]:bg-muted [&_svg]:size-4 [&_svg]:text-muted-foreground', className)} {...props} />;
}
export function DropdownMenuLabel({ children }: { children: React.ReactNode }) {
  return <DropdownPrimitive.Label className="px-2.5 py-1 text-xs font-medium text-muted-foreground">{children}</DropdownPrimitive.Label>;
}
export function DropdownMenuSeparator() {
  return <DropdownPrimitive.Separator className="my-1 h-px bg-border" />;
}

/* ───────── Popover ───────── */
export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export function PopoverContent({ children, className, align = 'start' }: { children: React.ReactNode; className?: string; align?: 'start' | 'end' | 'center' }) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content align={align} sideOffset={8} className={cn('z-50 w-72 rounded-ui-lg border border-border bg-card p-3 shadow-ui-lg outline-none data-[state=open]:animate-fade-in', className)}>
        {children}
      </PopoverPrimitive.Content>
    </PopoverPrimitive.Portal>
  );
}

/* ───────── Sliding indicator helper ───────── */
function useIndicator(containerRef: React.RefObject<HTMLElement | null>, selector: string, deps: unknown[]) {
  const [rect, setRect] = React.useState<{ left: number; width: number; top: number; height: number } | null>(null);
  React.useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const active = el.querySelector<HTMLElement>(selector);
      if (!active) return setRect(null);
      setRect({ left: active.offsetLeft, width: active.offsetWidth, top: active.offsetTop, height: active.offsetHeight });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return rect;
}

/* ───────── Tabs (sliding underline) ───────── */
export const Tabs = TabsPrimitive.Root;
export function TabsList({ className, children, value, ...props }: React.ComponentProps<typeof TabsPrimitive.List> & { value?: string }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const rect = useIndicator(ref, '[data-state=active]', [value]);
  return (
    <TabsPrimitive.List ref={ref} className={cn('scroll-thin relative flex items-center gap-0.5 overflow-x-auto', className)} {...props}>
      {children}
      {rect && <span className="pointer-events-none absolute bottom-0 h-0.5 rounded-full bg-foreground transition-all duration-200 ease-out" style={{ left: rect.left + 8, width: Math.max(0, rect.width - 16) }} aria-hidden />}
    </TabsPrimitive.List>
  );
}
export function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        'relative inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-ui-sm px-3 pt-2 pb-2.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground data-[state=active]:text-foreground [&_svg]:size-4',
        className,
      )}
      {...props}
    />
  );
}
export const TabsContent = TabsPrimitive.Content;

export function CountPill({ children }: { children: React.ReactNode }) {
  if (children == null || children === '' || children === 0) return null;
  return <span className="rounded-full bg-muted px-1.5 text-[10px] font-semibold tabular-nums text-muted-foreground">{children}</span>;
}

/* ───────── Segmented (sliding thumb) ───────── */
export function Segmented<T extends string>({ value, onChange, options, className, size = 'sm', label }: { value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode; icon?: React.ReactNode }[]; className?: string; size?: 'sm' | 'md'; label?: string }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const rect = useIndicator(ref, '[aria-checked=true]', [value, options.length]);
  return (
    <div ref={ref} className={cn('relative inline-flex rounded-ui-sm bg-muted p-0.5', className)} role="radiogroup" aria-label={label}>
      {rect && <span className="absolute rounded-[calc(var(--radius)-5px)] bg-card shadow-ui-sm ring-1 ring-border/60 transition-all duration-200 ease-out" style={{ left: rect.left, width: rect.width, top: rect.top, height: rect.height }} aria-hidden />}
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'relative z-[1] inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-[calc(var(--radius)-5px)] font-medium text-muted-foreground transition-colors hover:text-foreground [&_svg]:size-3.5',
            size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-[13px]',
            value === o.value && 'text-foreground',
          )}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ───────── Form controls ───────── */
export function Checkbox({ className, ...props }: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      className={cn('peer flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-[4px] border border-border-strong bg-card shadow-ui-sm transition-colors hover:border-foreground/50 data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground', className)}
      {...props}
    >
      <CheckboxPrimitive.Indicator>
        <Check className="size-3" strokeWidth={3.2} />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export function Switch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root className={cn('relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full bg-border-strong transition-colors data-[state=checked]:bg-primary', className)} {...props}>
      <SwitchPrimitive.Thumb className="block size-4 translate-x-0.5 rounded-full bg-white shadow-ui-sm transition-transform duration-150 data-[state=checked]:translate-x-[18px] rtl:-translate-x-0.5 rtl:data-[state=checked]:-translate-x-[18px] dark:data-[state=checked]:bg-primary-foreground" />
    </SwitchPrimitive.Root>
  );
}

export function Slider({ className, ...props }: React.ComponentProps<typeof SliderPrimitive.Root>) {
  const { t } = useTranslation();
  return (
    <SliderPrimitive.Root className={cn('relative flex h-5 w-full touch-none select-none items-center', className)} {...props}>
      <SliderPrimitive.Track className="relative h-1.5 grow overflow-hidden rounded-full bg-muted">
        <SliderPrimitive.Range className="absolute h-full bg-primary" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb className="block size-4 rounded-full border border-border-strong bg-card shadow-ui-md transition-transform hover:scale-110" aria-label={t('a11y.value')} />
    </SliderPrimitive.Root>
  );
}

export function NativeSelect({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className={cn('relative inline-flex', className)}>
      <select className="h-9 w-full cursor-pointer appearance-none rounded-ui-sm border border-input bg-card ps-3 pe-8 text-[13px] shadow-ui-sm transition-colors hover:border-border-strong focus-visible:border-ring focus-visible:outline-none focus-visible:ring-0 dark:bg-muted/40" {...props}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute end-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
    </div>
  );
}

/** Pill-style toggle chip used for filters. */
export function FilterChip({ active, onClick, children, className }: { active: boolean; onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors [&_svg]:size-3.5',
        active ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:border-border-strong hover:text-foreground',
        className,
      )}
    >
      {children}
    </button>
  );
}
