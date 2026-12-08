// Content encryption shared by the publisher (Node), the key Worker and the browser. Web Crypto only, no library.
// Each question version has its own AES-256-GCM key, derived from one master key, so issuing keys needs no database.

const enc = new TextEncoder();
type Bytes = Uint8Array<ArrayBuffer>;

export const toB64 = (bytes: Bytes) => btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''));
export const fromB64 = (b64: string) => Uint8Array.from(atob(b64), c => c.charCodeAt(0));

/** Raw 32-byte key for one question version: HKDF-SHA256(master, info = "bank/qid/version"). */
export async function questionKey(masterB64: string, bankId: string, qid: string, version: number) {
  const master = await crypto.subtle.importKey('raw', fromB64(masterB64), 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: enc.encode(`${bankId}/${qid}/${version}`) },
    master,
    256,
  );
  return new Uint8Array(bits);
}

const aes = (raw: Bytes, use: 'encrypt' | 'decrypt') => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, [use]);

/**
 * Encrypts bytes. The IV is the hash of key + plaintext, so the same question version always gives the same bytes
 * and an unchanged chunk keeps its file name across releases. Safe because a key never sees two plaintexts with one IV.
 */
export async function encryptBytes(raw: Bytes, plain: Bytes): Promise<Bytes> {
  const input = new Uint8Array(raw.length + plain.length);
  input.set(raw);
  input.set(plain, raw.length);
  const iv = new Uint8Array(await crypto.subtle.digest('SHA-256', input)).slice(0, 12);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(raw, 'encrypt'), plain));
  const out = new Uint8Array(iv.length + sealed.length);
  out.set(iv);
  out.set(sealed, iv.length);
  return out;
}

export async function decryptBytes(raw: Bytes, data: Bytes): Promise<Bytes> {
  return new Uint8Array(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, 12) }, await aes(raw, 'decrypt'), data.slice(12)),
  );
}

export const encryptJson = (raw: Bytes, value: unknown) => encryptBytes(raw, enc.encode(JSON.stringify(value)) as Bytes);

export const decryptJson = async <T = unknown>(raw: Bytes, data: Bytes): Promise<T> =>
  JSON.parse(new TextDecoder().decode(await decryptBytes(raw, data)));

export const sha256Hex = async (bytes: Bytes) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
