import { NextResponse } from "next/server";
import { getPhotoRepository } from "@/lib/server/photo-repository";
import { toFeedItem } from "@/lib/server/photo-feed";
import { readJsonObject, requiredString } from "@/lib/server/validation";
import type { CompleteUploadResponse } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = await readJsonObject(request);
    const repository = getPhotoRepository();
    const photo = await repository.completeUpload(
      requiredString(body, "clientPhotoId", 120),
      requiredString(body, "photoId", 120),
      requiredString(body, "objectKey", 500)
    );

    const response: CompleteUploadResponse = {
      photo: await toFeedItem(photo)
    };

    return NextResponse.json(response);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 400 }
    );
  }
}
