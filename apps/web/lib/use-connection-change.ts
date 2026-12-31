"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";

import { useRouter } from "@/i18n/navigation";
import { CONNECTION_QUERY_KEY } from "@/lib/connection-client";
import { ApiRequestError, mapApiError } from "@/lib/map-api-error";

/** Text of a refused change. `rate_limited` reads differently for +1s. */
export function useConnectionError(): (error: unknown) => string {
  const t = useTranslations("crew");
  const tErrors = useTranslations("errors");
  return (error) => {
    if (!(error instanceof ApiRequestError)) return tErrors("unknown");
    if (error.code === "rate_limited") return t("dailyLimit");
    return tErrors(mapApiError({ status: error.status, body: { error: error.code } }));
  };
}

/** Loads again what the page and the browser's cache know about connections. */
export function useConnectionRefresh(): () => void {
  const router = useRouter();
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: [CONNECTION_QUERY_KEY] });
    router.refresh();
  };
}

/**
 * Runs one change, then loads the page again: also when it was refused, because
 * the other person may have answered, asked or left in the meantime.
 */
export function useConnectionChange<T>(
  change: (input: T) => Promise<unknown>,
  onSuccess?: (input: T) => void,
) {
  const refresh = useConnectionRefresh();
  const errorText = useConnectionError();
  const [refreshing, startRefresh] = useTransition();
  const mutation = useMutation({
    mutationFn: change,
    onSuccess: (_result, input) => onSuccess?.(input),
    onError: (error) => toast.error(errorText(error)),
    onSettled: () => startRefresh(refresh),
  });
  return { run: mutation.mutate, pending: mutation.isPending || refreshing };
}
