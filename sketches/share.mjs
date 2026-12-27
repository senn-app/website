// Makes ../logo/share.png, the picture for chats: the logo and the heading, nothing else. How to run it is in ../README.md.
// The letters become shapes, so it looks the same on every machine.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import opentype from 'opentype.js';
import { Resvg } from '@resvg/resvg-js';
import wawoff2 from 'wawoff2';

const here = dirname(fileURLToPath(import.meta.url));
const lines = ['You deploy the "herd".', 'Senn looks after it.'];
const [width, height, margin] = [1200, 630, 96];
const [paper, ink] = ['#FFFEFA', '#24231F'];
const logoHeight = 136;
const size = 98;

const file = join(here, 'node_modules/@fontsource/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-700-normal.woff2');
const font = opentype.parse(Uint8Array.from(await wawoff2.decompress(readFileSync(file))).buffer);
const logo = readFileSync(join(here, '../logo/logo.svg'), 'utf8').replace('<svg ', `<svg x="${margin}" y="${margin - 8}" height="${logoHeight}" width="${width}" preserveAspectRatio="xMinYMin" `);

// As on the page: bold, 1.1 between the lines, and the letters a little closer together.
const words = lines.map((line, i) => {
    const down = height - margin - (lines.length - 1 - i) * size * 1.1;
    const path = font.getPath(line, margin, down, size, { kerning: true, letterSpacing: -0.02 });
    const right = path.getBoundingBox().x2;
    if (right > width - margin)
        throw new Error(`"${line}" is ${Math.ceil(right - width + margin)} too wide`);
    return `<path d="${path.toPathData(1)}"/>`;
});

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${paper}"/>${logo}<g fill="${ink}">${words.join('')}</g></svg>`;
writeFileSync(join(here, '../logo/share.png'), new Resvg(svg, { font: { loadSystemFonts: false } }).render().asPng());
