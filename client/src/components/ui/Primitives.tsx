import React, { useEffect, useId, useRef } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
} from 'lucide-react';
import type { ToastItem } from '@client/features/types';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  title?: string;
  subtitle?: string;
  headerAction?: React.ReactNode;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  interactive?: boolean;
  accentBorder?: boolean;
}

export function Card({
  title,
  subtitle,
  headerAction,
  padding = 'md',
  interactive = false,
  accentBorder = false,
  className = '',
  children,
  ...rest
}: CardProps) {
  const classes = [
    'ui-card',
    interactive ? 'ui-card--interactive' : '',
    accentBorder ? 'ui-card--accent' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} {...rest}>
      {(title || subtitle || headerAction) && (
        <div className="ui-card__header">
          <div style={{ minWidth: 0 }}>
            {title && <h3 className="ui-card__title">{title}</h3>}
            {subtitle && <p className="ui-card__subtitle">{subtitle}</p>}
          </div>
          {headerAction && <div style={{ flexShrink: 0 }}>{headerAction}</div>}
        </div>
      )}
      <div className={`ui-card__body--${padding}`}>{children}</div>
    </div>
  );
}

export type BadgeTone =
  | 'neutral'
  | 'brand'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'viral';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  size?: 'sm' | 'md';
  dot?: boolean;
}

export function Badge({
  tone = 'neutral',
  size = 'sm',
  dot = false,
  className = '',
  children,
  ...rest
}: BadgeProps) {
  const classes = ['ui-badge', `ui-badge--${tone}`, `ui-badge--${size}`, className]
    .filter(Boolean)
    .join(' ');

  return (
    <span className={classes} {...rest}>
      {dot && <span className="ui-badge__dot" aria-hidden="true" />}
      {children}
    </span>
  );
}

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  fullWidth?: boolean;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  leftIcon,
  rightIcon,
  fullWidth = false,
  type = 'button',
  disabled,
  className = '',
  children,
  ...rest
}: ButtonProps) {
  const classes = [
    'ui-btn',
    `ui-btn--${variant}`,
    `ui-btn--${size}`,
    fullWidth ? 'ui-btn--full' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button type={type} className={classes} disabled={disabled || loading} {...rest}>
      {loading ? <span className="ui-spinner" aria-hidden="true" /> : leftIcon}
      {children}
      {!loading && rightIcon}
    </button>
  );
}

export interface MetricTileProps {
  label: string;
  value: string | number;
  delta?: string;
  deltaTone?: 'positive' | 'negative' | 'neutral';
  hint?: string;
  icon?: React.ReactNode;
  accent?: string;
  className?: string;
}

export function MetricTile({
  label,
  value,
  delta,
  deltaTone = 'neutral',
  hint,
  icon,
  accent,
  className = '',
}: MetricTileProps) {
  return (
    <div
      className={`ui-metric-tile ${className}`.trim()}
      style={
        accent
          ? ({ '--tile-accent': accent } as React.CSSProperties)
          : undefined
      }
    >
      <div className="ui-metric-tile__top">
        <span>{label}</span>
        {icon && (
          <span
            className="ui-metric-tile__icon"
            style={{ color: accent ?? 'var(--text-secondary)' }}
          >
            {icon}
          </span>
        )}
      </div>
      <div className="ui-metric-tile__value tabular-nums">{value}</div>
      {(delta || hint) && (
        <div className="ui-metric-tile__footer">
          {delta && (
            <span
              className={
                deltaTone === 'positive'
                  ? 'ui-metric-tile__delta--positive'
                  : deltaTone === 'negative'
                    ? 'ui-metric-tile__delta--negative'
                    : ''
              }
            >
              {delta}
            </span>
          )}
          {hint && <span>{hint}</span>}
        </div>
      )}
    </div>
  );
}

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  compact?: boolean;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  compact = false,
  className = '',
}: EmptyStateProps) {
  return (
    <div
      className={`ui-empty-state ${compact ? 'ui-empty-state--compact' : ''} ${className}`.trim()}
    >
      {icon && <div className="ui-empty-state__icon">{icon}</div>}
      <div className="ui-empty-state__title">{title}</div>
      <p className="ui-empty-state__desc">{description}</p>
      {action && <div style={{ marginTop: 6 }}>{action}</div>}
    </div>
  );
}

export interface NativeDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  closeOnBackdrop?: boolean;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Native <dialog> modal following Modern Web Guidance:
 * - Opens via showModal() for native top-layer, inert page, focus containment, and Esc handling.
 * - Uses declarative closedby="any" + pointerdown/pointerup bounding-box fallback for Safari/older browsers.
 * - Never adds role="dialog" or aria-modal (native modal provides both).
 */
export function NativeDialog({
  open,
  onClose,
  title,
  subtitle,
  size = 'md',
  closeOnBackdrop = true,
  footer,
  children,
}: NativeDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onCloseRef.current();
    };

    dialog.addEventListener('close', handleClose);

    // Fallback light-dismiss for browsers without native <dialog closedby> support
    const supportsClosedBy = 'closedBy' in HTMLDialogElement.prototype;
    let pressedOutside = false;

    const isOutside = (e: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (!closeOnBackdrop) return;
      pressedOutside = isOutside(e);
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (!closeOnBackdrop) return;
      if (pressedOutside && isOutside(e) && dialog.open) {
        dialog.close();
      }
      pressedOutside = false;
    };

    if (!supportsClosedBy && closeOnBackdrop) {
      dialog.addEventListener('pointerdown', handlePointerDown);
      dialog.addEventListener('pointerup', handlePointerUp);
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      if (!supportsClosedBy && closeOnBackdrop) {
        dialog.removeEventListener('pointerdown', handlePointerDown);
        dialog.removeEventListener('pointerup', handlePointerUp);
      }
    };
  }, [closeOnBackdrop]);

  const closedByAttr = {
    closedby: closeOnBackdrop ? 'any' : 'closerequest',
  } as Record<string, string>;

  return (
    <dialog
      ref={dialogRef}
      className={`ui-dialog ui-dialog--${size}`}
      aria-labelledby={titleId}
      {...closedByAttr}
    >
      <div className="ui-dialog__header">
        <div style={{ minWidth: 0 }}>
          <h1 id={titleId} className="ui-dialog__title">
            {title}
          </h1>
          {subtitle && <p className="ui-dialog__subtitle">{subtitle}</p>}
        </div>
        <button
          type="button"
          className="ui-dialog__close"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close dialog"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="ui-dialog__body">{children}</div>
      {footer && <div className="ui-dialog__footer">{footer}</div>}
    </dialog>
  );
}

export interface ToastStackProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  if (toasts.length === 0) return null;

  return (
    <div className="ui-toast-stack" role="status" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => {
        const Icon =
          toast.tone === 'success'
            ? CheckCircle2
            : toast.tone === 'warning'
              ? AlertTriangle
              : toast.tone === 'error'
                ? AlertCircle
                : Info;

        const iconColor =
          toast.tone === 'success'
            ? 'var(--tone-success-text)'
            : toast.tone === 'warning'
              ? 'var(--tone-warning-text)'
              : toast.tone === 'error'
                ? 'var(--tone-danger-text)'
                : 'var(--tone-info-text)';

        return (
          <div key={toast.id} className={`ui-toast ui-toast--${toast.tone}`}>
            <Icon
              size={17}
              style={{ color: iconColor, flexShrink: 0, marginTop: 1 }}
              aria-hidden="true"
            />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="ui-toast__title">{toast.title}</div>
              {toast.description && <div className="ui-toast__desc">{toast.description}</div>}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              style={{
                border: 0,
                background: 'transparent',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                padding: 2,
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export interface LayerTabOption<T extends string = string> {
  id: T;
  label: string;
  count?: number;
  icon?: React.ReactNode;
}

export interface LayerTabsProps<T extends string = string> {
  value: T;
  onChange: (next: T) => void;
  options: Array<LayerTabOption<T>>;
  ariaLabel: string;
}

export function LayerTabs<T extends string = string>({
  value,
  onChange,
  options,
  ariaLabel,
}: LayerTabsProps<T>) {
  return (
    <div className="ux-layer-tabs" role="tablist" aria-label={ariaLabel}>
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={`ux-layer-tab ${active ? 'ux-layer-tab--active' : ''}`}
            onClick={() => onChange(opt.id)}
          >
            {opt.icon}
            <span>{opt.label}</span>
            {opt.count !== undefined && (
              <span className="ux-layer-tab__count tabular-nums">{opt.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
