import type { AuthUser } from "@lumora/shared-types";

const apiBase = import.meta.env.VITE_API_BASE_URL ?? "/api/v1";
let accessToken: string | null = null;
let refreshInFlight: Promise<boolean> | undefined;

try {
  localStorage.removeItem("lumora_at");
} catch (error) {
  console.error("Could not remove the legacy stored access token", error);
}

export function setAccessToken(token: string | null): void {
  accessToken = token;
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

async function readJson<T>(response: Response): Promise<T | null> {
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return null;
  try {
    return await response.json() as T;
  } catch {
    return null;
  }
}

async function refreshAccessToken(): Promise<boolean> {
  if (!refreshInFlight) {
    const refresh = async () => {
      const response = await fetch(`${apiBase}/auth/refresh`, {
        method: "POST",
        credentials: "include",
        cache: "no-store",
      });
      if (!response.ok) {
        if (response.status === 401) {
          setAccessToken(null);
          return false;
        }
        const result = await readJson<{
          success?: boolean;
          data?: { accessToken?: string };
          message?: string;
        }>(response);
        throw new ApiError(result?.message ?? `Session refresh failed (${response.status})`, response.status);
      }
      const result = await readJson<{
        success?: boolean;
        data?: { accessToken?: string };
        message?: string;
      }>(response);
      if (result?.success === false) {
        throw new ApiError(result.message ?? "Session refresh failed", response.status);
      }
      if (!result?.data?.accessToken) {
        throw new ApiError("The server returned an invalid session refresh response", 502);
      }
      setAccessToken(result.data.accessToken);
      return true;
    };
    refreshInFlight = Promise.resolve(navigator.locks
      ? navigator.locks.request("lumora-refresh", refresh)
      : refresh()).finally(() => {
      refreshInFlight = undefined;
    });
  }
  return refreshInFlight;
}

async function request(
  path: string,
  init: RequestInit = {},
  retry = true,
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);

  const response = await fetch(`${apiBase}${path}`, {
    ...init,
    headers,
    credentials: "include",
    cache: path.startsWith("/auth/") ? "no-store" : init.cache,
  });

  if (response.status === 401 && retry && path !== "/auth/refresh") {
    if (await refreshAccessToken()) return request(path, init, false);
  }
  return response;
}

export async function apiRequest<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const response = await request(path, init, retry);
  if (response.status === 204) return undefined as T;
  const result = await readJson<{ success?: boolean; data?: T; message?: string }>(response);
  if (!result) {
    throw new ApiError(
      response.ok
        ? "The server returned an invalid response"
        : `Request failed (${response.status})`,
      response.status,
    );
  }
  if (!response.ok || result.success === false) {
    throw new ApiError(result.message ?? "Request failed", response.status);
  }
  return result.data as T;
}

export async function downloadPdf(path: string): Promise<void> {
  const response = await request(path, { cache: "no-store" });
  if (!response.ok) {
    const result = await readJson<{ message?: string }>(response);
    throw new ApiError(result?.message ?? `Download failed (${response.status})`, response.status);
  }
  if (!response.headers.get("content-type")?.toLowerCase().startsWith("application/pdf")) {
    throw new ApiError("The server did not return a PDF", 502);
  }
  const disposition = response.headers.get("content-disposition") ?? "";
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
  let filename = /filename="([^"]+)"/i.exec(disposition)?.[1];
  if (encoded) {
    try {
      filename = decodeURIComponent(encoded);
    } catch {
      throw new ApiError("The server returned an invalid filename", 502);
    }
  }
  if (!filename || !filename.toLowerCase().endsWith(".pdf")) throw new ApiError("The server returned an invalid filename", 502);
  const objectUrl = URL.createObjectURL(await response.blob());
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export interface AuthResult {
  user: AuthUser;
  accessToken: string;
}
