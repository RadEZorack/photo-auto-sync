/// <reference lib="webworker" />

import sqlite3InitModule, { type Database, type SAHPoolUtil } from "@sqlite.org/sqlite-wasm";
import type { LocalPhoto, PhotoFeedItem, RemotePhoto } from "@/lib/types";
import type {
  AppStatePayload,
  InitResult,
  LocalDbRequest,
  LocalDbResponse,
  PutLocalPhotoPayload,
  SetRemoteThumbPathPayload,
  UpdateLocalSyncPayload,
  UpsertRemotePhotosPayload
} from "@/lib/local/worker-protocol";

let database: Database | null = null;
let sqliteVersion = "";
let initPromise: Promise<InitResult> | null = null;

const schema = `
CREATE TABLE IF NOT EXISTS albums (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS local_photos (
  id TEXT PRIMARY KEY,
  server_id TEXT,
  local_image_path TEXT NOT NULL,
  local_thumb_path TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  caption TEXT,
  taken_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  sync_status TEXT NOT NULL,
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  remote_object_key TEXT,
  width INTEGER NOT NULL DEFAULT 0,
  height INTEGER NOT NULL DEFAULT 0,
  mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
  bytes INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_local_photos_sync_status
  ON local_photos(sync_status, created_at);

CREATE TABLE IF NOT EXISTS remote_photos (
  id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL,
  owner_name TEXT NOT NULL,
  caption TEXT,
  thumb_url TEXT NOT NULL,
  full_url TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  taken_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  cached_thumb_path TEXT,
  cached_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_remote_photos_taken_at
  ON remote_photos(taken_at DESC);

CREATE TABLE IF NOT EXISTS app_state (
  key TEXT PRIMARY KEY,
  value TEXT,
  updated_at TEXT NOT NULL
);
`;

function now(): string {
  return new Date().toISOString();
}

function assertDatabase(): Database {
  if (!database) {
    throw new Error("Local database has not initialized.");
  }
  return database;
}

async function initialize(): Promise<InitResult> {
  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    if (!navigator.storage?.getDirectory) {
      throw new Error("OPFS is unavailable in this browser.");
    }

    const sqlite3 = await sqlite3InitModule();

    if (!sqlite3.installOpfsSAHPoolVfs) {
      throw new Error("SQLite OPFS SAHPool VFS is unavailable.");
    }

    const pool: SAHPoolUtil = await sqlite3.installOpfsSAHPoolVfs({
      name: "photosync-sahpool",
      directory: "/photosync-sahpool",
      initialCapacity: 8
    });

    database = new pool.OpfsSAHPoolDb("/photosync.sqlite3");
    sqliteVersion = sqlite3.version.libVersion;
    database.exec(schema);
    return { mode: "opfs-sahpool", sqliteVersion };
  })();

  return initPromise;
}

function allRows<T>(sql: string, bind?: unknown[]): T[] {
  return assertDatabase().exec({
    sql,
    bind,
    rowMode: "object",
    returnValue: "resultRows"
  } as never) as unknown as T[];
}

function execute(sql: string, bind?: unknown[]): void {
  assertDatabase().exec({ sql, bind } as never);
}

function mapLocal(row: Record<string, unknown>): LocalPhoto {
  return {
    id: String(row.id),
    serverId: row.server_id ? String(row.server_id) : null,
    localImagePath: String(row.local_image_path),
    localThumbPath: String(row.local_thumb_path),
    ownerName: String(row.owner_name),
    caption: row.caption ? String(row.caption) : null,
    takenAt: String(row.taken_at),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    syncStatus: row.sync_status as LocalPhoto["syncStatus"],
    retryCount: Number(row.retry_count ?? 0),
    lastError: row.last_error ? String(row.last_error) : null,
    remoteObjectKey: row.remote_object_key ? String(row.remote_object_key) : null,
    width: Number(row.width ?? 0),
    height: Number(row.height ?? 0),
    mimeType: String(row.mime_type ?? "image/jpeg"),
    bytes: Number(row.bytes ?? 0)
  };
}

function mapRemote(row: Record<string, unknown>): RemotePhoto {
  return {
    id: String(row.id),
    revision: Number(row.revision ?? 0),
    ownerName: String(row.owner_name),
    caption: row.caption ? String(row.caption) : null,
    thumbUrl: String(row.thumb_url),
    fullUrl: String(row.full_url),
    width: Number(row.width ?? 0),
    height: Number(row.height ?? 0),
    takenAt: String(row.taken_at),
    updatedAt: String(row.updated_at),
    deletedAt: row.deleted_at ? String(row.deleted_at) : null,
    cachedThumbPath: row.cached_thumb_path ? String(row.cached_thumb_path) : null,
    cachedAt: row.cached_at ? String(row.cached_at) : null
  };
}

function putLocalPhoto(photo: PutLocalPhotoPayload): void {
  execute(
    `
    INSERT INTO local_photos (
      id, server_id, local_image_path, local_thumb_path, owner_name, caption,
      taken_at, created_at, updated_at, sync_status, retry_count, last_error,
      remote_object_key, width, height, mime_type, bytes
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      server_id = excluded.server_id,
      local_image_path = excluded.local_image_path,
      local_thumb_path = excluded.local_thumb_path,
      owner_name = excluded.owner_name,
      caption = excluded.caption,
      taken_at = excluded.taken_at,
      updated_at = excluded.updated_at,
      sync_status = excluded.sync_status,
      retry_count = excluded.retry_count,
      last_error = excluded.last_error,
      remote_object_key = excluded.remote_object_key,
      width = excluded.width,
      height = excluded.height,
      mime_type = excluded.mime_type,
      bytes = excluded.bytes
    `,
    [
      photo.id,
      photo.serverId,
      photo.localImagePath,
      photo.localThumbPath,
      photo.ownerName,
      photo.caption,
      photo.takenAt,
      photo.createdAt,
      photo.updatedAt,
      photo.syncStatus,
      photo.retryCount,
      photo.lastError,
      photo.remoteObjectKey,
      photo.width,
      photo.height,
      photo.mimeType,
      photo.bytes
    ]
  );
}

function listLocalPhotos(): LocalPhoto[] {
  return allRows<Record<string, unknown>>(
    "SELECT * FROM local_photos ORDER BY datetime(created_at) DESC"
  ).map(mapLocal);
}

function getLocalPhoto(id: string): LocalPhoto | null {
  const row = allRows<Record<string, unknown>>(
    "SELECT * FROM local_photos WHERE id = ? LIMIT 1",
    [id]
  )[0];
  return row ? mapLocal(row) : null;
}

function listPendingUploads(): LocalPhoto[] {
  return allRows<Record<string, unknown>>(
    `
    SELECT * FROM local_photos
    WHERE sync_status IN ('local', 'failed')
    ORDER BY datetime(created_at) ASC
    `
  ).map(mapLocal);
}

function updateLocalSync(payload: UpdateLocalSyncPayload): void {
  const current = getLocalPhoto(payload.id);
  const retryCount = payload.incrementRetry ? (current?.retryCount ?? 0) + 1 : current?.retryCount ?? 0;

  execute(
    `
    UPDATE local_photos
    SET sync_status = ?,
        server_id = COALESCE(?, server_id),
        remote_object_key = COALESCE(?, remote_object_key),
        last_error = ?,
        retry_count = ?,
        updated_at = ?
    WHERE id = ?
    `,
    [
      payload.syncStatus,
      payload.serverId ?? null,
      payload.remoteObjectKey ?? null,
      payload.lastError ?? null,
      retryCount,
      now(),
      payload.id
    ]
  );
}

function upsertRemotePhotos(payload: UpsertRemotePhotosPayload): void {
  for (const photo of payload.photos) {
    execute(
      `
      INSERT INTO remote_photos (
        id, revision, owner_name, caption, thumb_url, full_url, width, height,
        taken_at, updated_at, deleted_at, cached_thumb_path, cached_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL)
      ON CONFLICT(id) DO UPDATE SET
        revision = excluded.revision,
        owner_name = excluded.owner_name,
        caption = excluded.caption,
        thumb_url = excluded.thumb_url,
        full_url = excluded.full_url,
        width = excluded.width,
        height = excluded.height,
        taken_at = excluded.taken_at,
        updated_at = excluded.updated_at,
        deleted_at = excluded.deleted_at
      `,
      [
        photo.id,
        photo.revision,
        photo.ownerName,
        photo.caption,
        photo.thumbUrl,
        photo.fullUrl,
        photo.width,
        photo.height,
        photo.takenAt,
        photo.updatedAt,
        photo.deletedAt
      ]
    );
  }
}

function listRemotePhotos(): RemotePhoto[] {
  return allRows<Record<string, unknown>>(
    `
    SELECT * FROM remote_photos
    WHERE deleted_at IS NULL
    ORDER BY datetime(taken_at) DESC, revision DESC
    `
  ).map(mapRemote);
}

function getRemotePhoto(id: string): RemotePhoto | null {
  const row = allRows<Record<string, unknown>>(
    "SELECT * FROM remote_photos WHERE id = ? LIMIT 1",
    [id]
  )[0];
  return row ? mapRemote(row) : null;
}

function setRemoteThumbPath(payload: SetRemoteThumbPathPayload): void {
  execute(
    `
    UPDATE remote_photos
    SET cached_thumb_path = ?, cached_at = ?
    WHERE id = ?
    `,
    [payload.cachedThumbPath, now(), payload.id]
  );
}

function getAppState(key: string): string | null {
  const row = allRows<{ value: string | null }>(
    "SELECT value FROM app_state WHERE key = ? LIMIT 1",
    [key]
  )[0];
  return row?.value ?? null;
}

function setAppState(payload: AppStatePayload): void {
  execute(
    `
    INSERT INTO app_state (key, value, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_at = excluded.updated_at
    `,
    [payload.key, payload.value, now()]
  );
}

async function dispatch(action: LocalDbRequest["action"], payload: unknown): Promise<unknown> {
  await initialize();

  switch (action) {
    case "init":
      return { mode: "opfs-sahpool", sqliteVersion };
    case "putLocalPhoto":
      return putLocalPhoto(payload as PutLocalPhotoPayload);
    case "listLocalPhotos":
      return listLocalPhotos();
    case "getLocalPhoto":
      return getLocalPhoto(String(payload));
    case "listPendingUploads":
      return listPendingUploads();
    case "updateLocalSync":
      return updateLocalSync(payload as UpdateLocalSyncPayload);
    case "upsertRemotePhotos":
      return upsertRemotePhotos(payload as UpsertRemotePhotosPayload);
    case "listRemotePhotos":
      return listRemotePhotos();
    case "getRemotePhoto":
      return getRemotePhoto(String(payload));
    case "setRemoteThumbPath":
      return setRemoteThumbPath(payload as SetRemoteThumbPathPayload);
    case "getAppState":
      return getAppState(String(payload));
    case "setAppState":
      return setAppState(payload as AppStatePayload);
    default:
      throw new Error(`Unknown local database action: ${action}`);
  }
}

self.onmessage = async (event: MessageEvent<LocalDbRequest>) => {
  const { id, action, payload } = event.data;
  try {
    const result = await dispatch(action, payload);
    const response: LocalDbResponse = { id, ok: true, result };
    self.postMessage(response);
  } catch (error) {
    const response: LocalDbResponse = {
      id,
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    };
    self.postMessage(response);
  }
};
