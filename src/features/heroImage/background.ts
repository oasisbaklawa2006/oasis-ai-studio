/** An 8-bit sRGB picture, four bytes per pixel. */
export type Picture = { width: number; height: number; data: Uint8ClampedArray };

// BG-CIS-01, the one studio background of the Oasis hero standard. Changing a number here is a new
// background revision, never a per-photo adjustment.
const CENTRE = { x: 0.45, y: 0.42 };
const RADIUS = 0.7;
const STOPS = [
  { at: 0, rgb: [250, 248, 243] },
  { at: 0.55, rgb: [245, 241, 232] },
  { at: 1, rgb: [232, 222, 203] },
] as const;

export function toLinear(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Back to an 8-bit sRGB level, rounding half up. */
export function toSrgb(linear: number): number {
  const c = linear <= 0.0031308 ? linear * 12.92 : 1.055 * linear ** (1 / 2.4) - 0.055;
  return Math.min(255, Math.max(0, Math.floor(c * 255 + 0.5)));
}

/** Colour at a point of the unit square, origin top left. */
export function backgroundColorAt(x: number, y: number): [number, number, number] {
  const r = Math.min(1, Math.hypot(x - CENTRE.x, y - CENTRE.y) / RADIUS);
  const [inner, outer] = r <= STOPS[1].at ? [STOPS[0], STOPS[1]] : [STOPS[1], STOPS[2]];
  const t = (r - inner.at) / (outer.at - inner.at);
  const eased = t * t * (3 - 2 * t);
  const mix = (channel: 0 | 1 | 2) => {
    const from = toLinear(inner.rgb.at(channel) as number);
    return toSrgb(from + (toLinear(outer.rgb.at(channel) as number) - from) * eased);
  };
  return [mix(0), mix(1), mix(2)];
}

export function renderBackground(size: number): Picture {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const offset = (y * size + x) * 4;
      data.set(backgroundColorAt((x + 0.5) / size, (y + 0.5) / size), offset);
      data[offset + 3] = 255;
    }
  }
  return { width: size, height: size, data };
}
