"use client";

import { useParams, useSearchParams } from "next/navigation";

export function useRouteId(name: string): string {
  const params = useParams();
  const query = useSearchParams();
  const parameter = params?.[name];
  return typeof parameter === "string" ? parameter : query?.get("id") || "";
}
