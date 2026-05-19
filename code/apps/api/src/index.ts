import { createServer } from "node:http";
import { loadConfig } from "./config.ts";
import { log } from "./logger.ts";
import { localRuntimeStateStore } from "./runtime/local-state.ts";
import { routeRequest } from "./routes.ts";
import { bindRequestContext } from "./telemetry.ts";

const config = loadConfig();
localRuntimeStateStore.load();

const server = createServer((request, response) => {
  const requestContext = bindRequestContext(request, response);
  routeRequest(config, request, response).catch((error) => {
    log("error", "unhandled api error", {
      requestId: requestContext.requestId,
      method: requestContext.method,
      path: requestContext.path,
      error: error instanceof Error ? error.message : String(error)
    });
    response.writeHead(500, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({
      error: {
        code: "INTERNAL_ERROR",
        message: "Unexpected server error"
      }
    }));
  }).finally(() => {
    if (localRuntimeStateStore.shouldCheckpoint(request.method)) localRuntimeStateStore.save();
  });
});

server.listen(config.port, config.host, () => {
  log("info", "api started", {
    host: config.host,
    port: config.port,
    env: config.env
  });
});

process.on("SIGTERM", () => {
  log("info", "api stopping");
  localRuntimeStateStore.save();
  server.close(() => process.exit(0));
});
