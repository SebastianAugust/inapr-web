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
      if (requests.length < 5000) requests.push({ url: msg.params.request.url, method: msg.params.request.method })
      return
    }
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id)
      pending.delete(msg.id)
      if (msg.error) reject(new Error(msg.error.message))
      else resolve(msg.result)
    }
  })
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const msgId = ++id
      pending.set(msgId, { resolve, reject })
      ws.send(JSON.stringify({ id: msgId, method, params, ...(sessionId ? { sessionId } : {}) }))
    })
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
  await send('Page.enable', {}, sessionId)
  await send('Runtime.enable', {}, sessionId)
  await send('Network.enable', {}, sessionId)
  const page = {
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
    /** Klik tombol pertama yang teksnya persis `label`. */
    clickButton: (label) =>
      page.eval(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === ${JSON.stringify(label)} && !x.disabled); if (!b) return false; b.click(); return true })()`),
    fill: (selector, value) =>
      page.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event('input', { bubbles: true })); return true })()`),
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
    try {
      rmSync(profile, { recursive: true, force: true })
    } catch {
      // profil sementara dibiarkan bila masih terkunci
    }
  }
  return { page, close }
}

export async function loginViaForm(page, BASE, email, password) {
  await page.goto(`${BASE}/admin/login`)
  await page.waitFor('document.querySelector("#login-email")')
  await page.fill('#login-email', email)
  await page.fill('#login-password', password)
  await page.clickButton('Masuk')
}
