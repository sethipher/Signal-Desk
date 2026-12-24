import type { CSSProperties, ReactNode } from "react";

// INDICATOR COMPONENT (KRONOS FORCAST, EMA, SMA, etc)
export function ChartLegendRow({
  label,
  actions,
  color,
  hidden = false,
  role,
  dataAttributes,
}: {
  label: ReactNode;
  actions?: ReactNode;
  color?: string;
  hidden?: boolean;
  role?: string;
  dataAttributes?: Record<`data-${string}`, string | boolean | undefined>;
}) {
  const style = color
    ? ({ "--legend-color": color } as CSSProperties)
    : undefined;

  return (
    <div
      className="group/row inline-flex items-center w-fit max-w-full text-[0.813rem] leading-[1.25] tabular-nums pointer-events-auto text-[var(--legend-color,var(--muted-foreground))] data-[hidden=true]:text-muted-foreground"
      style={style}
      data-hidden={hidden || undefined}
      role={role}
      {...dataAttributes}
    >
      <div className="group/pill inline-flex items-center gap-[6px] min-w-0 px-[6px] py-[2px] -my-[2px] -ml-[6px] border border-transparent rounded-[5px] [transition:background-color_120ms_ease,border-color_120ms_ease,box-shadow_120ms_ease,transform_120ms_ease,opacity_120ms_ease] group-data-[hidden=true]/row:opacity-60 hover:bg-raised hover:border-rule hover:shadow-[0_4px_12px_#0006] hover:-translate-y-px hover:opacity-100 focus-within:bg-raised focus-within:border-rule focus-within:shadow-[0_4px_12px_#0006] focus-within:-translate-y-px focus-within:opacity-100 group-data-[hidden=true]/row:hover:opacity-85 group-data-[hidden=true]/row:focus-within:opacity-85">
        <span className="overflow-hidden text-ellipsis whitespace-nowrap">
          {label}
        </span>
        {actions && 
          <div className="inline-flex items-center gap-[2px] shrink-0">
            {actions}
          </div>
        }
      </div>
    </div>
  );
}

// THE ACTIONS WITHIN THAT INDICATOR (SETTINGS, HIDE, X)
export function ChartLegendAction({
  label,
  onClick,
  pressed,
  keepVisibleWhenHidden = false,
  children,
}: {
  label: string;
  onClick(): void;
  pressed?: boolean;
  keepVisibleWhenHidden?: boolean;
  children: ReactNode;
}) {
  const visibilityClasses = keepVisibleWhenHidden
    ? "group-data-[hidden=true]/row:opacity-100 group-data-[hidden=true]/row:pointer-events-auto group-data-[hidden=true]/row:scale-100"
    : "";

  return (
    <button
      type="button"
      className={`inline-grid place-items-center w-[22px] min-h-[22px] p-0 border border-transparent bg-transparent text-muted-foreground opacity-0 pointer-events-none scale-[0.92] [transition:opacity_120ms_ease,transform_120ms_ease,color_120ms_ease,background-color_120ms_ease] group-hover/pill:opacity-100 group-hover/pill:pointer-events-auto group-hover/pill:scale-100 group-focus-within/pill:opacity-100 group-focus-within/pill:pointer-events-auto group-focus-within/pill:scale-100 aria-pressed:text-muted-foreground aria-pressed:border-transparent aria-pressed:bg-transparent hover:text-ink hover:bg-surface hover:border-rule aria-pressed:hover:text-ink aria-pressed:hover:bg-surface aria-pressed:hover:border-rule ${visibilityClasses}`}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
