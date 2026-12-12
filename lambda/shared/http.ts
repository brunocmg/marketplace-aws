// Small helpers shared by the API Lambdas

export const reply = (statusCode: number, body: unknown) => ({
  statusCode,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

// The HTTP API sends the groups as text ("[seller]") instead of a list
export function readGroups(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value !== "string") return [];
  return value.replace(/^\[|\]$/g, "").split(/[\s,]+/).filter(Boolean);
}

// Returns the JSON body as an object, or null when it is missing or invalid
export function parseBody(body: string | undefined): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(body ?? "");
    return typeof parsed === "object" && parsed !== null ? parsed : null;
  } catch {
    return null;
  }
}
