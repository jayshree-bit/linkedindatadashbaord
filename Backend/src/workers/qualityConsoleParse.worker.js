import { parentPort, workerData } from "node:worker_threads";
import { buildQualityConsoleRows } from "../utils/qualityConsoleImport.js";

try {
  const rows = buildQualityConsoleRows(Buffer.from(workerData.buffer));
  parentPort.postMessage({ type: "quality-console-parse-result", rows });
} catch (error) {
  parentPort.postMessage({
    type: "quality-console-parse-result",
    error: {
      message: error.message,
      status: error.status || 400,
    },
  });
}
