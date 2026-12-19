import { secp256k1 } from "@noble/curves/secp256k1";
import { keccak_256 } from "@noble/hashes/sha3";

/**
 * This device's session key (ADR 0011 §3a): a secp256k1 key generated and
 * kept in the browser (IndexedDB). The API only ever sees its address and its
 * signatures; on-chain policies limit what it can sign (MultiVault deposits
 * and redeems to the member's own account, small amounts, 30 days, a quota).
 * Logging out deletes it.
 */
export type DeviceKey = {
  /** Server id of the approved key (`member_session_keys.id`). */
  id: string;
  address: string;
  /** Hex, no 0x prefix. */
  privateKey: string;
  validUntil: string;
};

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function fromHex(hex: string): Uint8Array {
  const body = hex.startsWith("0x") ? hex.slice(2) : hex;
  if (!/^[0-9a-fA-F]*$/.test(body) || body.length % 2 !== 0) throw new Error("Invalid hex");
  const out = new Uint8Array(body.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = Number.parseInt(body.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** EIP-55 checksummed address of a secp256k1 private key. */
export function addressOf(privateKey: string): string {
  const publicKey = secp256k1.getPublicKey(fromHex(privateKey), false).slice(1);
  const lower = toHex(keccak_256(publicKey).slice(-20));
  const hash = toHex(keccak_256(new TextEncoder().encode(lower)));
  let out = "0x";
  for (let i = 0; i < lower.length; i += 1) {
    out += Number.parseInt(hash[i]!, 16) >= 8 ? lower[i]!.toUpperCase() : lower[i]!;
  }
  return out;
}

/** A fresh key from the browser's CSPRNG. */
export function generateDeviceKey(): { privateKey: string; address: string } {
  const privateKey = toHex(secp256k1.utils.randomPrivateKey());
  return { privateKey, address: addressOf(privateKey) };
}

/** Signs the 32-byte digest the API returned: `r ‖ s ‖ v` (65 bytes, v = 27 or 28). */
export function signDigest(privateKey: string, digest: string): string {
  const bytes = fromHex(digest);
  if (bytes.length !== 32) throw new Error("Digest must be 32 bytes");
  const signature = secp256k1.sign(bytes, fromHex(privateKey), { lowS: true });
  return `0x${toHex(signature.toCompactRawBytes())}${(27 + signature.recovery).toString(16)}`;
}

/** Short name shown in the device list, e.g. "Chrome on Windows". */
export function deviceLabel(userAgent: string): string {
  const browser =
    /Edg\//.test(userAgent) ? "Edge"
    : /OPR\/|Opera/.test(userAgent) ? "Opera"
    : /SamsungBrowser/.test(userAgent) ? "Samsung Internet"
    : /Firefox\//.test(userAgent) ? "Firefox"
    : /Chrome\//.test(userAgent) ? "Chrome"
    : /Safari\//.test(userAgent) ? "Safari"
    : "Browser";
  const system =
    /iPhone|iPad/.test(userAgent) ? "iOS"
    : /Android/.test(userAgent) ? "Android"
    : /Windows/.test(userAgent) ? "Windows"
    : /Mac OS X/.test(userAgent) ? "macOS"
    : /Linux/.test(userAgent) ? "Linux"
    : "";
  return system ? `${browser} on ${system}` : browser;
}

const DB_NAME = "allaboard";
const STORE = "device-keys";
const RECORD = "current";

function openStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await openStore();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = action(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

/** The approved key of this browser, or null (never approved, cleared, logged out). */
export async function loadDeviceKey(): Promise<DeviceKey | null> {
  if (typeof indexedDB === "undefined") return null;
  try {
    return ((await run("readonly", (store) => store.get(RECORD))) as DeviceKey | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function saveDeviceKey(key: DeviceKey): Promise<void> {
  await run("readwrite", (store) => store.put(key, RECORD));
}

/** On logout, or when the server says the key can no longer sign. */
export async function deleteDeviceKey(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  try {
    await run("readwrite", (store) => store.delete(RECORD));
  } catch {
    // Nothing stored, or storage blocked: nothing to delete.
  }
}
