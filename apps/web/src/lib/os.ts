/**
 * The system a browser runs on, from its user agent. Checked in this order because Android agents also say "Linux"
 * and iPhone/iPad agents also say "Mac OS X".
 */
export const osOf = (ua: string) =>
  ['Android', 'iPhone', 'iPad', 'Windows', 'Mac', 'Linux'].find(os => ua.includes(os)) ?? 'device';
