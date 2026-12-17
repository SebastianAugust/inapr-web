/**
 * Server SMTP TIRUAN untuk tes (R15): hanya mendengar di 127.0.0.1, menangkap email di memori, tidak meneruskan apa pun.
 * Mendukung EHLO/HELO, AUTH PLAIN/LOGIN (selalu diterima), MAIL FROM, RCPT TO, DATA, RSET, NOOP, QUIT. Tanpa STARTTLS.
 *
 *   const smtp = await startFakeSmtp()            // port acak
 *   const smtp = await startFakeSmtp({ port })    // port tertentu (mis. untuk "menghidupkan lagi" setelah close)
 *   smtp.messages -> [{ mailFrom, rcptTo, raw, headers, text }]
 *   await smtp.waitFor((m) => m.rcptTo.includes(alamat), 5000)
 *   await smtp.close()
 */
import net from 'node:net'

function decodeQp(s) {
  return Buffer.from(
    s.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))),
    'latin1',
  ).toString('utf8')
}

/** Header (huruf kecil) -> daftar nilai; baris lipat digabung. */
export function parseHeaders(block) {
  const out = {}
  const unfolded = block.replace(/\r?\n[ \t]+/g, ' ')
  for (const line of unfolded.split(/\r?\n/)) {
    const i = line.indexOf(':')
    if (i <= 0) continue
    const k = line.slice(0, i).trim().toLowerCase()
    ;(out[k] ||= []).push(line.slice(i + 1).trim())
  }
  return out
}

function splitHead(raw) {
  const i = raw.search(/\r?\n\r?\n/)
  if (i < 0) return { head: raw, body: '' }
  const m = /\r?\n\r?\n/.exec(raw.slice(i))
  return { head: raw.slice(0, i), body: raw.slice(i + m[0].length) }
}

/** Teks terbaca dari semua bagian MIME (QP/base64 didekode). Cukup untuk asersi tes. */
export function decodeBody(raw) {
  const { head, body } = splitHead(raw)
  const h = parseHeaders(head)
  const ct = (h['content-type'] || [''])[0]
  const b = /boundary="?([^";]+)"?/i.exec(ct)
  if (b) {
    return body
      .split(`--${b[1]}`)
      .slice(1)
      .filter((p) => !p.startsWith('--'))
      .map((p) => decodeBody(p.replace(/^\r?\n/, '')))
      .join('\n')
  }
  const enc = ((h['content-transfer-encoding'] || [''])[0] || '').toLowerCase()
  if (enc === 'quoted-printable') return decodeQp(body)
  if (enc === 'base64') return Buffer.from(body.replace(/\s+/g, ''), 'base64').toString('utf8')
  return body
}

export function startFakeSmtp({ port = 0 } = {}) {
  const messages = []
  const sockets = new Set()
  const server = net.createServer((socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
    socket.on('error', () => {})
    let buf = Buffer.alloc(0)
    let inData = false
    let authStep = 0
    let cur = { mailFrom: '', rcptTo: [] }
    const send = (line) => socket.write(`${line}\r\n`)
    send('220 fake-smtp.test ESMTP siap')
    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk])
      for (;;) {
        if (inData) {
          const s = buf.toString('latin1')
          const end = s.indexOf('\r\n.\r\n')
          const startEnd = s.startsWith('.\r\n') ? 0 : -1
          if (end < 0 && startEnd < 0) return
          const cut = startEnd === 0 ? 0 : end
          const rawBuf = buf.subarray(0, cut)
          buf = buf.subarray(cut + (startEnd === 0 ? 3 : 5))
          inData = false
          const raw = rawBuf.toString('utf8').replace(/^\.\./gm, '.')
          const { head } = splitHead(raw)
          messages.push({ ...cur, raw, headers: parseHeaders(head), text: decodeBody(raw) })
          cur = { mailFrom: '', rcptTo: [] }
          send('250 OK: diterima')
          continue
        }
        const nl = buf.indexOf('\r\n')
        if (nl < 0) return
        const line = buf.subarray(0, nl).toString('utf8')
        buf = buf.subarray(nl + 2)
        if (authStep > 0) {
          authStep = authStep === 1 ? 2 : 0
          send(authStep === 2 ? '334 UGFzc3dvcmQ6' : '235 2.7.0 OK')
          continue
        }
        const cmd = line.slice(0, 4).toUpperCase()
        if (cmd === 'EHLO') send('250-fake-smtp.test\r\n250-AUTH PLAIN LOGIN\r\n250-8BITMIME\r\n250-SMTPUTF8\r\n250 OK')
        else if (cmd === 'HELO') send('250 fake-smtp.test')
        else if (cmd === 'AUTH') {
          if (/^AUTH LOGIN/i.test(line)) {
            authStep = 1
            send('334 VXNlcm5hbWU6')
          } else send('235 2.7.0 OK')
        } else if (cmd === 'MAIL') {
          cur.mailFrom = (/<([^>]*)>/.exec(line) || [])[1] || ''
          send('250 OK')
        } else if (cmd === 'RCPT') {
          cur.rcptTo.push((/<([^>]*)>/.exec(line) || [])[1] || '')
          send('250 OK')
        } else if (cmd === 'DATA') {
          inData = true
          send('354 Akhiri dengan <CRLF>.<CRLF>')
        } else if (cmd === 'RSET') {
          cur = { mailFrom: '', rcptTo: [] }
          send('250 OK')
        } else if (cmd === 'NOOP') send('250 OK')
        else if (cmd === 'QUIT') {
          send('221 Sampai jumpa')
          socket.end()
        } else send('502 Perintah tidak dikenal')
      }
    })
  })
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => {
      const addr = server.address()
      resolve({
        port: typeof addr === 'object' && addr ? addr.port : port,
        messages,
        async waitFor(pred, timeoutMs = 5000) {
          const end = Date.now() + timeoutMs
          for (;;) {
            const m = messages.find(pred)
            if (m) return m
            if (Date.now() > end) return null
            await new Promise((r) => setTimeout(r, 50))
          }
        },
        close() {
          for (const s of sockets) s.destroy()
          return new Promise((r) => server.close(() => r()))
        },
      })
    })
  })
}
