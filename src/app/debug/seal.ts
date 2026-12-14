// Seals MCP credentials to a cloud session's key, the way Legalese AI for
// VS Code does, so the session connects the servers it was created with.
// X25519, then HKDF-SHA256, then AES-256-GCM, all in WebCrypto.

const INFO = "legalese-cloud-session/sealed/v1\0";

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(text: string): Uint8Array {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const s = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export interface McpCredentials {
  servers: Array<{ name: string; headers: Record<string, string> }>;
}

/** The `sealed` field of an `mcp-credentials` command for session `sid`,
 *  sealed to the key its running task published. */
export async function sealMcpCredentials(
  publicKey: string,
  sid: string,
  credentials: McpCredentials,
): Promise<string> {
  const subtle = crypto.subtle;
  const enc = new TextEncoder();
  const context = enc.encode(`mcp-credentials:${sid}`);
  const recipientRaw = fromB64url(publicKey);
  if (recipientRaw.length !== 32) throw new Error("not a session key");

  const recipient = await subtle.importKey("raw", recipientRaw, { name: "X25519" }, false, []);
  const eph = (await subtle.generateKey({ name: "X25519" }, true, ["deriveBits"])) as CryptoKeyPair;
  const epk = new Uint8Array(await subtle.exportKey("raw", eph.publicKey));
  const shared = await subtle.deriveBits({ name: "X25519", public: recipient }, eph.privateKey, 256);

  const ikm = await subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]);
  const key = await subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: concat(epk, recipientRaw), info: concat(enc.encode(INFO), context) },
    ikm,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const out = new Uint8Array(
    await subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: context },
      key,
      enc.encode(JSON.stringify(credentials)),
    ),
  );
  const ct = out.slice(0, out.length - 16);
  const tag = out.slice(out.length - 16);
  return `v1.${b64url(epk)}.${b64url(iv)}.${b64url(ct)}.${b64url(tag)}`;
}
