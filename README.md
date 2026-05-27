# PhotoSync PWA Prototype

Offline-first photo capture and shared gallery prototype built with Next.js, SQLite WASM, OPFS, Postgres, and S3-compatible object storage.

## Run Locally

```bash
docker compose up -d
cp .env.example .env.local
npm run dev
```

The PWA stores compressed captures and thumbnails in OPFS, keeps metadata and sync state in SQLite WASM using the OPFS SAHPool VFS, and uploads queued photos when the app is open and online.

## Local Services

- Postgres: `postgresql://photo:photo_dev_password@127.0.0.1:5432/photo_auto_sync`
- MinIO API: `http://127.0.0.1:9000`
- MinIO console: `http://127.0.0.1:9001`

For browser uploads directly to MinIO, allow CORS for your local app origin in MinIO if the PUT request is blocked.

## Scripts

```bash
npm run dev
npm run build
npm test
npm run test:e2e
```

Use Node 20 or newer. The Codex workspace verification used the bundled Node 24 runtime because the machine default is Node 16.
