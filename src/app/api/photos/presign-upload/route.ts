import { NextResponse } from "next/server";
import { getPhotoRepository } from "@/lib/server/photo-repository";
import { createUploadUrl } from "@/lib/server/storage";
import {
  nullableString,
  readJsonObject,
  requiredIsoDate,
  requiredNumber,
  requiredString
} from "@/lib/server/validation";
import type { PresignUploadResponse } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = await readJsonObject(request);
    const clientPhotoId = requiredString(body, "clientPhotoId", 120);
    const mimeType = requiredString(body, "mimeType", 80);
    const objectKey = `shared/${clientPhotoId}/upload.jpg`;
    const repository = getPhotoRepository();

    const photo = await repository.createOrGetPending({
      clientPhotoId,
      ownerName: requiredString(body, "ownerName", 120),
      caption: nullableString(body, "caption", 1000),
      objectKey,
      mimeType,
      width: Math.round(requiredNumber(body, "width")),
      height: Math.round(requiredNumber(body, "height")),
      bytes: Math.round(requiredNumber(body, "bytes")),
      takenAt: requiredIsoDate(body, "takenAt")
    });

    const response: PresignUploadResponse = {
      photoId: photo.id,
      objectKey: photo.objectKey,
      uploadUrl: await createUploadUrl(photo.objectKey, photo.mimeType),
      alreadyUploaded: photo.uploadStatus === "uploaded"
    };

    return NextResponse.json(response);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 400 }
    );
  }
}
