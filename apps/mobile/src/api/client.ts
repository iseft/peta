import type { z } from 'zod';

import { authClient } from '@/auth/auth-client';
import { API_URL } from '@/config';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type Request = {
  method?: 'GET' | 'POST' | 'DELETE';
  body?: unknown;
  // False for the routes that work without a session (register, recovery).
  signedIn?: boolean;
  // False where a 401 means a wrong password, not an ended session.
  expireSessionOn401?: boolean;
};

let onSessionExpired: () => void = () => {};

// The session provider signs out locally when the server no longer knows the
// session (expired, or ended by a password change on another device).
export function setSessionExpiredHandler(handler: () => void): void {
  onSessionExpired = handler;
}

// Responses are checked against the shared zod schema, so a mismatch fails
// loudly instead of rendering garbage.
export async function api<T extends z.ZodType>(
  path: string,
  schema: T | null,
  request: Request = {},
): Promise<z.infer<T>> {
  const signedIn = request.signedIn ?? true;
  const response = await fetch(`${API_URL}${path}`, {
    method: request.method ?? 'GET',
    headers: {
      ...(signedIn && { cookie: await authClient.getCookie() }),
      ...(request.body !== undefined && { 'Content-Type': 'application/json' }),
    },
    // The session travels in the header above, never in a cookie jar.
    credentials: 'omit',
    body: request.body === undefined ? undefined : JSON.stringify(request.body),
  });
  if (!response.ok) {
    if (signedIn && response.status === 401 && request.expireSessionOn401 !== false) {
      onSessionExpired();
    }
    const body = (await response.json().catch(() => null)) as {
      message?: string;
      errors?: { message: string }[];
    } | null;
    const message =
      body?.errors?.[0]?.message ?? body?.message ?? `Request failed (${response.status})`;
    throw new ApiError(response.status, message);
  }
  if (!schema || response.status === 204) return undefined as z.infer<T>;
  return schema.parse(await response.json());
}
