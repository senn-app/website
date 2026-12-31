// getsenn.dev/app/send: takes the email from /app/ and sends it to us as a mail. See ../../README.md.
import { DurableObject } from 'cloudflare:workers';
import { againPath, countMail, dayOf, giveBack, isAddress, isFormType, limitKey, originOkay, readForm, readLimited, thanksPath, type Day } from './rules.ts';

interface Mail {
  to: string;
  from: { email: string; name: string };
  replyTo: string;
  subject: string;
  text: string;
}

interface Env {
  MAIL: { send(message: Mail): Promise<unknown> };
  MAIL_TO: string;
  COUNTS: DurableObjectNamespace<Counts>;
  PER_ADDRESS?: RateLimit;
}

const text = (body: string, status: number, more: Record<string, string> = {}) => new Response(`${body}\n`, {
  status,
  headers: {
    'content-type': 'text/plain; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    ...more,
  },
});

const redirect = (location: string) => new Response(null, {
  status: 303,
  headers: {
    location,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  },
});

/** Reads the body in pieces and stops as soon as it is too big; Content-Length is not trusted. */
async function readBody(request: Request): Promise<string | undefined> {
  if (request.body === null) {
    return '';
  }
  return readLimited(request.body.getReader());
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname !== '/app/send') {
      return text('Not found', 404);
    }
    if (request.method !== 'POST') {
      return text('Only POST', 405, { allow: 'POST' });
    }
    if (!isFormType(request.headers.get('content-type'))) {
      return text('Send the form as application/x-www-form-urlencoded', 415);
    }
    if (!originOkay(request.headers.get('origin'), request.headers.get('sec-fetch-site'))) {
      return text('Forbidden', 403);
    }
    // Every POST from one IP uses a slot, before we spend work on the body.
    const ip = limitKey(request.headers.get('cf-connecting-ip'));
    if (env.PER_ADDRESS) {
      try {
        const { success } = await env.PER_ADDRESS.limit({ key: ip });
        if (!success) {
          return redirect(againPath);
        }
      } catch {
        // The daily limit still protects the mailbox when the limiter is away.
      }
    }
    let body: string | undefined;
    try {
      body = await readBody(request);
    } catch {
      return text('Bad request', 400);
    }
    if (body === undefined) {
      return text('Too large', 413);
    }
    const { address, trap } = readForm(body);
    if (trap) {
      return redirect(thanksPath);
    }
    if (!isAddress(address) || !env.MAIL_TO) {
      return redirect(againPath);
    }
    const counter = env.COUNTS.get(env.COUNTS.idFromName('all'), { locationHint: 'weur' });
    let taken = false;
    try {
      taken = await counter.take();
    } catch {
      taken = false;
    }
    if (!taken) {
      return redirect(againPath);
    }
    try {
      await env.MAIL.send({
        to: env.MAIL_TO,
        from: { email: 'app@getsenn.dev', name: 'Senn app' },
        replyTo: address,
        subject: 'Senn app: ' + address,
        text: address + ' wants to try the app.',
      });
    } catch {
      // Do not count a mail that did not go out.
      await counter.giveBack().catch(() => {});
      return redirect(againPath);
    }
    return redirect(thanksPath);
  },
} satisfies ExportedHandler<Env>;

/** Counts the mails of one UTC day. It stores only the date and the number. */
export class Counts extends DurableObject<Env> {
  state: Day | undefined;
  storage: DurableObjectStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.storage = ctx.storage;
    this.state = this.storage.kv.get<Day>('count');
  }

  now() {
    return Date.now();
  }

  take(): boolean {
    const next = countMail(this.state, dayOf(this.now()));
    if (!next) {
      return false;
    }
    this.state = next;
    this.storage.kv.put('count', next);
    return true;
  }

  giveBack(): void {
    const next = giveBack(this.state, dayOf(this.now()));
    if (next !== undefined) {
      this.state = next;
      this.storage.kv.put('count', next);
    }
  }
}
