/**
 * Cloudflare Worker — HamQSL CORS Proxy
 *
 * Fetches https://www.hamqsl.com/solarxml.php and adds CORS headers
 * so the dashboard can fetch it from any origin without a third-party proxy.
 * Cache-Control: no-store ensures always-fresh data.
 *
 * Every response — including errors — carries the CORS header, so the browser
 * shows the real error instead of a misleading CORS failure.
 */

const UPSTREAM = 'https://www.hamqsl.com/solarxml.php'
const UPSTREAM_TIMEOUT = 8000 // ms — below the dashboard's 10 s client timeout

const CORS = { 'Access-Control-Allow-Origin': '*' }

function errorResponse(status, message) {
  return new Response(message, {
    status,
    headers: { ...CORS, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}

export default {
  async fetch(request) {
    // Handle CORS preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          ...CORS,
          'Access-Control-Allow-Methods': 'GET',
          'Access-Control-Max-Age': '86400',
        },
      })
    }

    let response
    try {
      response = await fetch(UPSTREAM, {
        headers: { 'Cache-Control': 'no-cache' },
        cf: { cacheEverything: false },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT),
      })
    } catch (err) {
      const timedOut = err?.name === 'TimeoutError'
      return errorResponse(
        timedOut ? 504 : 502,
        timedOut ? 'HamQSL upstream timeout' : `HamQSL upstream unreachable: ${err?.message ?? err}`,
      )
    }

    if (!response.ok) {
      return errorResponse(502, `HamQSL upstream HTTP ${response.status}`)
    }

    return new Response(await response.text(), {
      status: 200,
      headers: {
        ...CORS,
        'Content-Type': 'text/xml; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    })
  },
}
