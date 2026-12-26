import { auth } from '../lib/firebase';
import type { HealthStatus } from '../types';

function normalizeApiBase(raw: string | undefined): string {
  const cleaned = (raw || 'http://localhost:8000/api').trim().replace(/\/+$/, '');
  if (!cleaned) return 'http://localhost:8000/api';
  if (/\/api$/i.test(cleaned)) return cleaned;
  return `${cleaned}/api`;
}

const API_BASE = normalizeApiBase(import.meta.env.VITE_API_BASE_URL);
const DEMO_TOKEN_KEY = 'medsync_demo_token';

export function setStoredDemoToken(token: string | null, remember: boolean) {
  localStorage.removeItem(DEMO_TOKEN_KEY);
  sessionStorage.removeItem(DEMO_TOKEN_KEY);
  if (!token) return;
  if (remember) localStorage.setItem(DEMO_TOKEN_KEY, token);
  else sessionStorage.setItem(DEMO_TOKEN_KEY, token);
}

export function getStoredDemoToken(): string | null {
  return sessionStorage.getItem(DEMO_TOKEN_KEY) || localStorage.getItem(DEMO_TOKEN_KEY);
}

async function getAuthToken(): Promise<string | null> {
  const fbUser = auth.currentUser;
  if (fbUser) {
    try {
      return await fbUser.getIdToken();
    } catch {
      return null;
    }
  }
  return getStoredDemoToken();
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function defaultTimeoutForPath(path: string): number {
  if (path === '/health') return 8000;
  if (path.startsWith('/ai/')) return 75000;
  return 30000;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  skipAuth = false,
  timeoutMs?: number
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };

  if (!skipAuth) {
    const token = await getAuthToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const effectiveTimeout = timeoutMs ?? defaultTimeoutForPath(path);
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), effectiveTimeout);

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
      signal: options.signal ?? controller.signal,
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new ApiError(
        'The backend service took too long to respond (it may be waking up). Please try again in a moment.',
        0
      );
    }
    throw new ApiError(
      'Unable to reach the backend service. Please verify your network connection and API configuration.',
      0
    );
  } finally {
    window.clearTimeout(timeoutId);
  }

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { detail: text };
  }

  if (!res.ok) {
    throw new ApiError(data?.detail || `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

export const api = {
  health: () => apiRequest<HealthStatus>('/health', {}, true, 8000),
  get: <T>(path: string, timeoutMs?: number) => apiRequest<T>(path, { method: 'GET' }, false, timeoutMs),
  post: <T>(path: string, body?: unknown, timeoutMs?: number) =>
    apiRequest<T>(
      path,
      { method: 'POST', body: body ? JSON.stringify(body) : undefined },
      false,
      timeoutMs
    ),
  patch: <T>(path: string, body?: unknown, timeoutMs?: number) =>
    apiRequest<T>(
      path,
      { method: 'PATCH', body: body ? JSON.stringify(body) : undefined },
      false,
      timeoutMs
    ),
};
