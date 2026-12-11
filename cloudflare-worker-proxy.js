// ToolPix executor proxy (Cloudflare Worker).
//
// Why this exists: the live ToolPix site runs on a PythonAnywhere FREE plan,
// whose outbound proxy only allows hosts on PythonAnywhere's allowlist.
// executor-docker.onrender.com (and executor.uthakkan.in) are NOT on it, so
// the live site cannot reach the executor at all (proxy answers 403).
// *.workers.dev IS on the allowlist, so this Worker bridges the gap:
//   PythonAnywhere -> this Worker (allowed) -> executor on Render.
//
// The ToolPix Flask backend calls exactly ONE executor endpoint:
//   POST {EXECUTOR_API_URL}  (full URL incl. /api/v1/execute)
// with a Piston-style JSON body and X-API-Key / Authorization headers.
// Interactive sessions go through the same endpoint (the Flask backend
// re-runs the program with accumulated stdin per input). No websockets,
// no streaming, no other executor endpoints are used server-side.
// This Worker therefore just forwards the request as-is and streams the
// upstream response straight back. Auth stays enforced by the executor
// itself (the key headers are forwarded untouched), so the Worker adds no
// new attack surface: without a valid executor key, calls get the
// executor's own 401, same as calling the executor directly.
//
// Deploy: Cloudflare dashboard -> Workers & Pages -> Create Worker, paste
// this file, Deploy. Then set EXECUTOR_API_URL on PythonAnywhere to:
//   https://<worker-name>.<your-subdomain>.workers.dev/api/v1/execute
// and reload the web app. No ToolPix code change needed.

const UPSTREAM = "https://executor-docker.onrender.com";

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const upstreamUrl = UPSTREAM + url.pathname + url.search;

    const init = {
      method: request.method,
      headers: request.headers,
      redirect: "manual",
    };
    if (request.method !== "GET" && request.method !== "HEAD") {
      init.body = request.body;
    }

    let upstream;
    try {
      upstream = await fetch(upstreamUrl, init);
    } catch (err) {
      return new Response(
        JSON.stringify({
          success: false,
          error:
            "Executor proxy: upstream unreachable: " +
            (err && err.message ? err.message : String(err)),
        }),
        { status: 502, headers: { "content-type": "application/json" } }
      );
    }

    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: upstream.headers,
    });
  },
};
