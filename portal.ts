// The rule for the example of the portal, for build.ts and check.ts. Both stop at the same things.
import { createHash } from 'node:crypto';

/** The whole rule that the example may have. {script} and {style} stand for the hashes of its own script and style. Whoever changes a word here changes what a browser may load on that page. */
const allowed = "default-src 'none'; script-src {script}; style-src {style}; font-src data:; img-src data:; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'; trusted-types 'none'";
const line = /^<meta http-equiv="Content-Security-Policy" content="([^"\n]*)">$/gm;

const hashes = (html: string, tag: string) => [...html.matchAll(new RegExp(`<${tag}\\b([^>]*)>(.*?)</${tag}\\b[^>]*>`, 'gis'))]
  // This one is data. A browser never runs it, and no hash lets it in.
  .filter(([, attributes = '']) => !attributes.startsWith(' type="application/json"'))
  .map(([, , text = '']) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`);

/** The rule that stands in the example, and what is wrong with it. */
export function portalRule(html: string) {
  const problems: string[] = [];
  const found = [...html.matchAll(line)];
  // The same attribute can also send the reader to another address. No spelling hides its name.
  if (found.length !== 1 || html.match(/http-equiv/gi)?.length !== 1) {
    problems.push('must have one line <meta http-equiv="Content-Security-Policy" content="...">, and no other http-equiv');
  }
  const rule = found[0]?.[1] ?? '';
  const [scripts = [], styles = []] = ['script-src', 'style-src'].map(name => [...rule.matchAll(new RegExp(`(?<=^|; )${name} ('sha256-[^' ;]+')(?=;|$)`, 'g'))].map(m => m[1]));
  for (const [tag, inRule] of [['script', scripts], ['style', styles]] as const) {
    if (inRule.length !== 1 || hashes(html, tag).join(' ') !== inRule[0]) {
      problems.push(`the hash under ${tag}-src in its rule is not the one of its only ${tag}`);
    }
  }
  if (rule.replace(/'sha256-[\w+/]{43}='/g, '#') !== allowed.replace(/\{\w+\}/g, '#')) {
    problems.push(`its rule is not the one in portal.ts: ${rule}`);
  }
  return { rule, problems };
}
