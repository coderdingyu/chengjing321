import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import type { Dashboard } from "../coach/types";

export const post = <T,>(path: string, body: unknown = {}) =>
  api<T>(path, { method: "POST", body: JSON.stringify(body) });

export const put = <T,>(path: string, body: unknown = {}) =>
  api<T>(path, { method: "PUT", body: JSON.stringify(body) });

export function formatDate(value?: string, withTime = false) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("zh-CN", {
    month: "short",
    day: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

export function greeting() {
  const hour = new Date().getHours();
  if (hour < 6) return "夜深了";
  if (hour < 11) return "早安";
  if (hour < 14) return "午安";
  if (hour < 19) return "下午好";
  return "晚上好";
}

export function useDashboard() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    try {
      setData(await api<Dashboard>("/coach/dashboard"));
      setError("");
    } catch (problem) {
      setError((problem as Error).message);
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { data, error, reload };
}

export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · 澄镜 AI 面试成长教练`;
    return () => {
      document.title = "澄镜 · AI 面试成长教练";
    };
  }, [title]);
}

export function errorText(error: unknown) {
  return error instanceof Error ? error.message : "请求未完成，请稍后再试";
}
