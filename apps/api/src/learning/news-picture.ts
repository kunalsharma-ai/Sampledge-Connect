/** What the first bytes say it is; what a server or a browser says is not believed. */
export function pictureType(b: Buffer): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp'; // prettier-ignore
  if (/^ftypavi[fs]$/.test(b.toString('latin1', 4, 12))) return 'image/avif';
  return null;
}
