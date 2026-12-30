// Rendering takes several seconds, so it runs off the screen's thread.
import type { Picture } from "./background";
import { makeCutout } from "./cutout";
import { downscale, renderHero } from "./renderHero";
import { segment } from "./segment";

export const COPY_SIZES = [1600, 800, 400] as const;

export type HeroJob = { photo: Picture; cutout: Picture | null };
export type HeroAnswer = { ok: true; pictures: Picture[] } | { ok: false; problem: string };

async function make({ photo, cutout }: HeroJob): Promise<HeroAnswer> {
  const found = cutout ? { ok: true as const, cutout } : await makeCutout(photo, segment);
  if (found.ok === false) return { ok: false, problem: found.problem };
  const result = renderHero(photo, found.cutout);
  if (result.ok === false) return { ok: false, problem: result.problem };
  const pictures = [result.image, ...COPY_SIZES.map((s) => downscale(result.image, s))];
  return { ok: true, pictures };
}

self.onmessage = (event: MessageEvent<HeroJob>) => {
  make(event.data).then(
    (answer) => {
      self.postMessage(answer);
    },
    () => {
      const problem = "The outline could not be found on this device. Add your own cut-out.";
      self.postMessage({ ok: false, problem } satisfies HeroAnswer);
    },
  );
};
