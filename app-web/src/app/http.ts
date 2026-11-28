import { createHttpClient } from "@ximatai/muyun-web-app";

export function createAppHttpClient(
  options: Parameters<typeof createHttpClient>[0] = {},
) {
  return createHttpClient({ ...options, baseUrl: "/api" });
}
