export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE ?? "http://127.0.0.1:8000";

export function fileUrl(path: string): string {
  return path.startsWith("http") ? path : `${API_BASE}${path}`;
}

export function wsUrl(projectId: string): string {
  return `${API_BASE.replace(/^http/, "ws")}/ws/projects/${projectId}`;
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail ?? body);
    } catch {
      /* keep status text */
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) {
    if (err.message.includes("Failed to fetch")) {
      const port = API_BASE.replace(/\/$/, "").split(":").pop() ?? "8000";
      return `Cannot reach the API at ${API_BASE}. Start the backend with: uvicorn app.main:app --port ${port}`;
    }
    return err.message;
  }
  return String(err);
}
