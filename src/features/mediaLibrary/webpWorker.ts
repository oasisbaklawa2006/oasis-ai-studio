/**
 * WebP encoding off the main thread. Studio carries its own encoder because Safari and iPhone
 * cannot write WebP from a canvas.
 */
import encode from "@jsquash/webp/encode";

export type WebpJob = { picture: ImageData; lossless: boolean };
export type WebpAnswer = { ok: true; bytes: ArrayBuffer } | { ok: false; problem: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<WebpJob>) => void) | null;
  postMessage(answer: WebpAnswer, transfer?: Transferable[]): void;
};

async function answer({ data }: MessageEvent<WebpJob>) {
  try {
    // exact keeps the colour under transparent pixels, so lossless artwork stays lossless.
    const bytes = await encode(
      data.picture,
      data.lossless ? { lossless: 1, exact: 1 } : { quality: 90, method: 5 },
    );
    scope.postMessage({ ok: true, bytes }, [bytes]);
  } catch (error) {
    scope.postMessage({
      ok: false,
      problem: error instanceof Error ? error.message : "The photo could not be converted.",
    });
  }
}

scope.onmessage = (event) => {
  void answer(event);
};
