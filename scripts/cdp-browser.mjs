/**
 * Helper browser headless lewat Chrome DevTools Protocol (tanpa dependency: WebSocket bawaan Node + Chrome/Edge
 * yang sudah terpasang). Dipakai scripts/e2e-admin.mjs (R7) dan scripts/e2e-admin-content.mjs (R8).
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

export function findBrowser() {
  const candidates = [
    process.env.BROWSER_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean)
  return candidates.find((p) => existsSync(p)) ?? null
}

export async function launch(browserPath) {
  const profile = mkdtempSync(path.join(tmpdir(), 'inapr-e2e-'))
  const proc = spawn(
    browserPath,
    ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  )
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = ''
    const timer = setTimeout(() => reject(new Error('browser tidak membuka DevTools')), 20_000)
    proc.stderr.on('data', (d) => {
      buf += d.toString()
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf)
      if (m) {
        clearTimeout(timer)
        resolve(m[1])
      }
    })
    proc.on('exit', () => reject(new Error('browser keluar')))
  })
  const ws = new WebSocket(wsUrl)
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true })
    ws.addEventListener('error', reject, { once: true })
  })
  let id = 0
  const pending = new Map()
  // URL permintaan jaringan halaman (Network.requestWillBeSent), untuk memeriksa panggilan API (R9 e2e).
  const requests = []
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : ev.data.toString())
    if (msg.method === 'Network.requestWillBeSent' && msg.params?.request?.url) {
      if (requests.length < 5000) requests.push({ id: msg.params.requestId, url: msg.params.request.url, method: msg.params.request.method })
      return
    }
    // Status + asal respons (cache disk browser atau jaringan), untuk diagnosis data basi.
    if (msg.method === 'Network.responseReceived' && msg.params?.response) {
      const r = requests.find((q) => q.id === msg.params.requestId && q.status === undefined)
      if (r) {
        r.status = msg.params.response.status
        r.fromCache = Boolean(msg.params.response.fromDiskCache || msg.params.response.fromPrefetchCache)
      }
      return
    }
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id)
      pending.delete(msg.id)
      if (msg.error) reject(new Error(msg.error.message))
      else resolve(msg.result)
    }
  })
  // Setiap perintah CDP punya batas waktu, agar tes tidak bisa menunggu selamanya bila browser tidak menjawab.
  const SEND_TIMEOUT_MS = 20_000
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const msgId = ++id
      const timer = setTimeout(() => {
        pending.delete(msgId)
        reject(new Error(`CDP ${method}: batas waktu ${SEND_TIMEOUT_MS} ms`))
      }, SEND_TIMEOUT_MS)
      pending.set(msgId, {
        resolve: (v) => (clearTimeout(timer), resolve(v)),
        reject: (e) => (clearTimeout(timer), reject(e)),
      })
      ws.send(JSON.stringify({ id: msgId, method, params, ...(sessionId ? { sessionId } : {}) }))
    })
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
  await send('Page.enable', {}, sessionId)
  await send('Runtime.enable', {}, sessionId)
  await send('Network.enable', {}, sessionId)
  const page = {
    /** Perintah CDP mentah untuk sesi halaman ini (mis. Emulation.setEmulatedMedia). */
    cdp: (method, params = {}) => send(method, params, sessionId),
    /** Permintaan jaringan sejak awal / sejak clearRequests(). */
    requests: () => [...requests],
    clearRequests: () => {
      requests.length = 0
    },
    goto: async (url) => {
      await send('Page.navigate', { url }, sessionId)
      await page.waitFor('document.readyState === "complete"')
    },
    eval: async (expression) => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId)
      if (r.exceptionDetails) throw new Error('evaluasi gagal')
      return r.result.value
    },
    waitFor: async (expression, timeoutMs = 15_000) => {
      const end = Date.now() + timeoutMs
      while (Date.now() < end) {
        try {
          if (await page.eval(`Boolean(${expression})`)) return true
        } catch {
          // halaman sedang berpindah
        }
        await new Promise((r) => setTimeout(r, 150))
      }
      return false
    },
    /** Set checkbox (selector) ke `on` (true/false). */
    check: (selector, on = true) =>
      page.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.checked = ${on ? 'true' : 'false'}; return true })()`),
    /**
     * Klik tombol pertama yang teksnya persis `label`, SETELAH React meng-hydrate tombol itu.
     * HTML hasil render server sudah memuat tombol sebelum handler onClick terpasang; klik pada saat itu diabaikan
     * (penyebab kegagalan acak "Setujui"/"Keluar" di e2e). Tanda hydration: properti `__reactProps$…` di elemen DOM.
     */
    clickButton: async (label, timeoutMs = 10_000) => {
      const find = `[...document.querySelectorAll('button')].find((x) => x.textContent.trim() === ${JSON.stringify(label)} && !x.disabled)`
      await page.waitFor(`(() => { const b = ${find}; return !!b && Object.keys(b).some((k) => k.startsWith('__reactProps')) })()`, timeoutMs)
      return page.eval(`(() => { const b = ${find}; if (!b) return false; b.click(); return true })()`)
    },
    /**
     * Isi input/select/textarea. Memakai setter `value` bawaan prototipe agar input TERKONTROL React (formulir landing)
     * ikut menerima perubahan (menulis `el.value` langsung diabaikan pelacak nilai React), lalu memicu input + change.
     */
    fill: (selector, value) =>
      page.eval(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false
        const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)})
        el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
        return true })()`),
    text: () => page.eval('document.body ? document.body.innerText : ""'),
  }
  const close = async () => {
    try {
      await send('Browser.close')
    } catch {
      proc.kill()
    }
    ws.close()
    await new Promise((r) => setTimeout(r, 500))
    if (proc.exitCode === null) proc.kill() // sisa proses browser tidak boleh menahan Node
    try {
      rmSync(profile, { recursive: true, force: true })
    } catch {
      // profil sementara dibiarkan bila masih terkunci
    }
  }
  /** Hentikan paksa (dipakai pengaman batas waktu). */
  const kill = () => {
    try {
      proc.kill()
    } catch {
      // sudah berhenti
    }
  }
  return { page, close, kill }
}

export async function loginViaForm(page, BASE, email, password) {
  await page.goto(`${BASE}/admin/login`)
  await page.waitFor('document.querySelector("#login-email")')
  await page.fill('#login-email', email)
  await page.fill('#login-password', password)
  await page.clickButton('Masuk')
}
