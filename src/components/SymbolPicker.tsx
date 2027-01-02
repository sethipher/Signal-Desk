import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { RefreshCw, Search, Star, X } from "lucide-react";
import type { MarketSymbol } from "@shared/types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useMarketSymbols } from "@/features/market/useMarketSymbols";
import { symbolPattern } from "../model";
import type { Source } from "../model";

const PREFERRED_QUOTES = ["USD", "USDC", "EUR", "BTC"];
const INITIAL_LIMIT = 120;

interface PickerItem {
  symbol: string;
  base: string;
  quote?: string;
  displayName: string;
  badge: string;
  kind: "coinbase" | "custom";
  section: "pinned" | "recent" | "results" | "all" | "custom";
  source?: Source;
}

interface SymbolPickerProps {
  open: boolean;
  currentSymbol: string;
  activePaneIndex: number;
  favorites: string[];
  recentSymbols: string[];
  onClose(): void;
  onSelect(symbol: string, options?: { source?: Source }): void;
  onToggleFavorite(symbol: string): void;
}

function scoreMatch(item: MarketSymbol, query: string): number {
  const sym = item.symbol.toUpperCase();
  const base = item.base.toUpperCase();
  const display = item.displayName.toUpperCase();
  if (sym === query) return 0;
  if (base === query) return item.quote === "USD" ? 1 : 2;
  if (base.startsWith(query)) return item.quote === "USD" ? 3 : 4;
  if (sym.startsWith(query)) return 5;
  if (display.startsWith(query)) return 6;
  if (base.includes(query)) return 7;
  if (sym.includes(query) || display.includes(query)) return 8;
  return -1;
}

function toPickerItem(
  entry: MarketSymbol,
  section: PickerItem["section"]
): PickerItem {
  return {
    symbol: entry.symbol,
    base: entry.base,
    quote: entry.quote,
    displayName: entry.displayName,
    badge: "Coinbase",
    kind: "coinbase",
    section,
    source: "market",
  };
}

function fallbackItem(
  symbol: string,
  section: PickerItem["section"],
  bySymbol: Map<string, MarketSymbol>
): PickerItem {
  const known = bySymbol.get(symbol);
  if (known) return toPickerItem(known, section);
  const isCrypto = symbol.includes("-");
  const [base, quote] = isCrypto ? symbol.split("-") : [symbol, undefined];
  return {
    symbol,
    base,
    quote,
    displayName: isCrypto ? `${base}/${quote}` : symbol,
    badge: isCrypto ? "Crypto" : "Stock / Ticker",
    kind: isCrypto ? "coinbase" : "custom",
    section,
    source: isCrypto ? "market" : undefined,
  };
}

export function SymbolPicker({
  open,
  currentSymbol,
  activePaneIndex,
  favorites,
  recentSymbols,
  onClose,
  onSelect,
  onToggleFavorite,
}: SymbolPickerProps) {
  const { symbols, loading, error, isFallback, refresh } = useMarketSymbols(open);
  const [query, setQuery] = useState("");
  const [quoteFilter, setQuoteFilter] = useState<string>("USD");
  const [showAll, setShowAll] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setShowAll(false);
    setHighlightIndex(0);
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const bySymbol = useMemo(() => {
    const map = new Map<string, MarketSymbol>();
    for (const item of symbols) map.set(item.symbol, item);
    return map;
  }, [symbols]);

  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);

  const quoteTabs = useMemo(() => {
    const present = new Set(symbols.map(item => item.quote));
    const ordered = PREFERRED_QUOTES.filter(quote => present.has(quote));
    return [...ordered, "ALL"];
  }, [symbols]);

  const normalizedQuote = quoteTabs.includes(quoteFilter) ? quoteFilter : "ALL";
  const normalizedQuery = query.trim().toUpperCase();

  const { items, totalCatalogCount, hiddenCount, searchedAllQuotes } = useMemo(() => {
    if (normalizedQuery) {
      const explicitPair = normalizedQuery.includes("-");
      const pool = explicitPair || normalizedQuote === "ALL"
        ? symbols
        : symbols.filter(item => item.quote === normalizedQuote);

      let matches = pool
        .map(item => ({ item, score: scoreMatch(item, normalizedQuery) }))
        .filter(entry => entry.score >= 0)
        .sort((a, b) => a.score - b.score || a.item.symbol.localeCompare(b.item.symbol))
        .map(entry => toPickerItem(entry.item, "results"));

      let broadened = false;
      if (!matches.length && !explicitPair && normalizedQuote !== "ALL") {
        matches = symbols
          .map(item => ({ item, score: scoreMatch(item, normalizedQuery) }))
          .filter(entry => entry.score >= 0)
          .sort((a, b) => a.score - b.score || a.item.symbol.localeCompare(b.item.symbol))
          .map(entry => toPickerItem(entry.item, "results"));
        broadened = matches.length > 0;
      }

      const visible = showAll ? matches : matches.slice(0, INITIAL_LIMIT);
      const exactExists = matches.some(item => item.symbol === normalizedQuery);
      const canLoadCustom = symbolPattern.test(normalizedQuery) && !exactExists;

      const list = [...visible];
      if (canLoadCustom) {
        const isCrypto = normalizedQuery.includes("-");
        const custom: PickerItem = {
          symbol: normalizedQuery,
          base: isCrypto ? normalizedQuery.split("-")[0] : normalizedQuery,
          quote: isCrypto ? normalizedQuery.split("-")[1] : undefined,
          displayName: isCrypto ? normalizedQuery.replace("-", "/") : `Load ${normalizedQuery}`,
          badge: isCrypto ? "Custom pair" : "Stock / Ticker",
          kind: "custom",
          section: "custom",
          source: isCrypto ? "market" : undefined,
        };
        if (matches.length === 0) list.unshift(custom);
        else list.push(custom);
      }

      return {
        items: list,
        totalCatalogCount: matches.length,
        hiddenCount: Math.max(0, matches.length - visible.length),
        searchedAllQuotes: broadened,
      };
    }

    const pinned = favorites.map(symbol => fallbackItem(symbol, "pinned", bySymbol));
    const pinnedSet = new Set(pinned.map(item => item.symbol));
    const recent = recentSymbols
      .filter(symbol => !pinnedSet.has(symbol))
      .map(symbol => fallbackItem(symbol, "recent", bySymbol));
    const seen = new Set([...pinnedSet, ...recent.map(item => item.symbol)]);

    const catalog = (normalizedQuote === "ALL"
      ? symbols
      : symbols.filter(item => item.quote === normalizedQuote)
    )
      .filter(item => !seen.has(item.symbol))
      .map(item => toPickerItem(item, "all"));

    const visibleCatalog = showAll ? catalog : catalog.slice(0, INITIAL_LIMIT);

    return {
      items: [...pinned, ...recent, ...visibleCatalog],
      totalCatalogCount: catalog.length,
      hiddenCount: Math.max(0, catalog.length - visibleCatalog.length),
      searchedAllQuotes: false,
    };
  }, [symbols, favorites, recentSymbols, bySymbol, normalizedQuery, normalizedQuote, showAll]);

  useEffect(() => {
    setHighlightIndex(0);
  }, [normalizedQuery, normalizedQuote]);

  useEffect(() => {
    if (!open || highlightIndex >= items.length) {
      if (items.length && highlightIndex >= items.length) setHighlightIndex(items.length - 1);
      return;
    }
    const row = listRef.current?.querySelector<HTMLElement>(`[data-picker-index="${highlightIndex}"]`);
    row?.scrollIntoView({ block: "nearest" });
  }, [highlightIndex, items.length, open]);

  function choose(item: PickerItem) {
    onSelect(item.symbol, item.source ? { source: item.source } : undefined);
    onClose();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (items.length) setHighlightIndex(index => (index + 1) % items.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (items.length) setHighlightIndex(index => (index - 1 + items.length) % items.length);
    } else if (event.key === "Enter") {
      const target = items[highlightIndex];
      if (!target) return;
      event.preventDefault();
      choose(target);
    }
  }

  const sectionLabels: Record<PickerItem["section"], string> = {
    pinned: "Pinned",
    recent: "Recent",
    results: searchedAllQuotes ? "Matches (all quotes)" : "Matches",
    all: normalizedQuote === "ALL" ? "All Coinbase pairs" : `Coinbase ${normalizedQuote} pairs`,
    custom: "Direct ticker",
  };

  return (
    <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <DialogContent
        className="flex flex-col gap-3 p-0 sm:max-w-lg overflow-hidden"
        showCloseButton={true}
        onKeyDown={handleKeyDown}
      >
        <DialogHeader className="px-4 pt-4 pb-0">
          <DialogTitle>Symbol search</DialogTitle>
          <DialogDescription>
            Chart {activePaneIndex + 1} · Search Coinbase crypto pairs or type a stock ticker
          </DialogDescription>
        </DialogHeader>

        <div className="px-4 flex flex-col gap-2.5">
          <div className="relative flex items-center">
            <Search
              size={15}
              className="pointer-events-none absolute left-3 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              ref={inputRef}
              type="text"
              value={query}
              onChange={event => {
                setQuery(event.target.value);
                setShowAll(false);
              }}
              placeholder="Search BTC, DOGE, SOL-USD, or stock ticker like AAPL..."
              aria-label="Search symbol or ticker"
              spellCheck={false}
              autoComplete="off"
              className="h-9 rounded-lg border border-rule bg-surface pl-9 pr-8 text-sm uppercase placeholder:normal-case"
            />
            {query && (
              <button
                type="button"
                data-slot="picker-clear"
                aria-label="Clear search"
                onClick={() => {
                  setQuery("");
                  inputRef.current?.focus();
                }}
                className="absolute right-2 grid size-6 place-items-center rounded text-muted-foreground hover:text-ink hover:bg-raised"
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 flex-wrap" role="tablist" aria-label="Quote currency filter">
              {quoteTabs.map(tab => {
                const active = normalizedQuote === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    data-slot="picker-tab"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setQuoteFilter(tab);
                      setShowAll(false);
                    }}
                    className={
                      active
                        ? "h-7 px-2.5 rounded-md border border-primary bg-accent-wash text-xs font-medium text-primary cursor-pointer"
                        : "h-7 px-2.5 rounded-md border border-rule bg-surface text-xs text-muted-foreground hover:text-ink hover:bg-raised cursor-pointer"
                    }
                  >
                    {tab === "ALL" ? "All" : tab}
                  </button>
                );
              })}
            </div>

            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={loading}
              onClick={refresh}
              title="Refresh Coinbase pair list"
              className="text-muted-foreground hover:text-ink shrink-0"
            >
              <RefreshCw size={12} className={loading ? "animate-spin" : undefined} aria-hidden="true" />
              Refresh
            </Button>
          </div>
        </div>

        <div
          ref={listRef}
          role="listbox"
          aria-label="Available symbols"
          className="max-h-[48vh] min-h-[200px] overflow-y-auto border-t border-rule px-2 py-2 flex flex-col gap-0.5"
        >
          {items.length === 0 ? (
            <div className="py-10 px-4 text-center text-sm text-muted-foreground">
              {loading ? "Loading Coinbase pairs…" : "No matching symbols found."}
            </div>
          ) : (
            items.map((item, index) => {
              const showSectionHeader =
                index === 0 || items[index - 1].section !== item.section;
              const isHighlighted = index === highlightIndex;
              const isCurrent = item.symbol === currentSymbol;
              const isFavorite = favoriteSet.has(item.symbol);
              return (
                <div key={`${item.section}:${item.symbol}`}>
                  {showSectionHeader && (
                    <div className="px-2 pt-2 pb-1 text-[0.7rem] font-medium uppercase tracking-wider text-muted-foreground">
                      {sectionLabels[item.section]}
                    </div>
                  )}
                  <div
                    role="option"
                    aria-selected={isHighlighted}
                    data-picker-index={index}
                    onMouseEnter={() => setHighlightIndex(index)}
                    onClick={() => choose(item)}
                    className={[
                      "group flex items-center gap-2 rounded-md px-2 py-1.5 cursor-pointer transition-colors",
                      isHighlighted ? "bg-raised text-ink" : "hover:bg-raised/60",
                      isCurrent ? "ring-1 ring-inset ring-primary/50" : "",
                    ].join(" ")}
                  >
                    <button
                      type="button"
                      data-slot="picker-star"
                      aria-label={isFavorite ? `Unpin ${item.symbol}` : `Pin ${item.symbol}`}
                      title={isFavorite ? "Remove from pinned" : "Pin to favorites"}
                      onClick={event => {
                        event.stopPropagation();
                        onToggleFavorite(item.symbol);
                      }}
                      className={
                        isFavorite
                          ? "grid size-6 shrink-0 place-items-center rounded text-primary hover:bg-surface cursor-pointer"
                          : "grid size-6 shrink-0 place-items-center rounded text-muted-foreground/50 hover:text-ink hover:bg-surface cursor-pointer"
                      }
                    >
                      <Star
                        size={13}
                        fill={isFavorite ? "currentColor" : "none"}
                        aria-hidden="true"
                      />
                    </button>

                    <div className="flex min-w-0 flex-1 items-baseline gap-2">
                      <span className="font-numbers text-sm font-semibold text-ink">
                        {item.symbol}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">
                        {item.displayName !== item.symbol ? item.displayName : ""}
                      </span>
                    </div>

                    <span className="shrink-0 rounded border border-rule bg-surface px-1.5 py-0.5 text-[0.68rem] text-muted-foreground">
                      {item.badge}
                    </span>
                  </div>
                </div>
              );
            })
          )}

          {hiddenCount > 0 && (
            <button
              type="button"
              data-slot="picker-more"
              onClick={() => setShowAll(true)}
              className="mt-1 w-full rounded-md border border-dashed border-rule py-1.5 text-xs text-muted-foreground hover:bg-raised hover:text-ink cursor-pointer"
            >
              Show {hiddenCount} more pairs ({totalCatalogCount} total)
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-rule bg-surface/50 px-4 py-2 text-xs text-muted-foreground">
          <span className="truncate">
            {error
              ? `Offline list · ${error}`
              : isFallback
                ? "Using starter list"
                : `${symbols.length} active Coinbase pairs`}
          </span>
          <span className="shrink-0 font-numbers text-[0.7rem]">
            ↑↓ move · Enter load · Esc close
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
