import { CircleQuestionMark, ExternalLink, Settings } from "lucide-react";
import type { MouseEvent } from "react";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useApp } from "../state/AppStateProvider";

const CREDITS = [
  {
    name: "TradingView Lightweight Charts™",
    detail: "Charting library · Apache-2.0",
    url: "https://www.tradingview.com/",
  },
  {
    name: "Kronos",
    detail: "Local forecast model (NeoQuasar/Kronos-small)",
    url: "https://huggingface.co/NeoQuasar/Kronos-small",
  },
  {
    name: "Coinbase Exchange API",
    detail: "Public crypto candles & live trade stream",
    url: "https://docs.cdp.coinbase.com/exchange/docs/welcome",
  },
  {
    name: "Alpaca Markets",
    detail: "Historical U.S. stock bars (bring your own keys)",
    url: "https://alpaca.markets/",
  },
];

function openLink(event: MouseEvent<HTMLAnchorElement>, url: string) {
  if (!window.signal?.app?.openExternal) return;
  event.preventDefault();
  void window.signal.app.openExternal(url);
}

export function RightSidebar({
  onOpenSettings,
}: {
  onOpenSettings(): void;
}) {
  const { appVersion } = useApp();

  return (
    <aside
      className="flex w-12 shrink-0 flex-col items-center justify-end gap-1 border-l border-rule bg-sidebar py-2"
      aria-label="Workspace controls"
    >
      <Popover>
        <Tooltip>
          <TooltipTrigger
            render={
              <PopoverTrigger
                render={
                  <button
                    type="button"
                    className="grid size-8 place-items-center p-0"
                    aria-label="About and credits"
                  />
                }
              />
            }
          >
            <CircleQuestionMark size={16} strokeWidth={1.5} aria-hidden="true" />
          </TooltipTrigger>
          <TooltipContent side="left">About</TooltipContent>
        </Tooltip>

        <PopoverContent side="left" align="end" sideOffset={10} className="w-80">
          <div className="flex flex-col gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-col gap-0.5">
                <PopoverTitle>Signal Desk</PopoverTitle>
                <PopoverDescription>
                  Free &amp; open-source charting workspace with local Kronos forecasts.
                </PopoverDescription>
              </div>
              <span className="shrink-0 rounded bg-study-2/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-study-2">
                v{appVersion || "1.0.0"}
              </span>
            </div>

            <Separator />

            <div className="flex flex-col gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Credits &amp; Data
              </span>
              <ul className="flex flex-col gap-2">
                {CREDITS.map(item => (
                  <li key={item.name} className="flex flex-col gap-0.5">
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={event => openLink(event, item.url)}
                      className="inline-flex w-fit items-center gap-1 text-xs font-medium text-foreground hover:text-primary hover:underline"
                    >
                      {item.name}
                      <ExternalLink size={11} className="opacity-60" aria-hidden="true" />
                    </a>
                    <span className="text-[11px] leading-snug text-muted-foreground">
                      {item.detail}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Built with Electron, React, Vite, Tailwind CSS, Base UI / shadcn/ui, Lucide, PyTorch, pandas, and NumPy.
            </p>

            <div className="rounded-xl border border-border bg-input/20 px-2.5 py-2 text-[11px] leading-relaxed text-muted-foreground">
              <strong className="font-medium text-foreground">Not financial advice.</strong>{" "}
              Forecasts and backtests are experimental and for educational/research use only. Signal Desk is not affiliated with TradingView, Coinbase, or Alpaca.
            </div>
          </div>
        </PopoverContent>
      </Popover>

      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              className="grid size-8 place-items-center p-0"
              aria-label="Forecast settings"
              onClick={onOpenSettings}
            >
              <Settings size={16} strokeWidth={1.5} aria-hidden="true" />
            </button>
          }
        />
        <TooltipContent side="left">Forecast settings</TooltipContent>
      </Tooltip>
    </aside>
  );
}
