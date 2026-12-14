export interface JoinResult { token: string; url: string; identity: string; id?: string; hostKey?: string }
export interface User { id: string; name: string; email: string }
export interface MeetingItem { id: string; title: string | null; createdAt: string }

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch(path, { credentials: "include", ...init, headers: { "Content-Type": "application/json", ...(init.headers || {}) } });
  } catch { throw new Error("Cannot reach the server. Check your connection."); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `Request failed (${r.status})`);
  return data as T;
}
const send = (method: string, p: string, body?: unknown, headers?: Record<string, string>) =>
  call<any>(p, { method, body: body === undefined ? undefined : JSON.stringify(body), headers });

// Meetings (guest and signed-in)
export const createMeeting = (name: string) => send("POST", "/api/meetings", { name }) as Promise<JoinResult>;
export const joinMeeting = (id: string, name: string, hostKey?: string) => send("POST", `/api/meetings/${id}/join`, { name, hostKey }) as Promise<JoinResult>;
export const hostAction = (id: string, hostKey: string, action: "mute" | "remove", identity: string) =>
  send("POST", `/api/meetings/${id}/${action}`, { identity }, { "x-host-key": hostKey });

// Authentication
export const me = () => send("GET", "/api/auth/me") as Promise<{ user: User | null }>;
export const signup = (name: string, email: string, password: string) => send("POST", "/api/auth/signup", { name, email, password }) as Promise<{ user: User }>;
export const login = (email: string, password: string) => send("POST", "/api/auth/login", { email, password }) as Promise<{ user: User }>;
export const logout = () => send("POST", "/api/auth/logout");
export const forgotPassword = (email: string) => send("POST", "/api/auth/forgot", { email }) as Promise<{ message: string }>;
export const resetPassword = (token: string, password: string) => send("POST", "/api/auth/reset", { token, password });

// Dashboard
export const listMeetings = () => send("GET", "/api/my/meetings") as Promise<{ meetings: MeetingItem[] }>;
export const createOwned = (title: string) => send("POST", "/api/my/meetings", { title }) as Promise<{ meeting: MeetingItem }>;
export const renameMeeting = (id: string, title: string) => send("PATCH", `/api/my/meetings/${id}`, { title });
export const deleteMeeting = (id: string) => send("DELETE", `/api/my/meetings/${id}`);
