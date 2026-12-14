type ByteRange = { start: number; end: number };

export function byteRange(header: string | undefined, size: number): ByteRange | "unsatisfiable" | undefined {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header?.trim() ?? "");
  if (!match || (!match[1] && !match[2])) return;
  const length = BigInt(size);
  if (!match[1]) {
    const suffix = BigInt(match[2]);
    if (!suffix) return "unsatisfiable";
    return { start: suffix < length ? Number(length - suffix) : 0, end: size - 1 };
  }

  const start = BigInt(match[1]);
  const end = match[2] ? BigInt(match[2]) : length - 1n;
  if (start >= length || end < start) return "unsatisfiable";
  return { start: Number(start), end: end >= length ? size - 1 : Number(end) };
}
