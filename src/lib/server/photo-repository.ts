import { Pool } from "pg";

export type PhotoUploadInput = {
  clientPhotoId: string;
  ownerName: string;
  caption: string | null;
  objectKey: string;
  mimeType: string;
  width: number;
  height: number;
  bytes: number;
  takenAt: string;
};

export type StoredPhoto = {
  id: string;
  clientPhotoId: string;
  ownerName: string;
  caption: string | null;
  objectKey: string;
  mimeType: string;
  width: number;
  height: number;
  bytes: number;
  takenAt: string;
  uploadStatus: "pending" | "uploaded";
  revision: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
};

export type PhotoRepository = {
  ensureSchema(): Promise<void>;
  createOrGetPending(input: PhotoUploadInput): Promise<StoredPhoto>;
  completeUpload(clientPhotoId: string, photoId: string, objectKey: string): Promise<StoredPhoto>;
  getByObjectKey(objectKey: string): Promise<StoredPhoto | null>;
  listFeed(afterRevision: number): Promise<StoredPhoto[]>;
};

type PhotoRow = {
  id: string;
  client_photo_id: string;
  owner_name: string;
  caption: string | null;
  object_key: string;
  mime_type: string;
  width: number;
  height: number;
  bytes: string | number;
  taken_at: Date | string;
  upload_status: "pending" | "uploaded";
  revision: string | number;
  created_at: Date | string;
  updated_at: Date | string;
  deleted_at: Date | string | null;
};

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapRow(row: PhotoRow): StoredPhoto {
  return {
    id: row.id,
    clientPhotoId: row.client_photo_id,
    ownerName: row.owner_name,
    caption: row.caption,
    objectKey: row.object_key,
    mimeType: row.mime_type,
    width: Number(row.width),
    height: Number(row.height),
    bytes: Number(row.bytes),
    takenAt: toIso(row.taken_at),
    uploadStatus: row.upload_status,
    revision: Number(row.revision),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    deletedAt: row.deleted_at ? toIso(row.deleted_at) : null
  };
}

let pool: Pool | null = null;

function getPool(): Pool {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required for photo metadata storage.");
  }

  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL
    });
  }

  return pool;
}

export class PostgresPhotoRepository implements PhotoRepository {
  private schemaReady: Promise<void> | null = null;

  ensureSchema(): Promise<void> {
    if (!this.schemaReady) {
      this.schemaReady = getPool().query(`
        CREATE SEQUENCE IF NOT EXISTS photo_revision_seq;

        CREATE TABLE IF NOT EXISTS photos (
          id TEXT PRIMARY KEY,
          client_photo_id TEXT NOT NULL UNIQUE,
          owner_name TEXT NOT NULL,
          caption TEXT,
          object_key TEXT NOT NULL UNIQUE,
          mime_type TEXT NOT NULL,
          width INTEGER NOT NULL,
          height INTEGER NOT NULL,
          bytes BIGINT NOT NULL DEFAULT 0,
          taken_at TIMESTAMPTZ NOT NULL,
          upload_status TEXT NOT NULL CHECK (upload_status IN ('pending', 'uploaded')),
          revision BIGINT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          deleted_at TIMESTAMPTZ
        );

        CREATE INDEX IF NOT EXISTS idx_photos_feed
          ON photos(revision)
          WHERE upload_status = 'uploaded';
      `).then(() => undefined);
    }

    return this.schemaReady;
  }

  async createOrGetPending(input: PhotoUploadInput): Promise<StoredPhoto> {
    await this.ensureSchema();
    const existing = await getPool().query<PhotoRow>(
      "SELECT * FROM photos WHERE client_photo_id = $1 LIMIT 1",
      [input.clientPhotoId]
    );
    if (existing.rows[0]) {
      return mapRow(existing.rows[0]);
    }

    const id = crypto.randomUUID();
    const result = await getPool().query<PhotoRow>(
      `
      INSERT INTO photos (
        id, client_photo_id, owner_name, caption, object_key, mime_type,
        width, height, bytes, taken_at, upload_status, revision
      )
      VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10, 'pending', nextval('photo_revision_seq')
      )
      RETURNING *
      `,
      [
        id,
        input.clientPhotoId,
        input.ownerName,
        input.caption,
        input.objectKey,
        input.mimeType,
        input.width,
        input.height,
        input.bytes,
        input.takenAt
      ]
    );

    return mapRow(result.rows[0]);
  }

  async completeUpload(
    clientPhotoId: string,
    photoId: string,
    objectKey: string
  ): Promise<StoredPhoto> {
    await this.ensureSchema();
    const existing = await getPool().query<PhotoRow>(
      "SELECT * FROM photos WHERE client_photo_id = $1 AND id = $2 LIMIT 1",
      [clientPhotoId, photoId]
    );

    const row = existing.rows[0];
    if (!row) {
      throw new Error("Photo upload record was not found.");
    }

    if (row.upload_status === "uploaded") {
      return mapRow(row);
    }

    const result = await getPool().query<PhotoRow>(
      `
      UPDATE photos
      SET upload_status = 'uploaded',
          object_key = $3,
          revision = nextval('photo_revision_seq'),
          updated_at = NOW()
      WHERE client_photo_id = $1 AND id = $2
      RETURNING *
      `,
      [clientPhotoId, photoId, objectKey]
    );

    return mapRow(result.rows[0]);
  }

  async getByObjectKey(objectKey: string): Promise<StoredPhoto | null> {
    await this.ensureSchema();
    const result = await getPool().query<PhotoRow>(
      "SELECT * FROM photos WHERE object_key = $1 AND upload_status = 'uploaded' LIMIT 1",
      [objectKey]
    );
    return result.rows[0] ? mapRow(result.rows[0]) : null;
  }

  async listFeed(afterRevision: number): Promise<StoredPhoto[]> {
    await this.ensureSchema();
    const result = await getPool().query<PhotoRow>(
      `
      SELECT * FROM photos
      WHERE revision > $1 AND upload_status = 'uploaded'
      ORDER BY revision ASC
      LIMIT 250
      `,
      [afterRevision]
    );
    return result.rows.map(mapRow);
  }
}

export class MemoryPhotoRepository implements PhotoRepository {
  private photos = new Map<string, StoredPhoto>();
  private byClientId = new Map<string, string>();
  private byObjectKey = new Map<string, string>();
  private revision = 0;

  async ensureSchema(): Promise<void> {
    return undefined;
  }

  async createOrGetPending(input: PhotoUploadInput): Promise<StoredPhoto> {
    const existingId = this.byClientId.get(input.clientPhotoId);
    if (existingId) {
      return this.photos.get(existingId)!;
    }

    const id = crypto.randomUUID();
    const timestamp = new Date().toISOString();
    const photo: StoredPhoto = {
      id,
      clientPhotoId: input.clientPhotoId,
      ownerName: input.ownerName,
      caption: input.caption,
      objectKey: input.objectKey,
      mimeType: input.mimeType,
      width: input.width,
      height: input.height,
      bytes: input.bytes,
      takenAt: input.takenAt,
      uploadStatus: "pending",
      revision: ++this.revision,
      createdAt: timestamp,
      updatedAt: timestamp,
      deletedAt: null
    };

    this.photos.set(id, photo);
    this.byClientId.set(input.clientPhotoId, id);
    this.byObjectKey.set(input.objectKey, id);
    return photo;
  }

  async completeUpload(
    clientPhotoId: string,
    photoId: string,
    objectKey: string
  ): Promise<StoredPhoto> {
    const existingId = this.byClientId.get(clientPhotoId);
    const photo = existingId ? this.photos.get(existingId) : undefined;
    if (!photo || photo.id !== photoId) {
      throw new Error("Photo upload record was not found.");
    }

    if (photo.uploadStatus === "uploaded") {
      return photo;
    }

    const updated: StoredPhoto = {
      ...photo,
      objectKey,
      uploadStatus: "uploaded",
      revision: ++this.revision,
      updatedAt: new Date().toISOString()
    };

    this.photos.set(photo.id, updated);
    this.byObjectKey.set(objectKey, photo.id);
    return updated;
  }

  async getByObjectKey(objectKey: string): Promise<StoredPhoto | null> {
    const id = this.byObjectKey.get(objectKey);
    const photo = id ? this.photos.get(id) : undefined;
    return photo?.uploadStatus === "uploaded" ? photo : null;
  }

  async listFeed(afterRevision: number): Promise<StoredPhoto[]> {
    return [...this.photos.values()]
      .filter((photo) => photo.uploadStatus === "uploaded" && photo.revision > afterRevision)
      .sort((a, b) => a.revision - b.revision)
      .slice(0, 250);
  }
}

const globalForRepository = globalThis as typeof globalThis & {
  __photoRepository?: PhotoRepository;
};

export function getPhotoRepository(): PhotoRepository {
  if (!globalForRepository.__photoRepository) {
    globalForRepository.__photoRepository =
      process.env.NODE_ENV === "test"
        ? new MemoryPhotoRepository()
        : new PostgresPhotoRepository();
  }

  return globalForRepository.__photoRepository;
}

export function setPhotoRepositoryForTests(repository: PhotoRepository): void {
  globalForRepository.__photoRepository = repository;
}
