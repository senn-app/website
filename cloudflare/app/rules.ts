// The rules of the app Worker, without network and storage.

/** The largest form body that we read, in bytes. */
export const bodyLimit = 2048;
/** How many mails one UTC day may send. */
export const dailyLimit = 100;
/** The longest address that the field takes. */
export const addressLimit = 254;
export const emailField = 'email';
export const trapField = 'website';
export const thanksPath = '/app/thanks/';
export const againPath = '/app/again/';

export interface Day {
  date: string;
  count: number;
}

/** Only an ordinary ASCII address, with no path, comment or invisible text, and not our own domain. */
export function isAddress(address: string): boolean {
  // The checks keep this order: length, ASCII, one @, local part, domain labels, last label, our domain.
  if (!address || address.length > addressLimit) {
    return false;
  }
  if (!/^[\x21-\x7E]+$/.test(address)) {
    return false;
  }
  const parts = address.split('@');
  if (parts.length !== 2) {
    return false;
  }
  const [local = '', domain = ''] = parts;
  if (!local || local.length > 64 || !/^[A-Za-z0-9._%+-]+$/.test(local)) {
    return false;
  }
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
    return false;
  }
  const labels = domain.split('.');
  if (labels.length < 2) {
    return false;
  }
  for (const label of labels) {
    if (!label || label.length > 63 || !/^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(label)) {
      return false;
    }
  }
  const last = labels[labels.length - 1] ?? '';
  const lowerLast = last.toLowerCase();
  if (!/^[a-z]+$/.test(lowerLast) && !(lowerLast.startsWith('xn--') && lowerLast.length > 4)) {
    return false;
  }
  const lowerDomain = domain.toLowerCase();
  if (lowerDomain === 'getsenn.dev' || lowerDomain.endsWith('.getsenn.dev')) {
    return false;
  }
  return true;
}

/** The two fields of the form. */
export function readForm(body: string) {
  const form = new URLSearchParams(body);
  return { address: form.get(emailField) ?? '', trap: (form.get(trapField) ?? '') !== '' };
}

/** A form from our page sends its origin; without Origin, a browser says same-origin. */
export function originOkay(origin: string | null, site: string | null): boolean {
  return origin === 'https://getsenn.dev' || (origin === null && site === 'same-origin');
}

export function isFormType(contentType: string | null): boolean {
  return (contentType ?? '').split(';', 1)[0]?.trim().toLowerCase() === 'application/x-www-form-urlencoded';
}

/** One key for every missing or odd address header. */
export const unknownLimitKey = 'unknown';

function parseIPv4(text: string): number[] | undefined {
  const parts = text.split('.');
  if (parts.length !== 4) {
    return undefined;
  }
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^(?:0|[1-9]\d{0,2})$/.test(part)) {
      return undefined;
    }
    const octet = Number(part);
    if (octet > 255) {
      return undefined;
    }
    octets.push(octet);
  }
  return octets;
}

function parseGroups(parts: string[]): number[] | undefined {
  const groups: number[] = [];
  for (const part of parts) {
    if (!/^[0-9A-Fa-f]{1,4}$/.test(part)) {
      return undefined;
    }
    groups.push(parseInt(part, 16));
  }
  return groups;
}

/** IPv6 in all its forms, including :: and an IPv4 address in the last 32 bits. */
function parseIPv6(text: string): number[] | undefined {
  let value = text;
  if (value.includes('.')) {
    const colon = value.lastIndexOf(':');
    if (colon < 0) {
      return undefined;
    }
    const ipv4 = parseIPv4(value.slice(colon + 1));
    if (!ipv4) {
      return undefined;
    }
    const high = ((ipv4[0] ?? 0) << 8) | (ipv4[1] ?? 0);
    const low = ((ipv4[2] ?? 0) << 8) | (ipv4[3] ?? 0);
    value = `${value.slice(0, colon + 1)}${high.toString(16)}:${low.toString(16)}`;
  }
  if (!/^[0-9A-Fa-f:]+$/.test(value)) {
    return undefined;
  }
  const double = value.indexOf('::');
  if (double < 0) {
    const parts = value.split(':');
    if (parts.length !== 8) {
      return undefined;
    }
    return parseGroups(parts);
  }
  if (value.indexOf('::', double + 2) >= 0) {
    return undefined;
  }
  const headText = value.slice(0, double);
  const tailText = value.slice(double + 2);
  const head = headText ? parseGroups(headText.split(':')) : [];
  const tail = tailText ? parseGroups(tailText.split(':')) : [];
  if (!head || !tail || head.length + tail.length > 7) {
    return undefined;
  }
  return [...head, ...new Array<number>(8 - head.length - tail.length).fill(0), ...tail];
}

/** Whole IPv4, the first 64 bits of IPv6, and one shared key for a missing or odd header. */
export function limitKey(header?: string | null): string {
  if (!header) {
    return unknownLimitKey;
  }
  const ipv4 = parseIPv4(header);
  if (ipv4) {
    return ipv4.join('.');
  }
  const ipv6 = parseIPv6(header);
  if (!ipv6) {
    return unknownLimitKey;
  }
  return ipv6.slice(0, 4).map(group => group.toString(16).padStart(4, '0')).join(':');
}

/** The day that a mail counts for. */
export function dayOf(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

/** One more mail today, or undefined when today is full. */
export function countMail(day: Day | undefined, today: string): Day | undefined {
  const count = day?.date === today ? day.count : 0;
  if (count >= dailyLimit) {
    return undefined;
  }
  return { date: today, count: count + 1 };
}

/** Gives back a slot when the mail did not go out. */
export function giveBack(day: Day | undefined, today: string): Day | undefined {
  if (day?.date !== today || day.count <= 0) {
    return day;
  }
  return { date: today, count: day.count - 1 };
}

/** What a body stream needs to give; a Request's body reader has this. */
export interface BodyReader {
  read(): Promise<{ done: boolean; value?: Uint8Array }>;
  cancel(): Promise<void>;
}

/** Reads the body in pieces and stops as soon as it is too big; Content-Length is not trusted. */
export async function readLimited(reader: BodyReader, limit = bodyLimit): Promise<string | undefined> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    if (!value?.byteLength) {
      continue;
    }
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => {});
      return undefined;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}
