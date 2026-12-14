import {
  createContext, ReactNode, useContext, useEffect, useMemo, useRef, useState,
} from 'react';
// import type { PageId } from '../App';
import type { AppState, BackendInfo, LogEntry} from '@shared/types';

export type Resource = 'state' | 'backend';
interface AppStateApi {
  state: AppState | null;
  backend: BackendInfo;
  appVersion: string;
  refresh: {
    state: () => Promise<boolean>;
    backend: () => Promise<boolean>;
  };
}

const AppCtx = createContext<AppStateApi | null>(null);

const LogsCtx = createContext<LogEntry[]>([]);

export function useApp(): AppStateApi {
    const ctx = useContext(AppCtx);
    if (!ctx) throw new Error('useApp must be inside AppStateProvider');
    return ctx;
}


export function useLogs(): LogEntry[] {
  return useContext(LogsCtx);
}

const DEFAULT_BACKEND: BackendInfo = {
  status: 'stopped',
  pid: null,
  startedAt: null,
  lastError: null,
  pythonOk: false,
  authOk: false,
};

function notify(title: string, body: string): void {
  try {
    // eslint-disable-next-line no-new
    new Notification(title, { body, silent: true });
  } catch { }
}

export function AppStateProvider({ children }: { children: ReactNode; }) {
  const [state, setState] = useState<AppState | null>(null);
  const [backend, setBackend] = useState<BackendInfo>(DEFAULT_BACKEND);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [appVersion, setAppVersion] = useState('1.0.0');

  const pending = useRef<Partial<Record<Resource, Promise<boolean>>>>({});
  const run = (key: Resource, fetch: () => Promise<void>): Promise<boolean> => {
    const request = Promise.resolve().then(fetch).then(() => {
      return true;
    }).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error || 'Request failed');
      return false;
    }).finally(() => {
      if (pending.current[key] === request) delete pending.current[key];
    });
    pending.current[key] = request;
    return request;
  };

  const refreshState = () => run('state', async () => {
      const s = await window.signal.state.get();
      setState(s);
  });

  const refreshBackend = () => run('backend', async () => {
      const b = await window.signal.backend.info();
      setBackend(b);
  });

  useEffect(() => {
    let mounted = true;
    // App-wide shell data and subscriptions stay alive across navigation.
    void refreshState();
    void refreshBackend();
    void window.signal.logs.tail(500).then(value => { if (mounted) setLogs(value); }).catch(() => {});
    void window.signal.app.version().then(value => { if (mounted) setAppVersion(value); }).catch(() => {});
    
    const offState = window.signal.state.onChange((s) => { setState(s); });
    const offBackend = window.signal.backend.onInfo((b) => {
      setBackend(b);
    });


    const offLog = window.signal.logs.onAppend((entry) => {
      setLogs((cur) => {
        const next = [...cur, entry];
        if (next.length > 1000) next.splice(0, next.length - 1000);
        return next;
      });
    });


    // const offReset = window.signal.app.onDataReset(resetPortfolio);

    return () => {
      mounted = false;
      offState();
      offBackend();
      offLog();
      // offReset();
    };
  }, []);

  useEffect(() => {
    const refreshers = {
      state: refreshState, backend: refreshBackend,
    };
  }, [backend.status, backend.authOk]);

  const api = useMemo<AppStateApi>(
    () => ({
      state,
      backend,
      appVersion,
      refresh: {
        state: refreshState,
        backend: refreshBackend,
      },
    }),
    [
      state, backend, appVersion,
    ],
  );


  return (
    <AppCtx.Provider value={api}>
      <LogsCtx.Provider value={logs}>
        {children}
      </LogsCtx.Provider>
    </AppCtx.Provider>
  );
}
