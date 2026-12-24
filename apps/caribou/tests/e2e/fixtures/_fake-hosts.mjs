// For the files a spec loads into its test server with `node --import`.
// `fakeHosts({ 'example.social': (url) => Response })` answers the server's
// own requests to those hosts from this process, so they never reach the
// network. The server checks addresses and connects by itself
// (`server/lib/ssrf-guard.ts`), and the app has no switch for that: this
// replaces Node's DNS and HTTPS under it, for these hosts only. Test-only:
// nothing in the app loads this file.
import dns from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import { syncBuiltinESMExports } from 'node:module'

export async function fakeHosts(hosts) {
  const server = http.createServer(async (req, res) => {
    const answer = await hosts[req.headers.host](new URL(req.url, `https://${req.headers.host}`))
    res.writeHead(answer.status, Object.fromEntries(answer.headers))
    res.end(await answer.text())
  })
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready))
  server.unref()
  const { port } = server.address()

  const { resolve4, resolve6 } = dns.promises.Resolver.prototype
  dns.promises.Resolver.prototype.resolve4 = async function (name, ...rest) {
    return Object.hasOwn(hosts, name) ? ['93.184.215.14'] : resolve4.call(this, name, ...rest)
  }
  dns.promises.Resolver.prototype.resolve6 = async function (name, ...rest) {
    return Object.hasOwn(hosts, name) ? [] : resolve6.call(this, name, ...rest)
  }

  const request = https.request
  https.request = (options, onResponse) => {
    if (!Object.hasOwn(hosts, options.servername ?? '')) return request(options, onResponse)
    const { method, path, headers, signal } = options
    return http.request({ method, path, headers, signal, host: '127.0.0.1', port, agent: false }, onResponse)
  }
  syncBuiltinESMExports()
}
