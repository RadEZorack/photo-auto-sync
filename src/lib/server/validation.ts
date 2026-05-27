export async function readJsonObject(request: Request): Promise<Record<string, unknown>> {
  const body = await request.json();
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new Error("Expected a JSON object.");
  }
  return body as Record<string, unknown>;
}

export function requiredString(
  body: Record<string, unknown>,
  key: string,
  maxLength = 500
): string {
  const value = body[key];
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${key} is required.`);
  }
  return value.trim().slice(0, maxLength);
}

export function nullableString(
  body: Record<string, unknown>,
  key: string,
  maxLength = 1000
): string | null {
  const value = body[key];
  if (value == null || value === "") {
    return null;
  }
  if (typeof value !== "string") {
    throw new Error(`${key} must be a string.`);
  }
  return value.slice(0, maxLength);
}

export function requiredNumber(body: Record<string, unknown>, key: string): number {
  const value = body[key];
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) {
    throw new Error(`${key} must be a number.`);
  }
  return number;
}

export function requiredIsoDate(body: Record<string, unknown>, key: string): string {
  const value = requiredString(body, key);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`${key} must be an ISO date.`);
  }
  return date.toISOString();
}
