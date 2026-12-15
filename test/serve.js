/**
 * Minimal dependency-free static file server for the game's own Playwright
 * smoke test / dev server. Serves the game dir, resolving the engine + three
 * via the editor-written node_modules symlinks (no npm install needed).
 *
 * Usage: `node test/serve.js [port]`  (default port 8133).
 */
import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { join, normalize, extname, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const port = Number(process.argv[2] || process.env.PORT || 8133)
const MIME = {
  '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.html': 'text/html', '.css': 'text/css', '.png': 'image/png',
  '.glb': 'model/gltf-binary', '.fbx': 'application/octet-stream', '.wav': 'audio/wav',
}
const server = http.createServer(async (req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
  const filePath = normalize(join(root, urlPath === '/' ? '/index.html' : urlPath))
  if (!filePath.startsWith(root)) { res.writeHead(403, { 'Content-Type': 'text/plain' }); res.end('forbidden'); return }
  try {
    const data = await readFile(filePath)
    res.writeHead(200, { 'Content-Type': MIME[extname(filePath)] || 'application/octet-stream' })
    res.end(data)
  } catch { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('not found') }
})
server.listen(port, () => { console.log(`serving ${root} on http://127.0.0.1:${port}`) })