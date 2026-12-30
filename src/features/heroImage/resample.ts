/** Lanczos3 resizing of premultiplied linear-light pixels, four floats per pixel. */
export type FloatPicture = { width: number; height: number; data: Float32Array };

const LOBES = 3;

function lanczos(x: number): number {
  if (x === 0) return 1;
  if (Math.abs(x) >= LOBES) return 0;
  const angle = Math.PI * x;
  return (LOBES * Math.sin(angle) * Math.sin(angle / LOBES)) / (angle * angle);
}

function weightsFor(from: number, to: number) {
  const step = from / to;
  const stretch = Math.max(1, step);
  return Array.from({ length: to }, (_, index) => {
    const centre = (index + 0.5) * step - 0.5;
    const first = Math.max(0, Math.ceil(centre - LOBES * stretch));
    const last = Math.min(from - 1, Math.floor(centre + LOBES * stretch));
    const weights = new Float64Array(last - first + 1);
    let total = 0;
    for (let source = first; source <= last; source += 1) {
      const weight = lanczos((source - centre) / stretch);
      weights[source - first] = weight;
      total += weight;
    }
    return { first, weights: weights.map((weight) => weight / total) };
  });
}

/** Resizes one axis. `stride` is the distance between neighbours along it. */
function resizeAxis(source: FloatPicture, size: number, horizontal: boolean): FloatPicture {
  const width = horizontal ? size : source.width;
  const height = horizontal ? source.height : size;
  const data = new Float32Array(width * height * 4);
  const table = weightsFor(horizontal ? source.width : source.height, size);
  const lines = horizontal ? height : width;
  for (let line = 0; line < lines; line += 1) {
    for (let index = 0; index < size; index += 1) {
      const { first, weights } = table.at(index) as (typeof table)[number];
      const out = (horizontal ? line * width + index : index * width + line) * 4;
      for (let k = 0; k < weights.length; k += 1) {
        const at = first + k;
        const from = (horizontal ? line * source.width + at : at * source.width + line) * 4;
        for (let channel = 0; channel < 4; channel += 1) {
          data[out + channel] += source.data[from + channel] * weights[k | 0];
        }
      }
    }
  }
  return { width, height, data };
}

export function resize(source: FloatPicture, width: number, height: number): FloatPicture {
  if (width === source.width && height === source.height) return source;
  return resizeAxis(resizeAxis(source, width, true), height, false);
}
