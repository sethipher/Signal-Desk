import { useEffect, useState } from "react";
import type { FormEvent, MouseEvent } from "react";
import { ChevronDown, ExternalLink, Eye, EyeOff, SlidersHorizontal } from "lucide-react";
import type { MarketCredentialsStatus } from "@shared/types";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useApp } from "../state/AppStateProvider";
import { useToast } from "../state/ToastProvider";

interface AppSettingsModalProps {
  open: boolean;
  onClose(): void;
  onCredentialsChange(): void;
  onOpenForecastSettings(): void;
}

const DEFAULT_STATUS: MarketCredentialsStatus = {
  stockConfigured: false,
  stockSource: "none",
  keyHint: null,
  encryptionAvailable: true,
};

function openExternal(event: MouseEvent<HTMLAnchorElement>, url: string) {
  if (!window.signal?.app?.openExternal) return;
  event.preventDefault();
  void window.signal.app.openExternal(url);
}

export function AppSettingsModal({
  open,
  onClose,
  onCredentialsChange,
  onOpenForecastSettings,
}: AppSettingsModalProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={nextOpen => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="sm:max-w-115">
        {open && (
          <AppSettingsForm
            onClose={onClose}
            onCredentialsChange={onCredentialsChange}
            onOpenForecastSettings={onOpenForecastSettings}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function AppSettingsForm({
  onClose,
  onCredentialsChange,
  onOpenForecastSettings,
}: Omit<AppSettingsModalProps, "open">) {
  const { state } = useApp();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState("market-data");
  const [status, setStatus] = useState<MarketCredentialsStatus>(DEFAULT_STATUS);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [alpacaExpanded, setAlpacaExpanded] = useState(false);
  const [keyId, setKeyId] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [busy, setBusy] = useState<"save" | "clear" | "test" | null>(null);
  const [error, setError] = useState("");
  const [testNotice, setTestNotice] = useState<{ ok: boolean; message: string } | null>(null);

  const hasMarketApi = Boolean(window.signal?.market?.credentials);

  useEffect(() => {
    let active = true;
    if (!hasMarketApi) {
      setLoadingStatus(false);
      return;
    }
    setLoadingStatus(true);
    void window.signal.market
      .credentials()
      .then(result => {
        if (!active) return;
        if (result.ok && result.data) {
          setStatus(result.data);
        } else {
          setError(result.message ?? "Could not load API key status.");
        }
      })
      .catch(() => {
        if (active) setError("Could not load API key status.");
      })
      .finally(() => {
        if (active) setLoadingStatus(false);
      });
    return () => {
      active = false;
    };
  }, [hasMarketApi]);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hasMarketApi) return;
    const cleanKey = keyId.trim();
    const cleanSecret = secretKey.trim();
    if (!cleanKey || !cleanSecret) {
      setError("Enter both an Alpaca Key ID and Secret Key.");
      return;
    }
    setError("");
    setTestNotice(null);
    setBusy("save");
    try {
      const result = await window.signal.market.saveCredentials({
        keyId: cleanKey,
        secretKey: cleanSecret,
      });
      if (!result.ok || !result.data) {
        setError(result.message ?? "Could not save Alpaca API keys.");
        return;
      }
      setStatus(result.data);
      setKeyId("");
      setSecretKey("");
      setShowSecret(false);
      setAlpacaExpanded(false);
      onCredentialsChange();
      toast.success(result.message ?? "Alpaca API keys saved securely.");
    } catch {
      setError("Could not save Alpaca API keys.");
    } finally {
      setBusy(null);
    }
  }

  async function handleClear() {
    if (!hasMarketApi) return;
    setError("");
    setTestNotice(null);
    setBusy("clear");
    try {
      const result = await window.signal.market.clearCredentials();
      if (!result.ok || !result.data) {
        setError(result.message ?? "Could not remove saved API keys.");
        return;
      }
      setStatus(result.data);
      onCredentialsChange();
      toast.info(result.message ?? "Saved Alpaca API keys removed.");
    } catch {
      setError("Could not remove saved API keys.");
    } finally {
      setBusy(null);
    }
  }

  async function handleTest() {
    if (!hasMarketApi) return;
    const cleanKey = keyId.trim();
    const cleanSecret = secretKey.trim();
    if ((cleanKey && !cleanSecret) || (!cleanKey && cleanSecret)) {
      setError("Enter both an Alpaca Key ID and Secret Key to test them.");
      return;
    }
    setError("");
    setTestNotice(null);
    setBusy("test");
    try {
      const payload = cleanKey && cleanSecret ? { keyId: cleanKey, secretKey: cleanSecret } : undefined;
      const result = await window.signal.market.testCredentials(payload);
      setTestNotice({
        ok: result.ok,
        message: result.message ?? (result.ok ? "Connected to Alpaca Markets." : "Connection failed."),
      });
    } catch {
      setTestNotice({ ok: false, message: "Could not verify Alpaca API keys." });
    } finally {
      setBusy(null);
    }
  }

  const canTest =
    hasMarketApi &&
    busy === null &&
    ((keyId.trim() !== "" && secretKey.trim() !== "") || status.stockConfigured);

  const canSave =
    hasMarketApi &&
    status.encryptionAvailable &&
    busy === null &&
    keyId.trim() !== "" &&
    secretKey.trim() !== "";

  return (
    <div className="flex flex-col gap-5">
      <DialogHeader>
        <DialogTitle>Settings</DialogTitle>
        <DialogDescription className="sr-only">
          Manage market data API keys and desktop app preferences.
        </DialogDescription>
      </DialogHeader>

      <Tabs
        value={activeTab}
        onValueChange={next => setActiveTab(String(next))}
        className="gap-0"
      >
        <TabsList variant="line" className="gap-4 p-0">
          <TabsTrigger value="market-data" className="px-0">
            Market Data
          </TabsTrigger>
          <TabsTrigger value="general" className="px-0">
            General
          </TabsTrigger>
        </TabsList>
        <Separator className="mt-0.75 mb-4" />

        <TabsContent value="market-data" className="flex flex-col gap-4">
          <div className="flex flex-col overflow-hidden rounded-xl border border-border bg-input/20">
            <div className="flex items-center justify-between gap-2 p-3 text-xs">
              <div className="flex flex-col gap-0.5">
                <span className="font-medium text-foreground">Crypto · Coinbase Exchange</span>
                <span className="text-[11px] text-muted-foreground">
                  Public live feed &amp; candles
                </span>
              </div>
              <span className="shrink-0 rounded bg-up/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-up">
                No key needed
              </span>
            </div>

            <Separator />

            <button
              type="button"
              aria-expanded={alpacaExpanded}
              onClick={() => setAlpacaExpanded(current => !current)}
              className="flex w-full cursor-pointer items-center justify-between gap-2 p-3 text-left text-xs transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
            >
              <div className="flex flex-col gap-0.5">
                <span className="font-medium text-foreground">U.S. Stocks · Alpaca Markets</span>
                <span className="text-[11px] text-muted-foreground">
                  {loadingStatus
                    ? "Checking credentials…"
                    : status.stockConfigured
                      ? status.stockSource === "settings"
                        ? `Saved locally (${status.keyHint ?? "encrypted"}) · Click to manage`
                        : `Loaded from environment (${status.keyHint ?? "env"}) · Click to override`
                      : "Delayed historical bars · Click to add API keys"}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span
                  className={
                    status.stockConfigured
                      ? "rounded bg-up/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-up"
                      : "rounded bg-down/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-down"
                  }
                >
                  {loadingStatus ? "…" : status.stockConfigured ? "Configured" : "Not set"}
                </span>
                <ChevronDown
                  size={14}
                  aria-hidden="true"
                  className={`text-muted-foreground transition-transform duration-150 ${alpacaExpanded ? "rotate-180" : ""}`}
                />
              </div>
            </button>

            {alpacaExpanded && (
              <form
                id="alpaca-credentials-form"
                className="flex flex-col gap-3.5 border-t border-border/60 bg-background/40 p-3.5"
                onSubmit={handleSave}
              >
                <FieldGroup className="gap-3.5">
                  <Field>
                    <FieldLabel htmlFor="alpaca-key-id">Alpaca Key ID</FieldLabel>
                    <Input
                      id="alpaca-key-id"
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={status.stockConfigured && status.keyHint ? status.keyHint : "PK..."}
                      value={keyId}
                      disabled={!hasMarketApi || !status.encryptionAvailable || busy !== null}
                      onChange={event => {
                        setError("");
                        setTestNotice(null);
                        setKeyId(event.target.value);
                      }}
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="alpaca-secret-key">Alpaca Secret Key</FieldLabel>
                    <InputGroup>
                      <InputGroupInput
                        id="alpaca-secret-key"
                        type={showSecret ? "text" : "password"}
                        autoComplete="off"
                        spellCheck={false}
                        placeholder={status.stockConfigured ? "Enter new secret to replace" : "Your secret key"}
                        value={secretKey}
                        disabled={!hasMarketApi || !status.encryptionAvailable || busy !== null}
                        onChange={event => {
                          setError("");
                          setTestNotice(null);
                          setSecretKey(event.target.value);
                        }}
                      />
                      <InputGroupAddon align="inline-end">
                        <InputGroupButton
                          size="icon-xs"
                          aria-label={showSecret ? "Hide secret key" : "Show secret key"}
                          title={showSecret ? "Hide secret key" : "Show secret key"}
                          onClick={() => setShowSecret(current => !current)}
                        >
                          {showSecret ? <EyeOff /> : <Eye />}
                        </InputGroupButton>
                      </InputGroupAddon>
                    </InputGroup>
                    <FieldDescription>
                      Encrypted locally with your OS keyring.{" "}
                      <a
                        href="https://alpaca.markets/"
                        target="_blank"
                        rel="noreferrer"
                        onClick={event => openExternal(event, "https://alpaca.markets/")}
                        className="inline-flex items-center gap-0.5 text-foreground hover:text-primary hover:underline"
                      >
                        Get free keys
                        <ExternalLink size={10} className="opacity-60" aria-hidden="true" />
                      </a>
                    </FieldDescription>
                  </Field>
                </FieldGroup>

                {!hasMarketApi && (
                  <FieldError>Open Signal Desk in Electron to save API keys.</FieldError>
                )}
                {hasMarketApi && !status.encryptionAvailable && (
                  <FieldError>
                    Secure OS storage is unavailable here. Set APCA_API_KEY_ID and APCA_API_SECRET_KEY
                    in your environment instead.
                  </FieldError>
                )}
                {error && <FieldError>{error}</FieldError>}
                {testNotice && (
                  <p
                    role="status"
                    className={testNotice.ok ? "text-xs text-up" : "text-xs text-down"}
                  >
                    {testNotice.message}
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!canTest}
                      onClick={() => void handleTest()}
                    >
                      {busy === "test" ? "Testing…" : "Test"}
                    </Button>
                    {status.stockSource === "settings" && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy !== null}
                        onClick={() => void handleClear()}
                      >
                        {busy === "clear" ? "Removing…" : "Clear"}
                      </Button>
                    )}
                  </div>
                  <Button type="submit" size="sm" disabled={!canSave}>
                    {busy === "save" ? "Saving…" : "Save keys"}
                  </Button>
                </div>
              </form>
            )}
          </div>
        </TabsContent>

        <TabsContent value="general" className="flex flex-col gap-4">
          <FieldGroup className="gap-3.5">
            <Field orientation="horizontal">
              <Checkbox
                id="settings-start-with-windows"
                checked={Boolean(state?.startWithWindows)}
                disabled={!window.signal?.state}
                onCheckedChange={checked => {
                  void window.signal?.state?.setStartWithWindows(Boolean(checked));
                }}
              />
              <FieldContent>
                <FieldLabel htmlFor="settings-start-with-windows">Start with Windows</FieldLabel>
                <FieldDescription>
                  Launch Signal Desk automatically when you sign in.
                </FieldDescription>
              </FieldContent>
            </Field>

            <Field orientation="horizontal">
              <Checkbox
                id="settings-start-minimized"
                checked={Boolean(state?.startMinimized)}
                disabled={!window.signal?.state}
                onCheckedChange={checked => {
                  void window.signal?.state?.setStartMinimized(Boolean(checked));
                }}
              />
              <FieldContent>
                <FieldLabel htmlFor="settings-start-minimized">Start minimized</FieldLabel>
                <FieldDescription>
                  Keep Signal Desk in the system tray when launched at startup.
                </FieldDescription>
              </FieldContent>
            </Field>
          </FieldGroup>

          <Separator />

          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium text-foreground">Kronos Forecast</span>
              <span className="text-xs text-muted-foreground">
                Configure forecast horizon, context, sampling, and overlay display.
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0"
              onClick={() => {
                onClose();
                onOpenForecastSettings();
              }}
            >
              <SlidersHorizontal data-icon="inline-start" />
              Configure
            </Button>
          </div>
        </TabsContent>
      </Tabs>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Close
        </Button>
      </DialogFooter>
    </div>
  );
}
