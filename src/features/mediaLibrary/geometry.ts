/** Crop, rotate and resize arithmetic. Pure, so it can be checked without a browser. */
export type Size = { width: number; height: number };
export type Rect = Size & { x: number; y: number };

/** Longest side of the light copy. Smaller photos are never enlarged. */
export const MAX_SIDE = 2400;

export function fitWithin(size: Size, maxSide = MAX_SIDE): Size {
  const scale = Math.min(1, maxSide / Math.max(size.width, size.height));
  return {
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale)),
  };
}

export function rotatedSize(size: Size, quarterTurns: number): Size {
  // Read by name: an ImageBitmap keeps its size on getters, which spreading would drop.
  const { width, height } = size;
  return quarterTurns % 2 === 0 ? { width, height } : { width: height, height: width };
}

/** The largest centred rectangle of the given width/height ratio; the whole picture when free. */
export function centredCrop(size: Size, ratio: number | null): Rect {
  if (!ratio) return { x: 0, y: 0, ...size };
  const width = Math.min(size.width, Math.round(size.height * ratio));
  const height = Math.min(size.height, Math.round(width / ratio));
  return {
    x: Math.round((size.width - width) / 2),
    y: Math.round((size.height - height) / 2),
    width,
    height,
  };
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** The rectangle dragged from one corner to another, kept inside the picture and on its ratio. */
export function dragCrop(
  size: Size,
  from: { x: number; y: number },
  to: { x: number; y: number },
  ratio: number | null,
): Rect {
  const startX = clamp(from.x, 0, size.width);
  const startY = clamp(from.y, 0, size.height);
  const endX = clamp(to.x, 0, size.width);
  const endY = clamp(to.y, 0, size.height);
  let width = Math.abs(endX - startX);
  let height = Math.abs(endY - startY);
  if (ratio) {
    const roomX = endX >= startX ? size.width - startX : startX;
    const roomY = endY >= startY ? size.height - startY : startY;
    width = Math.min(Math.max(width, height * ratio), roomX, roomY * ratio);
    height = width / ratio;
  }
  return {
    x: Math.round(endX >= startX ? startX : startX - width),
    y: Math.round(endY >= startY ? startY : startY - height),
    width: Math.max(1, Math.round(width)),
    height: Math.max(1, Math.round(height)),
  };
}

/** Moves a crop without letting it leave the picture. */
export function moveCrop(size: Size, crop: Rect, dx: number, dy: number): Rect {
  return {
    ...crop,
    x: Math.round(clamp(crop.x + dx, 0, size.width - crop.width)),
    y: Math.round(clamp(crop.y + dy, 0, size.height - crop.height)),
  };
}

/** True when the point falls on the box. */
export function isInside(box: Rect, { x, y }: { x: number; y: number }): boolean {
  return x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
}

/** True when the box already takes in the whole picture, so there is nowhere to move it. */
export function covers(box: Rect, size: Size): boolean {
  return box.width >= size.width && box.height >= size.height;
}
