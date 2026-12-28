import type { UploadAvatarResponse } from "@allaboard/types";

import { throwFromApiResponse } from "@/lib/map-api-error";

/** Saves the photo of the current member and returns its address. */
export async function uploadAvatar(photo: Blob): Promise<string> {
  const formData = new FormData();
  formData.append("file", photo, "avatar.jpg");

  const res = await fetch("/api/users/me/avatar", {
    method: "POST",
    credentials: "include",
    body: formData,
  });
  const text = await res.text();
  if (!res.ok) {
    throwFromApiResponse(res.status, text);
  }
  return (JSON.parse(text) as UploadAvatarResponse).avatarUrl;
}

export async function deleteAvatar(): Promise<void> {
  const res = await fetch("/api/users/me/avatar", {
    method: "DELETE",
    credentials: "include",
  });
  if (!res.ok) {
    throwFromApiResponse(res.status, await res.text());
  }
}
