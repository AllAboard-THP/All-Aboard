import { fetchAuthMe } from "@/lib/api-server";
import { getAccessToken } from "@/lib/bff-relay";

export async function hasValidSession(): Promise<boolean> {
  const token = await getAccessToken();
  if (!token) return false;

  const session = await fetchAuthMe(token);
  return session.ok;
}
