"use client";

import type { MemberSessionKeySummary, RevokeMemberSessionKeyResponse } from "@allaboard/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Button } from "@allaboard/ui/components/button";

import { deleteDeviceKey, loadDeviceKey } from "@/lib/device-key";
import {
  confirmDeviceRemoval,
  fetchSessionKeys,
  prepareDeviceRemoval,
  SESSION_KEYS_QUERY_KEY,
} from "@/lib/member-signing-client";

type Removal =
  | { id: string; step: "preparing" }
  | { id: string; step: "confirm"; prepared: Extract<RevokeMemberSessionKeyResponse, { status: "ready" }> }
  | { id: string; step: "signing" };

/**
 * Devices that sign on Intuition without a prompt (ADR 0011 §3a). Removing
 * one uninstalls its key from the account, after one passkey prompt; a key
 * never used yet is removed at once. Removal is two clicks: the first builds
 * the operation, the second asks for the passkey (Safari user gesture).
 */
export function MemberDevicesList() {
  const t = useTranslations("memberSigning.devices");
  const format = useFormatter();
  const queryClient = useQueryClient();
  const [thisDevice, setThisDevice] = useState<string | null>(null);
  const [removal, setRemoval] = useState<Removal | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void loadDeviceKey().then((key) => setThisDevice(key?.id ?? null));
  }, []);

  const keys = useQuery({
    queryKey: SESSION_KEYS_QUERY_KEY,
    queryFn: fetchSessionKeys,
    // A removal waits for its receipt.
    refetchInterval: (query) =>
      query.state.data?.items.some((item) => item.status === "revoking") ? 4_000 : false,
  });
  const items = keys.data?.items ?? [];
  if (items.length === 0) return null;

  const done = async (id: string) => {
    setRemoval(null);
    if (id === thisDevice) {
      await deleteDeviceKey();
      setThisDevice(null);
    }
    await queryClient.invalidateQueries({ queryKey: SESSION_KEYS_QUERY_KEY });
  };

  const startRemoval = (item: MemberSessionKeySummary) => {
    setFailed(false);
    setRemoval({ id: item.id, step: "preparing" });
    prepareDeviceRemoval(item.id).then(
      (prepared) => {
        if (prepared.status === "revoked") void done(item.id);
        else setRemoval({ id: item.id, step: "confirm", prepared });
      },
      () => {
        setRemoval(null);
        setFailed(true);
      },
    );
  };

  const confirm = (current: Extract<Removal, { step: "confirm" }>) => {
    setRemoval({ id: current.id, step: "signing" });
    // Called synchronously from the click: no await before the passkey prompt.
    confirmDeviceRemoval(current.prepared).then(
      () => void done(current.id),
      (error: unknown) => {
        if (error instanceof Error && error.name === "NotAllowedError") {
          setRemoval(current);
          return;
        }
        setRemoval(null);
        setFailed(true);
      },
    );
  };

  return (
    <div className="grid gap-2 text-sm" data-testid="member-devices">
      <p className="m-0 font-medium">{t("title")}</p>
      <p className="m-0 text-muted-foreground">{t("description")}</p>
      {failed ?
        <p className="m-0 text-destructive" role="alert">
          {t("removeFailed")}
        </p>
      : null}
      <ul className="m-0 grid list-none gap-2 p-0">
        {items.map((item) => {
          const busy = removal?.id === item.id ? removal : null;
          return (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2"
              data-testid="member-device"
            >
              <span>
                {item.label ?? t("unnamed")}
                {item.id === thisDevice ? ` · ${t("thisDevice")}` : ""}
                <span className="block text-muted-foreground">
                  {item.status === "revoking" ?
                    t("removing")
                  : t("validUntil", {
                      date: format.dateTime(new Date(item.validUntil), { dateStyle: "medium" }),
                    })
                  }
                </span>
              </span>
              {item.status === "revoking" ?
                null
              : busy?.step === "confirm" ?
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={() => confirm(busy)}
                  data-testid="member-device-confirm"
                >
                  {t("confirmRemove")}
                </Button>
              : <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={Boolean(busy)}
                  onClick={() => startRemoval(item)}
                  data-testid="member-device-remove"
                >
                  {busy ? t("removing") : t("remove")}
                </Button>
              }
            </li>
          );
        })}
      </ul>
    </div>
  );
}
