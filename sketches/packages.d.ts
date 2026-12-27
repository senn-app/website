// What we use of four packages. Three come without types, and those of @excalidraw/utils lead to packages that it does not bring along.

declare module '@excalidraw/utils' {
  export function exportScene(options: {
    type: 'svg';
    data: unknown;
    config: { padding: number; skipInliningFonts: boolean; environment: { document: Document } };
  }): Promise<SVGSVGElement>;
}

declare module 'jsdom' {
  export class JSDOM {
    constructor(html: string, options: { url: string });
    window: Window & typeof globalThis;
  }
}

declare module 'opentype.js' {
  interface Path {
    toPathData(decimals: number): string;
    getBoundingBox(): { x2: number };
  }
  interface Glyph {
    index: number;
    getPath(x: number, y: number, size: number): Path;
  }
  interface Options {
    kerning?: boolean;
    letterSpacing?: number;
  }
  interface Font {
    unitsPerEm: number;
    getAdvanceWidth(text: string, size: number): number;
    getPath(text: string, x: number, y: number, size: number, options: Options): Path;
    forEachGlyph(text: string, x: number, y: number, size: number, options: Options, draw: (glyph: Glyph, x: number, y: number) => void): void;
  }
  const opentype: { parse(file: ArrayBuffer): Font };
  export default opentype;
}

declare module 'wawoff2' {
  const wawoff2: { decompress(file: Uint8Array): Promise<Uint8Array> };
  export default wawoff2;
}
