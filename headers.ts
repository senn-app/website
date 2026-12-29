// Reads a file of headers as Cloudflare does. check.ts and check-online.ts use it.

/** The headers an address gets. What stands after a ? does not count. The file has four kinds of lines: a path, a path with one star, "  Name: value", and "  ! Name", which takes away what a block above has set. */
export function headersFor(text: string, url: string) {
  const headers = new Map<string, string>();
  for (const block of text.trim().split(/\n(?=\/)/)) {
    const [path = '', ...lines] = block.trim().split('\n').map(l => l.trim()).filter(Boolean);
    const pattern = new RegExp(`^${path.split('*').map(p => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
    if (!pattern.test(url.replace(/\?.*/, ''))) {
      continue;
    }
    // In a block, Cloudflare first takes away and then sets, whatever the order of the lines.
    for (const line of lines.filter(l => l.startsWith('! '))) {
      headers.delete(line.slice(2).trim().toLowerCase());
    }
    for (const line of lines.filter(l => !l.startsWith('! '))) {
      const colon = line.indexOf(':');
      const name = line.slice(0, colon).trim().toLowerCase();
      if (colon < 1 || headers.has(name)) {
        throw new Error(`_headers: "${line.slice(0, 60)}" for ${url} ${colon < 1 ? 'is no header' : 'is there twice, and Cloudflare would join the two'}`);
      }
      headers.set(name, line.slice(colon + 1).trim());
    }
  }
  return headers;
}
