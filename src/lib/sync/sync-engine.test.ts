import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalDbClientShape } from "@/lib/local/worker-protocol";
import type { LocalPhoto, PhotoFeedItem, RemotePhoto } from "@/lib/types";
import { syncNow } from "./sync-engine";

vi.mock("@/lib/local/asset-store", () => ({
  readBlob: vi.fn(async () => new Blob(["photo"], { type: "image/jpeg" })),
  writeBlob: vi.fn(async () => undefined)
}));

vi.mock("@/lib/local/opfs-paths", () => ({
  remoteThumbPath: vi.fn((id: string) => `remote-thumbs/${id}.jpg`)
}));

const localPhoto: LocalPhoto = {
  id: "local-1",
  serverId: null,
  localImagePath: "photos/local-1/upload.jpg",
  localThumbPath: "photos/local-1/thumb.jpg",
  ownerName: "Travis",
  caption: "Offline",
  takenAt: "2026-05-27T12:00:00.000Z",
  createdAt: "2026-05-27T12:00:00.000Z",
  updatedAt: "2026-05-27T12:00:00.000Z",
  syncStatus: "local",
  retryCount: 0,
  lastError: null,
  remoteObjectKey: null,
  width: 1200,
  height: 900,
  mimeType: "image/jpeg",
  bytes: 12
};

function json(data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { "content-type": "application/json" }
  });
}

describe("foreground sync engine", () => {
  let updates: unknown[];
  let state: Map<string, string>;
  let remotes: RemotePhoto[];

  beforeEach(() => {
    updates = [];
    state = new Map();
    remotes = [];
  });

  function fakeDb(): LocalDbClientShape {
    return {
      init: vi.fn(async () => ({ mode: "opfs-sahpool", sqliteVersion: "3.53.0" })),
      putLocalPhoto: vi.fn(),
      listLocalPhotos: vi.fn(async () => [localPhoto]),
      getLocalPhoto: vi.fn(async () => localPhoto),
      listPendingUploads: vi.fn(async () => [localPhoto]),
      updateLocalSync: vi.fn(async (payload) => {
        updates.push(payload);
      }),
      upsertRemotePhotos: vi.fn(async (photos: PhotoFeedItem[]) => {
        remotes = photos.map((photo) => ({
          ...photo,
          cachedThumbPath: null,
          cachedAt: null
        }));
      }),
      listRemotePhotos: vi.fn(async () => remotes),
      getRemotePhoto: vi.fn(async () => remotes[0] ?? null),
      setRemoteThumbPath: vi.fn(async (id, cachedThumbPath) => {
        remotes = remotes.map((photo) =>
          photo.id === id ? { ...photo, cachedThumbPath, cachedAt: "now" } : photo
        );
      }),
      getAppState: vi.fn(async (key) => state.get(key) ?? null),
      setAppState: vi.fn(async (key, value) => {
        if (value == null) {
          state.delete(key);
        } else {
          state.set(key, value);
        }
      })
    };
  }

  it("uploads queued photos, pulls the feed, and caches thumbnails", async () => {
    const calls: string[] = [];
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push(`${init?.method ?? "GET"} ${url}`);
      if (url === "/api/photos/presign-upload") {
        return json({
          photoId: "server-1",
          objectKey: "shared/local-1/upload.jpg",
          uploadUrl: "https://upload.test/shared/local-1/upload.jpg",
          alreadyUploaded: false
        });
      }
      if (url.startsWith("https://upload.test/")) {
        return new Response(null, { status: 200 });
      }
      if (url === "/api/photos/complete-upload") {
        return json({
          photo: {
            id: "server-1",
            revision: 2,
            ownerName: "Travis",
            caption: "Offline",
            thumbUrl: "https://download.test/server-1.jpg",
            fullUrl: "https://download.test/server-1.jpg",
            width: 1200,
            height: 900,
            takenAt: localPhoto.takenAt,
            updatedAt: localPhoto.updatedAt,
            deletedAt: null
          }
        });
      }
      if (url === "/api/photos/feed?afterRevision=0") {
        return json({
          latestRevision: 2,
          photos: [
            {
              id: "server-1",
              revision: 2,
              ownerName: "Travis",
              caption: "Offline",
              thumbUrl: "https://download.test/server-1.jpg",
              fullUrl: "https://download.test/server-1.jpg",
              width: 1200,
              height: 900,
              takenAt: localPhoto.takenAt,
              updatedAt: localPhoto.updatedAt,
              deletedAt: null
            }
          ]
        });
      }
      if (url === "https://download.test/server-1.jpg") {
        return new Response(new Blob(["thumb"], { type: "image/jpeg" }), { status: 200 });
      }
      return new Response(null, { status: 404 });
    }) as unknown as typeof fetch;

    const result = await syncNow({ db: fakeDb(), fetcher });

    expect(result.uploaded).toBe(1);
    expect(result.downloaded).toBe(1);
    expect(state.get("lastRevision")).toBe("2");
    expect(calls).toContain("PUT https://upload.test/shared/local-1/upload.jpg");
    expect(updates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "local-1", syncStatus: "uploading" }),
        expect.objectContaining({ id: "local-1", syncStatus: "synced", serverId: "server-1" })
      ])
    );
  });
});
