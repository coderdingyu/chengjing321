const TOKEN_KEY = "interviewos.token";

export function token() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

export function setToken(v: string) {
  localStorage.setItem(TOKEN_KEY, v);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (token()) headers.set("Authorization", `Bearer ${token()}`);
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      ...init,
      headers,
      signal: init.signal || AbortSignal.timeout(110000),
    });
  } catch (error) {
    if ((error as Error).name === "TimeoutError")
      throw new Error("请求超时，回答仍保留在页面中，请稍后重试");
    throw new Error("暂时无法连接服务，请确认后端已启动并检查网络");
  }

  let body: { success?: boolean; message?: string; data?: T } | null = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }

  if (res.status === 401 && !path.startsWith("/auth/login")) {
    clearToken();
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("auth:expired"));
    }
    throw new Error(body?.message || "登录状态已过期，请重新登录");
  }

  if (!body) {
    throw new Error("服务暂未返回有效结果，请确认后端已正常启动");
  }

  if (!res.ok || body.success === false) {
    throw new Error(body.message || "请求失败");
  }
  return body.data as T;
}
