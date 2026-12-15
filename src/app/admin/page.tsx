"use client";

import { apiFetch } from "@/lib/api";

import { useCallback, useEffect, useState } from "react";
import { ShieldCheck, Search, Ban, Unlock, Loader2 } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { useAuth } from "@/components/auth-provider";
import { Badge, Button, Card, Input } from "@/components/ui/primitives";
import { formatDateVN } from "@/lib/utils";

interface ManagedUser {
  id: string; email: string; name: string; role: "admin" | "user";
  is_banned: number; ban_reason: string | null; created_at: string;
}

export default function AdminPage() {
  const { user } = useAuth();
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [target, setTarget] = useState<ManagedUser | null>(null);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const loadUsers = useCallback(async (signal?: AbortSignal) => {
    setLoading(true); setError("");
    try {
      const response = await apiFetch(`/api/admin/users?search=${encodeURIComponent(query)}&page=${page}`, { cache: "no-store", signal });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || "Không thể tải tài khoản.");
      if (!signal?.aborted) { setUsers(json.users); setTotal(json.total); }
    } catch (err) {
      if (!signal?.aborted) setError(err instanceof Error ? err.message : "Lỗi kết nối.");
    } finally { if (!signal?.aborted) setLoading(false); }
  }, [page, query]);

  useEffect(() => {
    if (user?.role !== "admin") { setLoading(false); return; }
    const controller = new AbortController();
    void loadUsers(controller.signal);
    return () => controller.abort();
  }, [user?.role, loadUsers]);

  async function submitBan() {
    if (!target || saving) return;
    setSaving(true); setError(""); setMessage("");
    try {
      const banned = !target.is_banned;
      const response = await apiFetch(`/api/admin/users/${target.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ banned, reason }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || "Không thể cập nhật tài khoản.");
      setMessage(`${banned ? "Đã khóa" : "Đã mở khóa"} tài khoản ${target.email}.`);
      setTarget(null); setReason(""); await loadUsers();
    } catch (err) { setError(err instanceof Error ? err.message : "Lỗi kết nối."); }
    finally { setSaving(false); }
  }

  return <AppShell title="Quản trị tài khoản" subtitle="Quản lý quyền truy cập vào không gian học tập">
    {user?.role !== "admin" ? <Card className="p-6 text-sm">Bạn không có quyền truy cập trang quản trị.</Card> : <div className="space-y-5">
      <Card className="p-5">
        <div className="mb-4 flex items-center gap-2 font-semibold"><ShieldCheck className="h-5 w-5 text-indigo-600" />Tài khoản người dùng <Badge variant="indigo">{total}</Badge></div>
        <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); setQuery(search.trim()); setPage(1); }}>
          <Input aria-label="Tìm tài khoản" placeholder="Tìm theo tên hoặc email" value={search} onChange={(event) => setSearch(event.target.value)} />
          <Button type="submit" variant="outline"><Search className="h-4 w-4" />Tìm</Button>
        </form>
      </Card>
      {error && <div role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</div>}
      {message && <div role="status" className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">{message}</div>}
      {target && <Card className="space-y-4 border-amber-300 p-5">
        <h2 className="font-semibold">{target.is_banned ? "Mở khóa" : "Khóa"} tài khoản {target.email}?</h2>
        {!target.is_banned && <><p className="text-sm text-slate-500">Người dùng sẽ bị đăng xuất và không thể đăng nhập cho đến khi được mở khóa. Tài liệu và tiến độ học vẫn được giữ lại.</p><Input aria-label="Lý do khóa" placeholder="Lý do khóa (tùy chọn)" value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} /></>}
        <div className="flex gap-2"><Button disabled={saving} onClick={submitBan}>{saving ? "Đang xử lý..." : "Xác nhận"}</Button><Button variant="outline" disabled={saving} onClick={() => setTarget(null)}>Hủy</Button></div>
      </Card>}
      <Card className="overflow-x-auto">
        {loading ? <div className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Đang tải...</div> : <table className="w-full text-left text-sm">
          <thead className="border-b bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/50"><tr><th className="p-4">Người dùng</th><th className="p-4">Vai trò</th><th className="p-4">Trạng thái</th><th className="p-4">Ngày tạo</th><th className="p-4">Thao tác</th></tr></thead>
          <tbody>{users.map((account) => <tr key={account.id} className="border-b last:border-0">
            <td className="p-4"><p className="font-medium">{account.name}</p><p className="text-xs text-slate-500">{account.email}</p></td>
            <td className="p-4"><Badge variant={account.role === "admin" ? "indigo" : "slate"}>{account.role === "admin" ? "Admin" : "Người dùng"}</Badge></td>
            <td className="p-4"><Badge variant={account.is_banned ? "rose" : "emerald"}>{account.is_banned ? "Đã khóa" : "Hoạt động"}</Badge>{account.is_banned && account.ban_reason && <p className="mt-1 max-w-xs text-xs text-slate-500">{account.ban_reason}</p>}</td>
            <td className="p-4 whitespace-nowrap">{formatDateVN(account.created_at)}</td>
            <td className="p-4">{account.role !== "admin" && <Button size="sm" variant="outline" disabled={saving} onClick={() => { setTarget(account); setReason(""); setMessage(""); }}>{account.is_banned ? <Unlock className="h-4 w-4" /> : <Ban className="h-4 w-4" />}{account.is_banned ? "Mở khóa" : "Khóa"}</Button>}</td>
          </tr>)}{users.length === 0 && <tr><td colSpan={5} className="p-8 text-center text-slate-500">Không tìm thấy tài khoản.</td></tr>}</tbody>
        </table>}
      </Card>
      <div className="flex items-center justify-end gap-3 text-sm"><Button variant="outline" disabled={page === 1 || loading} onClick={() => setPage((value) => value - 1)}>Trước</Button><span>Trang {page} / {Math.max(1, Math.ceil(total / 30))}</span><Button variant="outline" disabled={page * 30 >= total || loading} onClick={() => setPage((value) => value + 1)}>Sau</Button></div>
    </div>}
  </AppShell>;
}
