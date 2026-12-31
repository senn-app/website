// The rule for the example of the portal, for build.ts and check.ts. Both stop at the same things.
import { createHash } from 'node:crypto';

/** The whole rule that the example may have. {scripts} and {style} stand for the hashes of its own scripts and style. Whoever changes a word here changes what a browser may load on that page. */
const allowed = "default-src 'none'; script-src {scripts}; style-src {style}; font-src data:; img-src data:; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'; trusted-types 'none'";
const line = /^<meta http-equiv="Content-Security-Policy" content="([^"\n]*)">$/gm;
const hashToken = /^'sha256-[A-Za-z0-9+/]{43}='$/;
const dataScript = /^<script type="application\/json"( data-made-up)? id="files">$/;

const hashes = (html: string, tag: string) => [...html.matchAll(new RegExp(`<${tag}\\b([^>]*)>(.*?)</${tag}\\b[^>]*>`, 'gis'))]
  // This one is data. A browser never runs it, and no hash lets it in.
  .filter(([, attributes = '']) => !attributes.startsWith(' type="application/json"'))
  .map(([, , text = '']) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`);

/** The rule that stands in the example, and what is wrong with it. */
export function portalRule(html: string) {
  const problems: string[] = [];
  if (!html.startsWith('<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n')) {
    problems.push('must begin like our own example, in UTF-8');
  }
  const found = [...html.matchAll(line)];
  // The same attribute can also send the reader to another address. No spelling hides its name.
  if (found.length !== 1 || html.match(/http-equiv/gi)?.length !== 1) {
    problems.push('must have one line <meta http-equiv="Content-Security-Policy" content="...">, and no other http-equiv');
  }
  const rule = found[0]?.[1] ?? '';
  const sources = (name: string) => rule.match(new RegExp(`(?:^|; )${name} ([^;]*)(?=;|$)`))?.[1]?.split(' ').filter(Boolean) ?? [];
  const scripts = sources('script-src');
  const styles = sources('style-src');
  if (scripts.length < 1 || scripts.length > 2) {
    problems.push(`the rule under script-src names ${scripts.length} scripts, and it must name one or two`);
  } else if (scripts.join(' ') !== hashes(html, 'script').join(' ')) {
    problems.push('the hashes under script-src in its rule are not the ones of its own scripts, in the same order');
  }
  if (styles.length !== 1 || hashes(html, 'style').join(' ') !== styles[0]) {
    problems.push('the hash under style-src in its rule is not the one of its only style');
  }
  if ([...scripts, ...styles].some(token => !hashToken.test(token)) || rule !== allowed.replace('{scripts}', scripts.join(' ')).replace('{style}', styles.join(' '))) {
    problems.push(`its rule is not the one in portal.ts: ${rule}`);
  }

  // Each script tag is either the data tag or a plain <script> of ours, and none hides in an HTML comment.
  const scriptTags: string[] = [];
  let inComment = false;
  let hidden = false;
  for (const match of html.matchAll(/<!--|-->|<script\b[^>]*>?/gi)) {
    const token = match[0];
    if (token === '<!--') {
      inComment = true;
    } else if (token === '-->') {
      inComment = false;
    } else if (inComment) {
      hidden = true;
    } else {
      scriptTags.push(token);
    }
  }
  const plain = scriptTags.filter(tag => tag === '<script>').length;
  const data = scriptTags.filter(tag => dataScript.test(tag)).length;
  if (hidden || plain !== scripts.length || data !== 1 || scriptTags.length !== scripts.length + 1) {
    problems.push('its script tags are not one data tag and plain <script> tags without attributes');
  }
  return { rule, problems };
}
