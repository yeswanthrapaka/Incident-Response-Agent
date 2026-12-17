import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X, AlertCircle, Inbox } from 'lucide-react';
import { cn } from '../../lib/utils.ts';
import { SEVERITY_META } from '../../shared/constants.ts';
import type { IncidentSeverity } from '../../shared/types.ts';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'teal';
  size?: 'sm' | 'md' | 'lg';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', type = 'button', ...props }, ref) => {
    const variants = {
      primary:
        'bg-[#2563EB] text-white hover:bg-[#1D4ED8] focus-visible:ring-[#2563EB]',
      secondary:
        'bg-[#1F2937] text-white hover:bg-[#111827] focus-visible:ring-[#1F2937]',
      teal:
        'bg-[#14B8A6] text-white hover:bg-[#0D9488] focus-visible:ring-[#14B8A6]',
      outline:
        'border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-[#111827] text-[#111827] dark:text-slate-100 hover:bg-[#F8FAFC] dark:hover:bg-slate-800',
      ghost:
        'text-[#64748B] dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-[#111827] dark:hover:text-white',
      danger:
        'bg-[#DC5252] text-white hover:bg-[#B91C1C] focus-visible:ring-[#DC5252]',
    };
    const sizes = {
      sm: 'h-8 px-3 text-xs',
      md: 'h-9 px-4 text-sm',
      lg: 'h-10 px-5 text-sm',
    };
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 disabled:opacity-50 disabled:pointer-events-none cursor-pointer',
          variants[variant],
          sizes[size],
          className,
        )}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'w-full h-9 rounded-md border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-[#0F172A] px-3 text-sm text-[#111827] dark:text-slate-100 placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#2563EB] focus:border-transparent disabled:opacity-50',
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'w-full rounded-md border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-[#0F172A] px-3 py-2 text-sm text-[#111827] dark:text-slate-100 placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#2563EB] focus:border-transparent disabled:opacity-50',
      className,
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export const SelectField = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      'w-full h-9 rounded-md border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-[#0F172A] px-3 text-sm text-[#111827] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#2563EB] disabled:opacity-50',
      className,
    )}
    {...props}
  />
));
SelectField.displayName = 'SelectField';

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        'rounded-lg border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-[#111827] text-[#111827] dark:text-slate-100',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        'px-5 py-4 border-b border-[#E2E8F0] dark:border-slate-800 flex items-center justify-between gap-4',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function CardTitle({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <h3 className={cn('text-sm font-semibold text-[#111827] dark:text-slate-100', className)}>
      {children}
    </h3>
  );
}

export function CardContent({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={cn('p-5', className)}>{children}</div>;
}

export function SeverityBadge({ severity }: { severity: string }) {
  const meta = SEVERITY_META[severity as IncidentSeverity];
  return (
    <span
      className={cn(
        'inline-flex items-center px-2 py-0.5 rounded border text-xs font-mono font-medium whitespace-nowrap',
        meta?.badgeClass || 'text-[#64748B] bg-slate-100 border-slate-200',
      )}
    >
      {severity}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    NEW: 'text-[#2563EB] bg-[#2563EB]/10 border-[#2563EB]/25',
    TRIAGED: 'text-[#0284C7] bg-[#0284C7]/10 border-[#0284C7]/25',
    INVESTIGATING: 'text-[#D97706] bg-[#F59E0B]/10 border-[#F59E0B]/30',
    MITIGATING: 'text-[#D97706] bg-[#F59E0B]/10 border-[#F59E0B]/30',
    MONITORING: 'text-[#14B8A6] bg-[#14B8A6]/10 border-[#14B8A6]/30',
    RESOLVED: 'text-[#22A06B] bg-[#22A06B]/10 border-[#22A06B]/30',
    CLOSED: 'text-[#64748B] bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700',
    CONNECTED: 'text-[#22A06B] bg-[#22A06B]/10 border-[#22A06B]/30',
    SUCCESS: 'text-[#22A06B] bg-[#22A06B]/10 border-[#22A06B]/30',
    SUCCESSFUL: 'text-[#22A06B] bg-[#22A06B]/10 border-[#22A06B]/30',
    APPROVED: 'text-[#22A06B] bg-[#22A06B]/10 border-[#22A06B]/30',
    COMPLETED: 'text-[#22A06B] bg-[#22A06B]/10 border-[#22A06B]/30',
    CONFIGURATION_REQUIRED: 'text-[#D97706] bg-[#F59E0B]/10 border-[#F59E0B]/30',
    PENDING: 'text-[#D97706] bg-[#F59E0B]/10 border-[#F59E0B]/30',
    RUNNING: 'text-[#2563EB] bg-[#2563EB]/10 border-[#2563EB]/30',
    FAILED: 'text-[#DC5252] bg-[#DC5252]/10 border-[#DC5252]/30',
    REJECTED: 'text-[#DC5252] bg-[#DC5252]/10 border-[#DC5252]/30',
    ERROR: 'text-[#DC5252] bg-[#DC5252]/10 border-[#DC5252]/30',
    OPERATIONAL: 'text-[#22A06B] bg-[#22A06B]/10 border-[#22A06B]/30',
    DEGRADED: 'text-[#D97706] bg-[#F59E0B]/10 border-[#F59E0B]/30',
    OUTAGE: 'text-[#DC5252] bg-[#DC5252]/10 border-[#DC5252]/30',
    DRAFT: 'text-[#64748B] bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700',
    IN_REVIEW: 'text-[#2563EB] bg-[#2563EB]/10 border-[#2563EB]/25',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center px-2 py-0.5 rounded border text-xs font-medium whitespace-nowrap',
        styles[status] || 'text-[#64748B] bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700',
      )}
    >
      {status.replace(/_/g, ' ')}
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'animate-pulse rounded-md bg-slate-200/80 dark:bg-slate-800',
        className,
      )}
    />
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon: Icon = Inbox,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-6 border border-dashed border-[#E2E8F0] dark:border-slate-800 rounded-lg bg-white dark:bg-[#111827]">
      <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-[#64748B] mb-3">
        <Icon className="w-5 h-5" />
      </div>
      <h4 className="text-sm font-semibold text-[#111827] dark:text-slate-100">{title}</h4>
      <p className="text-sm text-[#64748B] dark:text-slate-400 mt-1 max-w-md">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = 'Unable to load data',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="rounded-lg border border-[#DC5252]/30 bg-[#DC5252]/5 p-5 flex items-start gap-3">
      <AlertCircle className="w-5 h-5 text-[#DC5252] shrink-0 mt-0.5" />
      <div className="flex-1">
        <h4 className="text-sm font-semibold text-[#111827] dark:text-slate-100">{title}</h4>
        <p className="text-sm text-[#64748B] dark:text-slate-300 mt-0.5">{message}</p>
        {onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry} className="mt-3">
            Retry
          </Button>
        )}
      </div>
    </div>
  );
}

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/50 z-40" />
        <Dialog.Content className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[95vw] max-w-xl max-h-[85vh] overflow-y-auto rounded-lg border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-[#111827] p-6 shadow-lg">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <Dialog.Title className="text-base font-semibold text-[#111827] dark:text-slate-100">
                {title}
              </Dialog.Title>
              {description && (
                <Dialog.Description className="text-xs text-[#64748B] dark:text-slate-400 mt-1">
                  {description}
                </Dialog.Description>
              )}
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close modal"
                className="text-[#64748B] hover:text-[#111827] dark:hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
