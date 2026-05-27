"use client";

async function rootHandle(): Promise<FileSystemDirectoryHandle> {
  if (!navigator.storage?.getDirectory) {
    throw new Error("OPFS is unavailable in this browser.");
  }
  return navigator.storage.getDirectory();
}

async function directoryForPath(path: string, create: boolean): Promise<{
  dir: FileSystemDirectoryHandle;
  filename: string;
}> {
  const parts = path.split("/").filter(Boolean);
  const filename = parts.pop();
  if (!filename) {
    throw new Error(`Invalid OPFS path: ${path}`);
  }

  let dir = await rootHandle();
  for (const part of parts) {
    dir = await dir.getDirectoryHandle(part, { create });
  }

  return { dir, filename };
}

export async function writeBlob(path: string, blob: Blob): Promise<void> {
  const { dir, filename } = await directoryForPath(path, true);
  const file = await dir.getFileHandle(filename, { create: true });
  const writable = await file.createWritable();
  await writable.write(blob);
  await writable.close();
}

export async function readBlob(path: string): Promise<Blob> {
  const { dir, filename } = await directoryForPath(path, false);
  const file = await dir.getFileHandle(filename);
  return file.getFile();
}

export async function blobUrlForPath(path: string): Promise<string> {
  const blob = await readBlob(path);
  return URL.createObjectURL(blob);
}

export async function storageEstimate(): Promise<{
  usage: number;
  quota: number;
  persisted: boolean;
}> {
  const estimate = await navigator.storage?.estimate?.();
  const persisted = Boolean(await navigator.storage?.persisted?.());

  return {
    usage: estimate?.usage ?? 0,
    quota: estimate?.quota ?? 0,
    persisted
  };
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (!navigator.storage?.persist) {
    return false;
  }
  return navigator.storage.persist();
}
