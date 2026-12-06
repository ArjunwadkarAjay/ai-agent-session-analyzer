import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Check, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  'relative inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-ui-sm text-sm font-medium transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out active:scale-[.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0 cursor-pointer',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground shadow-ui-sm hover:opacity-90',
        secondary: 'bg-muted text-foreground hover:bg-border/70',
        outline: 'border border-border bg-card text-foreground shadow-ui-sm hover:border-border-strong hover:bg-muted/60',
        ghost: 'text-foreground/80 hover:bg-muted hover:text-foreground',
        destructive: 'bg-critical text-white hover:opacity-90',
        link: 'h-auto px-0 text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-current',
      },
      size: {
        default: 'h-9 px-3.5',
        sm: 'h-8 px-2.5 text-[13px]',
        xs: 'h-7 gap-1 px-2 text-xs [&_svg]:size-3.5',
        lg: 'h-10 px-5',
        icon: 'size-9',
        'icon-sm': 'size-8',
        'icon-xs': 'size-7 [&_svg]:size-3.5',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, loading, disabled, children, ...props }, ref) => (
  <button ref={ref} className={cn(buttonVariants({ variant, size }), className)} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
    {loading && <Loader2 className="animate-spin" />}
    {children}
  </button>
));
Button.displayName = 'Button';

export function Card({ className, interactive, selected, ...props }: React.HTMLAttributes<HTMLDivElement> & { interactive?: boolean; selected?: boolean }) {
  return (
    <div
      className={cn(
        'rounded-ui-lg border border-border bg-card text-card-foreground shadow-ui-sm',
        interactive && 'cursor-pointer transition-[border-color,box-shadow,transform] duration-150 hover:-translate-y-px hover:border-border-strong hover:shadow-ui-md',
        selected && 'border-foreground/40 ring-1 ring-foreground/20',
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, title, description, action, children }: { className?: string; title?: React.ReactNode; description?: React.ReactNode; action?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className={cn('flex items-start justify-between gap-3 px-4 pt-4 pb-2.5', className)}>
      <div className="min-w-0">
        {title && <h3 className="text-sm font-semibold leading-tight tracking-tight">{title}</h3>}
        {description && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{description}</p>}
        {children}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function CardBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('px-4 pb-4', className)} {...props} />;
}

const badgeVariants = cva('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4 whitespace-nowrap [&_svg]:size-3', {
  variants: {
    variant: {
      default: 'border-transparent bg-muted text-foreground/80',
      outline: 'border-border text-muted-foreground',
      primary: 'border-transparent bg-accent text-accent-foreground',
      good: 'border-transparent bg-good-bg text-good',
      warning: 'border-transparent bg-warning-bg text-warning',
      critical: 'border-transparent bg-critical-bg text-critical',
      info: 'border-transparent bg-info-bg text-info',
    },
  },
  defaultVariants: { variant: 'default' },
});

export function Badge({ className, variant, ...props }: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

const fieldBase = 'w-full rounded-ui-sm border border-input bg-card text-sm shadow-ui-sm transition-[border-color,box-shadow] placeholder:text-muted-foreground/80 hover:border-border-strong focus-visible:border-ring focus-visible:outline-none focus-visible:ring-0 dark:bg-muted/40';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { icon?: React.ReactNode; wrapperClassName?: string }>(({ className, icon, wrapperClassName, ...props }, ref) => {
  if (!icon) return <input ref={ref} className={cn(fieldBase, 'h-9 px-3', className)} {...props} />;
  return (
    <div className={cn('relative', wrapperClassName)}>
      <span className="pointer-events-none absolute inset-y-0 start-2.5 flex items-center text-muted-foreground [&_svg]:size-4">{icon}</span>
      <input ref={ref} className={cn(fieldBase, 'h-9 ps-8 pe-3', className)} {...props} />
    </div>
  );
});
Input.displayName = 'Input';

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => <textarea ref={ref} className={cn(fieldBase, 'px-3 py-2', className)} {...props} />);
Textarea.displayName = 'Textarea';

export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return <kbd className={cn('inline-flex h-5 min-w-5 items-center justify-center rounded border border-border bg-card px-1 font-sans text-[10px] font-medium text-muted-foreground shadow-[inset_0_-1px_0_var(--border)]', className)}>{children}</kbd>;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-soft rounded-ui-sm bg-muted', className)} />;
}

export function Progress({ value, className, tone = 'primary' }: { value: number; className?: string; tone?: 'primary' | 'good' | 'warning' | 'critical' }) {
  const color = { primary: 'bg-primary', good: 'bg-good', warning: 'bg-warning', critical: 'bg-critical' }[tone];
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-muted', className)} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn('h-full rounded-full transition-[width] duration-500 ease-out', color)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function EmptyState({ icon, title, description, action, className }: { icon?: React.ReactNode; title: string; description?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center rounded-ui-lg border border-dashed border-border-strong/70 bg-card/50 px-6 py-14 text-center', className)}>
      {icon && <div className="mb-3 flex size-10 items-center justify-center rounded-ui border border-border bg-card text-muted-foreground shadow-ui-sm [&_svg]:size-5">{icon}</div>}
      <h3 className="text-sm font-semibold">{title}</h3>
      {description && <p className="mt-1 max-w-md text-sm leading-relaxed text-muted-foreground">{description}</p>}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function SectionTitle({ children, className, action, hint }: { children: React.ReactNode; className?: string; action?: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className={cn('mb-2.5 flex items-end justify-between gap-3', className)}>
      <div>
        <h4 className="text-[13px] font-semibold text-foreground">{children}</h4>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      {action}
    </div>
  );
}

export function PageHeader({ title, description, actions, children, align = 'end' }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; children?: React.ReactNode; align?: 'start' | 'end' }) {
  return (
    <div className={cn('mb-6 flex flex-col gap-3 sm:flex-row sm:justify-between', align === 'start' ? 'sm:items-start' : 'sm:items-end')}>
      <div className="min-w-0">
        <h1 className="text-[22px] font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-muted-foreground">{description}</p>}
        {children}
      </div>
      {actions && <div className="min-w-0 flex flex-wrap items-center gap-2 sm:flex-1 sm:justify-end">{actions}</div>}
    </div>
  );
}

/** Sticky filter/action bar. */
export function Toolbar({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn('sticky top-0 z-10 -mx-1 mb-3 flex flex-wrap items-center gap-2 bg-background/85 px-1 py-2 backdrop-blur-md', className)}>{children}</div>;
}

/** Callout for notes / info / warnings. */
export function Callout({ tone = 'info', icon, title, children, className }: { tone?: 'info' | 'warning' | 'good' | 'neutral'; icon?: React.ReactNode; title?: React.ReactNode; children?: React.ReactNode; className?: string }) {
  const cls = { info: 'border-info/25 bg-info-bg', warning: 'border-warning/30 bg-warning-bg', good: 'border-good/25 bg-good-bg', neutral: 'border-border bg-muted/60' }[tone];
  const ic = { info: 'text-info', warning: 'text-warning', good: 'text-good', neutral: 'text-muted-foreground' }[tone];
  return (
    <div className={cn('flex gap-2.5 rounded-ui border p-3 text-[13px] leading-relaxed', cls, className)} role="note">
      {icon && <span className={cn('mt-0.5 shrink-0 [&_svg]:size-4', ic)}>{icon}</span>}
      <div className="min-w-0">
        {title && <div className="font-medium">{title}</div>}
        <div className="text-foreground/80">{children}</div>
      </div>
    </div>
  );
}

export interface Step {
  title: React.ReactNode;
  description?: React.ReactNode;
  done?: boolean;
  content?: React.ReactNode;
}

/** Vertical stepper with completion state. */
export function Stepper({ steps, className }: { steps: Step[]; className?: string }) {
  const current = steps.findIndex((s) => !s.done);
  return (
    <ol className={cn('relative', className)}>
      {steps.map((s, i) => {
        const active = i === current;
        return (
          <li key={i} className="relative flex gap-4 pb-8 last:pb-0">
            {i < steps.length - 1 && <span className={cn('absolute start-[13px] top-8 bottom-1 w-px', s.done ? 'bg-foreground/40' : 'bg-border')} aria-hidden />}
            <span
              className={cn(
                'relative z-[1] flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold transition-colors',
                s.done ? 'border-primary bg-primary text-primary-foreground' : active ? 'border-foreground bg-card text-foreground ring-4 ring-foreground/5' : 'border-border bg-card text-muted-foreground',
              )}
            >
              {s.done ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <div className={cn('text-sm font-semibold', !s.done && !active && 'text-muted-foreground')}>{s.title}</div>
              {s.description && <p className="mt-0.5 text-xs text-muted-foreground">{s.description}</p>}
              {s.content && <div className="mt-3">{s.content}</div>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
