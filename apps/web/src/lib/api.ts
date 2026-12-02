import type { ApiResponse, AuthUser } from "@lumora/shared-types";

const apiBase = import.meta.env.VITE_API_BASE_URL ?? "/api/v1";
let accessToken = localStorage.getItem("lumora_at");
let refreshInFlight: Promise<boolean> | undefined;

export function setAccessToken(token: string | null): void {
  accessToken = token;
  if (token) localStorage.setItem("lumora_at", token);
  else localStorage.removeItem("lumora_at");
}

export function getAccessToken(): string | null {
  return accessToken;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function refreshAccessToken(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const response = await fetch(`${apiBase}/auth/refresh`, {
        method: "POST",
        credentials: "include",
      });
      if (!response.ok) {
        setAccessToken(null);
        return false;
      }
      const result = await response.json() as ApiResponse<{ accessToken: string }>;
      setAccessToken(result.data.accessToken);
      return true;
    })().finally(() => {
      refreshInFlight = undefined;
    });
  }
  return refreshInFlight;
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  retry = true,
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);

  const response = await fetch(`${apiBase}${path}`, {
    ...init,
    headers,
    credentials: "include",
  });

  if (response.status === 401 && retry && path !== "/auth/refresh") {
    if (await refreshAccessToken()) return apiRequest<T>(path, init, false);
  }

  if (response.status === 204) return undefined as T;
  const result = await response.json() as { success?: boolean; data?: T; message?: string };
  if (!response.ok || result.success === false) {
    throw new ApiError(result.message ?? "Request failed", response.status);
  }
  return result.data as T;
}

export interface AuthResult {
  user: AuthUser;
  accessToken: string;
}
