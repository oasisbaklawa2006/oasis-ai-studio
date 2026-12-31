// Runs the outline model in the browser. The model and its runtime are served by this app, so the
// photo never leaves the device.
import * as ort from "onnxruntime-web/wasm";
import { MODEL_SIDE, type Segment } from "./cutout";

const MODEL_URL = "/models/silueta.onnx";

export const segment: Segment = async (input) => {
  // Threads need cross-origin isolation, which this site does not turn on.
  ort.env.wasm.numThreads = 1;
  const session = await ort.InferenceSession.create(MODEL_URL);
  const feed = new ort.Tensor("float32", input, [1, 3, MODEL_SIDE, MODEL_SIDE]);
  const answer = await session.run({ [session.inputNames[0]]: feed });
  const values = answer[session.outputNames[0]].data as Float32Array;
  let low = Infinity;
  let high = -Infinity;
  for (const value of values) {
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  return values.map((value) => (value - low) / Math.max(1e-6, high - low));
};
