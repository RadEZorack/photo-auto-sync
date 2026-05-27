"use client";

import {
  AlertTriangle,
  Camera,
  Cloud,
  HardDrive,
  Image as ImageIcon,
  RefreshCcw,
  User,
  Wifi,
  WifiOff
} from "lucide-react";
import Link from "next/link";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState
} from "react";
import { getLocalDb } from "@/lib/local/db-client";
import {
  requestPersistentStorage,
  storageEstimate as readStorageEstimate
} from "@/lib/local/asset-store";
import { syncNow as runSyncNow } from "@/lib/sync/sync-engine";
import type { StorageEstimate } from "@/lib/types";

type AppContextValue = {
  displayName: string;
  setDisplayName(name: string): void;
  online: boolean;
  localReady: boolean;
  localError: string | null;
  syncing: boolean;
  statusMessage: string;
  storage: StorageEstimate | null;
  syncVersion: number;
  refreshStorage(): Promise<void>;
  syncNow(): Promise<void>;
};

const AppContext = createContext<AppContextValue | null>(null);
const DISPLAY_NAME_KEY = "photo-sync-display-name";

function formatBytes(bytes: number): string {
  if (!bytes) {
    return "0 B";
  }

  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }

  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}

function loadStoredDisplayName(): string {
  if (typeof window === "undefined") {
    return "Guest";
  }
  return window.localStorage.getItem(DISPLAY_NAME_KEY) || "Guest";
}

export function useAppContext(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useAppContext must be used inside AppProviders.");
  }
  return context;
}

export function AppProviders({ children }: { children: ReactNode }) {
  const [displayName, setDisplayNameState] = useState("Guest");
  const [online, setOnline] = useState(true);
  const [localReady, setLocalReady] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [statusMessage, setStatusMessage] = useState("Local store starting");
  const [storage, setStorage] = useState<StorageEstimate | null>(null);
  const [syncVersion, setSyncVersion] = useState(0);

  const refreshStorage = useCallback(async () => {
    if (!navigator.storage?.estimate) {
      setStorage(null);
      return;
    }
    setStorage(await readStorageEstimate());
  }, []);

  const syncNow = useCallback(async () => {
    if (syncing) {
      return;
    }

    if (!navigator.onLine) {
      setStatusMessage("Offline");
      return;
    }

    setSyncing(true);
    try {
      const db = getLocalDb();
      await db.init();
      await runSyncNow({
        db,
        onProgress: (progress) => setStatusMessage(progress.message)
      });
      setSyncVersion((version) => version + 1);
      await refreshStorage();
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setSyncing(false);
    }
  }, [refreshStorage, syncing]);

  const setDisplayName = useCallback((name: string) => {
    const next = name.trim().slice(0, 80) || "Guest";
    setDisplayNameState(next);
    window.localStorage.setItem(DISPLAY_NAME_KEY, next);
    getLocalDb().setAppState("displayName", next).catch(() => undefined);
  }, []);

  useEffect(() => {
    setDisplayNameState(loadStoredDisplayName());
    setOnline(navigator.onLine);

    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    requestPersistentStorage()
      .then(() => refreshStorage())
      .catch(() => refreshStorage());

    getLocalDb()
      .init()
      .then((result) => {
        setLocalReady(true);
        setStatusMessage(`SQLite ${result.sqliteVersion}`);
        return getLocalDb().setAppState("displayName", loadStoredDisplayName());
      })
      .catch((error) => {
        setLocalError(error instanceof Error ? error.message : String(error));
        setStatusMessage("Unsupported browser storage");
      });

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [refreshStorage]);

  useEffect(() => {
    if (!online || !localReady) {
      return;
    }

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        syncNow().catch(() => undefined);
      }
    };

    window.addEventListener("online", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("online", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [localReady, online, syncNow]);

  const context = useMemo<AppContextValue>(
    () => ({
      displayName,
      setDisplayName,
      online,
      localReady,
      localError,
      syncing,
      statusMessage,
      storage,
      syncVersion,
      refreshStorage,
      syncNow
    }),
    [
      displayName,
      localError,
      localReady,
      online,
      refreshStorage,
      setDisplayName,
      statusMessage,
      storage,
      syncNow,
      syncing,
      syncVersion
    ]
  );

  return (
    <AppContext.Provider value={context}>
      <div className="app-shell">
        <header className="topbar">
          <Link className="brand" href="/gallery" aria-label="PhotoSync gallery">
            <span className="brand-mark">
              <ImageIcon size={20} />
            </span>
            <span>PhotoSync</span>
          </Link>

          <nav className="nav-tabs" aria-label="Primary">
            <Link href="/capture">
              <Camera size={18} />
              <span>Capture</span>
            </Link>
            <Link href="/gallery">
              <ImageIcon size={18} />
              <span>Gallery</span>
            </Link>
          </nav>

          <div className="topbar-actions">
            <label className="name-field">
              <User size={16} />
              <input
                aria-label="Display name"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
              />
            </label>
            <button
              className="icon-button sync-button"
              type="button"
              onClick={() => syncNow()}
              disabled={!online || syncing || !localReady}
              title="Sync now"
              aria-label="Sync now"
            >
              {syncing ? <RefreshCcw className="spin" size={18} /> : <Cloud size={18} />}
            </button>
          </div>
        </header>

        <section className="status-strip" aria-live="polite">
          <span className={online ? "status-pill good" : "status-pill warn"}>
            {online ? <Wifi size={15} /> : <WifiOff size={15} />}
            {online ? "Online" : "Offline"}
          </span>
          <span className={localError ? "status-pill warn" : "status-pill"}>
            {localError ? <AlertTriangle size={15} /> : <HardDrive size={15} />}
            {localError ?? statusMessage}
          </span>
          {storage && (
            <span className="status-pill">
              <HardDrive size={15} />
              {formatBytes(storage.usage)} / {formatBytes(storage.quota)}
            </span>
          )}
        </section>

        <main className="app-main">{children}</main>
      </div>
    </AppContext.Provider>
  );
}
