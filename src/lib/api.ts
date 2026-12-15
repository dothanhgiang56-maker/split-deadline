const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/+$/, "");
const SESSION_KEY = "study-planner-api-session";

// The static frontend stores only the user's session, never AI/database keys.
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  if (!path.startsWith("/api/")) throw new Error("Đường dẫn API không hợp lệ.");
  if (process.env.NEXT_PUBLIC_GITHUB_PAGES === "true" && !API_BASE) {
    throw new Error("Bản GitHub Pages chưa được cấu hình địa chỉ backend.");
  }
  const headers = new Headers(init.headers);
  if (API_BASE && typeof window !== "undefined") {
    const token = window.sessionStorage.getItem(SESSION_KEY);
    if (token) headers.set("Authorization", `Bearer ${token}`);
    if (path === "/api/auth/login" || path === "/api/auth/register") headers.set("X-Client-Auth", "token");
  }
  const response = await fetch(`${API_BASE}${path}`, {
    ...init, headers, credentials: API_BASE ? "omit" : "same-origin",
  });
  if (API_BASE && typeof window !== "undefined") {
    const isLogin = path === "/api/auth/login" || path === "/api/auth/register";
    if (isLogin && response.ok) {
      const json = await response.clone().json();
      if (typeof json.sessionToken !== "string" || !/^[a-f0-9]{64}$/.test(json.sessionToken)) {
        throw new Error("Backend chưa hỗ trợ đăng nhập từ GitHub Pages.");
      }
      window.sessionStorage.setItem(SESSION_KEY, json.sessionToken);
    }
    if ((response.status === 401 && !isLogin) || path === "/api/auth/logout") {
      window.sessionStorage.removeItem(SESSION_KEY);
    }
  }
  return response;
}
