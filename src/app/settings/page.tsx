"use client";

import { apiFetch } from "@/lib/api";

import React, { useEffect, useState } from "react";
import {
  KeyRound,
  ShieldCheck,
  CheckCircle2,
  Sun,
  Moon,
  Trash2,
  AlertCircle,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge, Button, Card, Input, Select } from "@/components/ui/primitives";
import { useTheme } from "@/components/theme-provider";

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const [aiProvider, setAiProvider] = useState<"gemini" | "openai-compatible">(
    "gemini"
  );
  const [aiModel, setAiModel] = useState("gemini-3.5-flash-lite");
  const [customBaseUrl, setCustomBaseUrl] = useState("");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [hasCustomKey, setHasCustomKey] = useState(false);
  const [hasEnvKey, setHasEnvKey] = useState(false);
  const [envKeys, setEnvKeys] = useState<Record<string, boolean>>({});
  const [savedProvider, setSavedProvider] = useState(aiProvider);
  const [dailyReminder, setDailyReminder] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [testing, setTesting] = useState(false);
  const usesCustomKey = hasCustomKey && aiProvider === savedProvider;

  useEffect(() => {
    apiFetch("/api/settings", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!json?.settings) return;
        const s = json.settings;
        setAiProvider(s.ai_provider);
        setSavedProvider(s.ai_provider);
        setAiModel(s.ai_model);
        setCustomBaseUrl(s.custom_base_url || "");
        setHasCustomKey(Boolean(s.has_custom_api_key));
        setHasEnvKey(Boolean(s.has_env_api_key));
        setEnvKeys(s.env_api_keys || {});
        setDailyReminder(Boolean(s.daily_reminder));
      })
      .catch(() => setErrorMsg("Không thể tải cài đặt. Vui lòng tải lại trang."));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg("");
    setErrorMsg("");
    try {
      const res = await apiFetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ai_provider: aiProvider,
          ai_model: aiModel,
          custom_base_url: customBaseUrl,
          api_key: apiKeyInput.trim() || undefined,
          theme,
          daily_reminder: dailyReminder,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Không thể lưu cài đặt");
      if (res.ok) {
        setHasCustomKey(Boolean(json.has_custom_api_key));
        setSavedProvider(aiProvider);
        setApiKeyInput("");
        setSavedMsg("Đã lưu cài đặt an toàn!");
      }
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "Không thể lưu cài đặt");
    } finally {
      setSaving(false);
    }
  };

  const handleClearKey = async () => {
    setSaving(true);
    setSavedMsg("");
    setErrorMsg("");
    try {
      const res = await apiFetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ai_provider: aiProvider,
          ai_model: aiModel,
          custom_base_url: customBaseUrl,
          clear_api_key: true,
          theme,
          daily_reminder: dailyReminder,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Không thể xóa API Key");
      setHasCustomKey(false);
      setApiKeyInput("");
      setSavedMsg("Đã xóa API Key cá nhân.");
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "Không thể xóa API Key");
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setSavedMsg("");
    setErrorMsg("");
    try {
      const res = await apiFetch("/api/settings/test", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Không thể kết nối AI");
      setSavedMsg(`Kết nối thành công: ${json.model}`);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "Không thể kết nối AI");
    } finally {
      setTesting(false);
    }
  };

  return (
    <AppShell
      title="Cài đặt AI & Giao diện"
      subtitle="Cấu hình nhà cung cấp AI (Gemini / OpenAI-compatible) và tùy chọn hiển thị"
    >
      <div className="mx-auto max-w-3xl space-y-6">
        <Card className="p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400">
                <KeyRound className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold">Cấu hình AI API</h2>
                <p className="text-xs text-slate-500">
                  API Key được mã hóa AES-256-GCM ở server và không bao giờ gửi về trình duyệt.
                </p>
              </div>
            </div>
            {usesCustomKey ? (
              <Badge variant="emerald">
                <ShieldCheck className="h-3.5 w-3.5" />
                Đang dùng Key cá nhân (đã mã hóa)
              </Badge>
            ) : hasEnvKey ? (
              <Badge variant="indigo">Đang dùng Key mặc định từ Server (.env)</Badge>
            ) : (
              <Badge variant="amber">Chưa cấu hình API Key</Badge>
            )}
          </div>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium">
                  Nhà cung cấp AI
                </label>
                <Select
                  value={aiProvider}
                  onChange={(e) => {
                    const next = e.target.value as "gemini" | "openai-compatible";
                    setAiProvider(next);
                    setHasEnvKey(Boolean(envKeys[next]));
                    setApiKeyInput("");
                    setSavedMsg("");
                    setErrorMsg("");
                    setAiModel(
                      next === "gemini" ? "gemini-3.5-flash-lite" : "gpt-4o-mini"
                    );
                  }}
                >
                  <option value="gemini">Google Gemini API (Free Tier khuyến nghị)</option>
                  <option value="openai-compatible">
                    OpenAI-Compatible (OpenAI, OpenRouter, Groq...)
                  </option>
                </Select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium">
                  Model AI
                </label>
                {aiProvider === "gemini" ? (
                  <Select
                    value={aiModel}
                    onChange={(e) => setAiModel(e.target.value)}
                  >
                    {!["gemini-3.5-flash-lite", "gemini-3.8-flash"].includes(aiModel) && (
                      <option value={aiModel}>{aiModel}</option>
                    )}
                    <option value="gemini-3.5-flash-lite">
                      gemini-3.5-flash-lite (Mặc định)
                    </option>
                    <option value="gemini-3.8-flash">
                      gemini-3.8-flash
                    </option>
                  </Select>
                ) : (
                  <Input
                    value={aiModel}
                    onChange={(e) => setAiModel(e.target.value)}
                    placeholder="gpt-4o-mini / llama-3.3-70b-versatile..."
                  />
                )}
              </div>
            </div>

            {aiProvider === "openai-compatible" && (
              <div>
                <label className="mb-1.5 block text-xs font-medium">
                  Base URL
                </label>
                <Input
                  value={customBaseUrl}
                  onChange={(e) => setCustomBaseUrl(e.target.value)}
                  placeholder="https://api.openai.com/v1"
                />
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium">
                {usesCustomKey
                  ? "Cập nhật API Key mới (để trống nếu giữ nguyên key cũ)"
                  : "Nhập API Key của bạn"}
              </label>
              <div className="flex gap-2">
                <Input
                  type="password"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder={
                    aiProvider === "gemini"
                      ? "Khóa Gemini từ Google AI Studio"
                      : "sk-..."
                  }
                />
                {usesCustomKey && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleClearKey}
                    disabled={saving || testing}
                    title="Xóa API Key cá nhân"
                  >
                    <Trash2 className="h-4 w-4 text-rose-500" />
                  </Button>
                )}
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">
                Lấy Gemini API Key miễn phí tại{" "}
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-indigo-600 underline dark:text-indigo-400"
                >
                  Google AI Studio (aistudio.google.com/apikey)
                </a>
                .
              </p>
              {aiProvider !== savedProvider && hasCustomKey && (
                <p className="mt-1.5 text-xs text-amber-600">Khi lưu nhà cung cấp mới, hãy nhập khóa tương ứng hoặc dùng khóa mặc định từ server.</p>
              )}
            </div>

            <div className="border-t pt-4">
              <h3 className="mb-3 text-sm font-bold">Giao diện & Nhắc nhở</h3>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={theme === "light" ? "primary" : "outline"}
                    onClick={() => setTheme("light")}
                  >
                    <Sun className="h-4 w-4" />
                    Light Mode
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={theme === "dark" ? "primary" : "outline"}
                    onClick={() => setTheme("dark")}
                  >
                    <Moon className="h-4 w-4" />
                    Dark Mode
                  </Button>
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={dailyReminder}
                    onChange={(e) => setDailyReminder(e.target.checked)}
                    className="h-4 w-4 accent-indigo-600"
                  />
                  Hiển thị nhắc nhở khi sắp đến deadline
                </label>
              </div>
            </div>

            {savedMsg && (
              <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                {savedMsg}
              </div>
            )}

            {errorMsg && (
              <div role="alert" className="flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                <AlertCircle className="h-4 w-4" />{errorMsg}
              </div>
            )}

            <p className="text-xs text-slate-500">Lưu cài đặt trước khi kiểm tra kết nối. Mỗi lần kiểm tra gửi một yêu cầu AI ngắn.</p>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" disabled={saving || testing} onClick={handleTestConnection}>
                {testing ? "Đang kiểm tra..." : "Kiểm tra kết nối đã lưu"}
              </Button>
              <Button type="submit" disabled={saving || testing}>
                {saving ? "Đang lưu..." : "Lưu cài đặt"}
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </AppShell>
  );
}
