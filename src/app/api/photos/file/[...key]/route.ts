import { NextResponse } from "next/server";
import { createDownloadUrl } from "@/lib/server/storage";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ key: string[] }> }
): Promise<NextResponse> {
  try {
    const { key } = await context.params;
    const objectKey = key.join("/");
    return NextResponse.redirect(await createDownloadUrl(objectKey), 302);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 404 }
    );
  }
}
