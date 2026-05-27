import { PhotoDetail } from "@/components/PhotoDetail";

export default async function PhotoPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ source?: string }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const source = query.source === "remote" ? "remote" : "local";
  return <PhotoDetail id={id} source={source} />;
}
