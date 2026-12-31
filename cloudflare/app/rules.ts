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

/** Only an address that cannot carry a second one or a header line. */
export function isAddress(address: string): boolean {
  if (!address || address.length > addressLimit || /[\s\p{Cc},;<>"']/u.test(address)) {
    return false;
  }
  const parts = address.split('@');
  if (parts.length !== 2) {
    return false;
  }
  const [local, domain] = parts;
  if (!local || !domain || !domain.includes('.') || domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) {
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
