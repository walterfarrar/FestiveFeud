const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function makeCode(length) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const byte of bytes) out += ALPHABET[byte % ALPHABET.length];
  return out;
}

export function formatCode(code) {
  if (!code) return '';
  if (code.length <= 3) return code;
  return `${code.slice(0, 3)} ${code.slice(3)}`;
}

function keep(value) {
  return String(value || '')
    .toUpperCase()
    .replace(/[^ABCDEFGHJKLMNPQRSTUVWXYZ23456789]/g, '');
}

export function parseJoin(input) {
  let raw = String(input || '').trim();
  if (raw.includes('#')) raw = raw.slice(raw.indexOf('#') + 1);
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9~-]/g, '');
  const parts = cleaned.split(/[~-]/).filter(Boolean);
  if (parts.length >= 2) {
    return { code: keep(parts[0]).slice(0, 6), epoch: keep(parts[1]).slice(0, 4) };
  }
  const compact = keep(cleaned);
  if (compact.length >= 10) {
    return { code: compact.slice(0, 6), epoch: compact.slice(6, 10) };
  }
  return { code: compact.slice(0, 6), epoch: '' };
}
