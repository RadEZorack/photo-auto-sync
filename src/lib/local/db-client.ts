"use client";

import type {
  AppStatePayload,
  InitResult,
  LocalDbAction,
  LocalDbClientShape,
  LocalDbRequest,
  LocalDbResponse,
  SetRemoteThumbPathPayload,
  UpdateLocalSyncPayload
} from "@/lib/local/worker-protocol";
import type { LocalPhoto, PhotoFeedItem, RemotePhoto } from "@/lib/types";

class LocalDbClient implements LocalDbClientShape {
  private worker: Worker | null = null;
  private pending = new Map<
    string,
    {
      resolve(value: unknown): void;
      reject(reason?: unknown): void;
    }
  >();

  private ensureWorker(): Worker {
    if (this.worker) {
      return this.worker;
    }

    this.worker = new Worker(new URL("./local-db.worker.ts", import.meta.url), {
      type: "module"
    });

    this.worker.onmessage = (event: MessageEvent<LocalDbResponse>) => {
      const pending = this.pending.get(event.data.id);
      if (!pending) {
        return;
      }

      this.pending.delete(event.data.id);
      if (event.data.ok) {
        pending.resolve(event.data.result);
      } else {
        pending.reject(new Error(event.data.error));
      }
    };

    this.worker.onerror = (event) => {
      const error = new Error(event.message || "Local database worker failed.");
      for (const pending of this.pending.values()) {
        pending.reject(error);
      }
      this.pending.clear();
    };

    return this.worker;
  }

  private request<T>(action: LocalDbAction, payload?: unknown): Promise<T> {
    const worker = this.ensureWorker();
    const id = crypto.randomUUID();
    const message: LocalDbRequest = { id, action, payload };

    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
      worker.postMessage(message);
    });
  }

  init(): Promise<InitResult> {
    return this.request("init");
  }

  async putLocalPhoto(photo: LocalPhoto): Promise<void> {
    await this.request("putLocalPhoto", photo);
  }

  listLocalPhotos(): Promise<LocalPhoto[]> {
    return this.request("listLocalPhotos");
  }

  getLocalPhoto(id: string): Promise<LocalPhoto | null> {
    return this.request("getLocalPhoto", id);
  }

  listPendingUploads(): Promise<LocalPhoto[]> {
    return this.request("listPendingUploads");
  }

  async updateLocalSync(payload: UpdateLocalSyncPayload): Promise<void> {
    await this.request("updateLocalSync", payload);
  }

  async upsertRemotePhotos(photos: PhotoFeedItem[]): Promise<void> {
    await this.request("upsertRemotePhotos", { photos });
  }

  listRemotePhotos(): Promise<RemotePhoto[]> {
    return this.request("listRemotePhotos");
  }

  getRemotePhoto(id: string): Promise<RemotePhoto | null> {
    return this.request("getRemotePhoto", id);
  }

  async setRemoteThumbPath(id: string, cachedThumbPath: string): Promise<void> {
    const payload: SetRemoteThumbPathPayload = { id, cachedThumbPath };
    await this.request("setRemoteThumbPath", payload);
  }

  getAppState(key: string): Promise<string | null> {
    return this.request("getAppState", key);
  }

  async setAppState(key: string, value: string | null): Promise<void> {
    const payload: AppStatePayload = { key, value };
    await this.request("setAppState", payload);
  }
}

let singleton: LocalDbClient | null = null;

export function getLocalDb(): LocalDbClientShape {
  if (!singleton) {
    singleton = new LocalDbClient();
  }
  return singleton;
}
