// Cloudflare Pages Function: same-origin proxy for Cardano Preprod Koios API
// Avoids browser CORS blocks on https://aequitas-protocol.pages.dev/
export async function onRequest(context) {
  const { request, params } = context;

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization, Accept",
      },
    });
  }

  const rawPath = Array.isArray(params.path)
    ? params.path.join("/")
    : params.path || "";
  const reqUrl = new URL(request.url);
  const targetUrl = `https://preprod.koios.rest/api/v1/${rawPath}${reqUrl.search}`;

  const forwardHeaders = new Headers();
  const contentType = request.headers.get("Content-Type");
  if (contentType) forwardHeaders.set("Content-Type", contentType);
  const accept = request.headers.get("Accept");
  if (accept) forwardHeaders.set("Accept", accept);

  const auth = request.headers.get("Authorization");
  if (auth && /^Bearer\s+\S+/.test(auth.trim())) {
    forwardHeaders.set("Authorization", auth.trim());
  }

  const init = {
    method: request.method,
    headers: forwardHeaders,
  };
  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = await request.arrayBuffer();
  }

  const upstream = await fetch(targetUrl, init);
  const respHeaders = new Headers(upstream.headers);
  respHeaders.set("Access-Control-Allow-Origin", "*");

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: respHeaders,
  });
}
