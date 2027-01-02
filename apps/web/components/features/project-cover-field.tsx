"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@allaboard/ui/components/button";
import { Input } from "@allaboard/ui/components/input";
import { Label } from "@allaboard/ui/components/label";

import {
  COVER_ALT_MAX,
  COVER_MAX_BYTES,
  COVER_MIN,
  COVER_TYPES,
  type CoverError,
} from "@/lib/project-cover";

/** Size of the picture once turned the right way up, or null when it cannot be read. */
function measure(url: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

async function check(file: File, url: string): Promise<CoverError | null> {
  if (!COVER_TYPES.includes(file.type)) return "invalid";
  if (file.size > COVER_MAX_BYTES) return "tooLarge";
  const size = await measure(url);
  if (!size) return "invalid";
  return size.width < COVER_MIN.width || size.height < COVER_MIN.height ? "tooSmall" : null;
}

type Props = {
  /** Cover the project has now. */
  savedSrc?: string;
  alt: string;
  onAltChange: (alt: string) => void;
  /** Picture to send with the form; null keeps the current one. */
  onFileChange: (file: File | null) => void;
  /** Takes the saved cover off at once. */
  onRemove: () => void;
  removing: boolean;
  /** An admin removed the last one. */
  removedByModeration: boolean;
  error: string | null;
};

/** Cover of a project: the crop shows before saving, no cropping tool. */
export function ProjectCoverField({
  savedSrc,
  alt,
  onAltChange,
  onFileChange,
  onRemove,
  removing,
  removedByModeration,
  error,
}: Props) {
  const t = useTranslations("projects.form");
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [refused, setRefused] = useState<CoverError | null>(null);

  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  async function choose(file: File | undefined) {
    // The same file can be chosen again.
    if (input.current) input.current.value = "";
    if (!file) return;
    const url = URL.createObjectURL(file);
    const problem = await check(file, url);
    setRefused(problem);
    if (problem) {
      URL.revokeObjectURL(url);
      return;
    }
    setPreview(url);
    onFileChange(file);
  }

  const src = preview ?? savedSrc;
  const message = refused ? t(`coverError.${refused}`) : error;

  return (
    <div
      role="group"
      aria-labelledby={`${id}-title`}
      className="grid gap-3"
      data-testid="project-cover-field"
    >
      <Label id={`${id}-title`} htmlFor={`${id}-file`}>
        {t("cover")}
      </Label>
      {removedByModeration && !src ?
        <p className="m-0 text-sm text-destructive" data-testid="project-cover-moderated">
          {t("coverModerated")}
        </p>
      : null}
      {src ?
        // eslint-disable-next-line @next/next/no-img-element -- local preview, or our own route
        <img
          src={src}
          alt={t("coverPreviewAlt")}
          width={1600}
          height={900}
          className="aspect-video h-auto w-full max-w-md rounded-md bg-white object-cover"
          data-testid="project-cover-preview"
        />
      : null}
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={input}
          id={`${id}-file`}
          type="file"
          accept={COVER_TYPES.join(",")}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          data-testid="project-cover-input"
          onChange={(event) => void choose(event.target.files?.[0])}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-describedby={`${id}-hint`}
          onClick={() => input.current?.click()}
        >
          {src ? t("coverChange") : t("coverChoose")}
        </Button>
        {preview ?
          <Button
            type="button"
            variant="quiet"
            size="sm"
            onClick={() => {
              setPreview(null);
              setRefused(null);
              onFileChange(null);
            }}
          >
            {t("coverUndo")}
          </Button>
        : savedSrc ?
          <Button
            type="button"
            variant="quietDanger"
            size="sm"
            disabled={removing}
            data-testid="project-cover-remove"
            onClick={() => {
              if (window.confirm(t("coverRemoveConfirm"))) onRemove();
            }}
          >
            {t("coverRemove")}
          </Button>
        : null}
      </div>
      {message ?
        <p className="m-0 text-sm text-destructive" role="alert">
          {message}
        </p>
      : null}
      <p id={`${id}-hint`} className="m-0 text-meta text-muted-foreground">
        {t("coverHint")}
        {savedSrc && !preview ? ` ${t("coverRemoveHint")}` : null}
      </p>
      {src ?
        <div className="grid gap-2">
          <Label htmlFor={`${id}-alt`}>{t("coverAlt")}</Label>
          <Input
            id={`${id}-alt`}
            value={alt}
            maxLength={COVER_ALT_MAX}
            onChange={(event) => onAltChange(event.target.value)}
          />
          <p className="m-0 text-meta text-muted-foreground">{t("coverAltHint")}</p>
        </div>
      : null}
    </div>
  );
}
