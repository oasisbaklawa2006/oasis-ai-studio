// Rendering takes several seconds, so it runs off the screen's thread.
import type { Picture } from "./background";
import { downscale, renderHero } from "./renderHero";

export const COPY_SIZES = [1600, 800, 400] as const;

export type HeroJob = { photo: Picture; cutout: Picture };
export type HeroAnswer = { ok: true; pictures: Picture[] } | { ok: false; problem: string };

self.onmessage = (event: MessageEvent<HeroJob>) => {
  const result = renderHero(event.data.photo, event.data.cutout);
  const answer: HeroAnswer =
    result.ok === false
      ? { ok: false, problem: result.problem }
      : {
          ok: true,
          pictures: [result.image, ...COPY_SIZES.map((s) => downscale(result.image, s))],
        };
  self.postMessage(answer);
};
