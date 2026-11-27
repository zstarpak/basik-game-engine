/** GW-BASIC screen modes and default palettes (CGA and EGA). */
export interface ScreenMode {
  readonly mode: number;
  readonly width: number;
  readonly height: number;
  readonly colors: number;
  readonly cols: 40 | 80;
  readonly charH: number;
  /** Default CIRCLE aspect: 4/3 * height / width. */
  readonly aspect: number;
}

const m = (mode: number, width: number, height: number, colors: number, cols: 40 | 80, charH: number): ScreenMode => ({
  mode, width, height, colors, cols, charH, aspect: (4 / 3) * (height / width),
});

export const GRAPHICS_MODES: ReadonlyMap<number, ScreenMode> = new Map([
  [1, m(1, 320, 200, 4, 40, 8)],
  [2, m(2, 640, 200, 2, 80, 8)],
  [7, m(7, 320, 200, 16, 40, 8)],
  [8, m(8, 640, 200, 16, 80, 8)],
  [9, m(9, 640, 350, 16, 80, 14)],
]);

/** The 16 CGA/EGA colours as 0xRRGGBB. */
export const EGA_RGB: readonly number[] = [
  0x000000, 0x0000aa, 0x00aa00, 0x00aaaa, 0xaa0000, 0xaa00aa, 0xaa5500, 0xaaaaaa,
  0x555555, 0x5555ff, 0x55ff55, 0x55ffff, 0xff5555, 0xff55ff, 0xffff55, 0xffffff,
];

/** SCREEN 1 palettes: COLOR ,0 is green/red/brown, COLOR ,1 (default) is cyan/magenta/white. */
export const CGA_PALETTES: readonly (readonly number[])[] = [
  [2, 4, 6],
  [3, 5, 7],
];
