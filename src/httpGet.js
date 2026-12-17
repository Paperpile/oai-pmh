const http = require('http')
const https = require('https')

const maxRedirects = 10

// Encodes everything but unreserved characters, like the "request" package
// did before. Providers get the resumption token back exactly as before.
const encode = (value) =>
  encodeURIComponent(value).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)

const addQuery = (url, qs = {}) => {
  const query = Object.keys(qs)
    .filter((key) => qs[key] !== undefined)
    .map((key) => `${encode(key)}=${encode(qs[key])}`)
    .join('&')
  if (!query) return url
  return `${url}${url.includes('?') ? '&' : '?'}${query}`
}

const getUrl = (url, headers, redirects) => new Promise((resolve, reject) => {
  const client = url.startsWith('https:') ? https : http
  const req = client.get(url, { headers }, (res) => {
    const { location } = res.headers
    if (res.statusCode >= 300 && res.statusCode < 400 && location) {
      res.resume()
      if (redirects >= maxRedirects) {
        reject(new Error(`More than ${maxRedirects} redirects, stopped at ${url}`))
        return
      }
      resolve(getUrl(new URL(location, url).href, headers, redirects + 1))
      return
    }

    let body = ''
    res.setEncoding('utf8')
    res.on('data', (chunk) => { body += chunk })
    res.on('end', () => resolve({ statusCode: res.statusCode, headers: res.headers, body }))
    res.on('error', reject)
  })
  // No timeout on purpose: some providers need minutes for a page.
  req.on('error', reject)
})

// GET request that follows redirects and resolves with status code, headers
// and the body as string. A failed connection rejects with the error of the
// socket, so that callers can check its code (e.g. ECONNRESET).
const httpGet = ({ url, qs, headers }) => getUrl(addQuery(url, qs), headers, 0)

module.exports = {
  httpGet
}
