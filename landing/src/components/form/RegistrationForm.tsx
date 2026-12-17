import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type { FieldCopy, SuccessCopy } from '@/i18n/types'
import { useI18n } from '@/i18n/useI18n'
import { LIMITS, validateEmail, validateOptionalUrl, validateText, type FieldError } from '@/lib/forms'
import { submitRegistration } from '@/lib/registration'
import { ROUTE } from '@/lib/routes'
import { postJson, uploadProof, type SubmitResult } from '@/lib/submit'
import { formatProofSize, PROOF_ACCEPT, validateProofFile, type UploadResult } from '@/lib/upload'
import { buttonGhost, buttonPrimary, cx } from '@/lib/ui'
import { useCurrentYear } from '@/lib/year'
import { CheckboxField, FileField, Honeypot, SelectField, TextField } from './Field'
import { ErrorSummary, StatusBox } from './FormNotices'

type FieldKey = 'nama' | 'email' | 'institusi' | 'tahun' | 'berkas' | 'bukti' | 'consent'
type Errors = Partial<Record<FieldKey, string>>

interface RegistrationFormProps {
  /** Awalan id elemen (unik per halaman). */
  idPrefix: string
  /** Path di bawah /api/public/, mis. "registrations" atau "activities/{id}/register". */
  endpoint: string
  /** member = pendaftaran anggota (institusi wajib, tahun, tautan bukti); participant = peserta kegiatan. */
  kind: 'member' | 'participant'
  fields: { nama: FieldCopy; email: FieldCopy; institusi: FieldCopy; tahun?: FieldCopy; berkas?: FieldCopy; bukti?: FieldCopy }
  submitLabel: string
  success: SuccessCopy
}

/**
 * Formulir pendaftaran (anggota atau peserta kegiatan). Aturan:
 * - validasi di klien dengan pesan spesifik per kolom (aria-live) + ringkasan galat yang menerima fokus;
 * - tombol kirim nonaktif selama mengirim, timeout 8 detik (lib/submit.ts);
 * - sukses HANYA bila server menjawab 2xx + { ok: true }. API tidak ada / tak terjangkau → kotak "belum aktif";
 *   TIDAK PERNAH sukses palsu, juga bila kolom jebakan bot (honeypot) terisi: nilainya ikut dikirim sebagai
 *   `alamat_web` dan server yang memutuskan (lib/registration.ts);
 * - isian tidak disimpan di localStorage dan tidak dicatat ke konsol;
 * - R16 (anggota): berkas bukti bayar opsional diunggah DULU (POST /api/public/uploads) lalu pendaftaran dikirim dengan
 *   `bukti_bayar_id`. Unggah gagal → pendaftaran TIDAK dikirim; kotak galat menawarkan pilih berkas lain, memakai tautan,
 *   atau "Kirim tanpa berkas". Id unggahan dipakai ulang untuk berkas yang sama bila pendaftaran perlu dikirim ulang.
 */
export function RegistrationForm({ idPrefix, endpoint, kind, fields, submitLabel, success }: RegistrationFormProps) {
  const { t, lang } = useI18n()
  const f = t.form
  const member = kind === 'member'
  const year = useCurrentYear()
  const yearOptions = useMemo(() => [String(year), String(year + 1)], [year])

  const [nama, setNama] = useState('')
  const [email, setEmail] = useState('')
  const [institusi, setInstitusi] = useState('')
  const [tahunRaw, setTahun] = useState(yearOptions[0])
  const [bukti, setBukti] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [fileKey, setFileKey] = useState(0)
  const [uploaded, setUploaded] = useState<{ file: File; id: string } | null>(null)
  const [uploadNotice, setUploadNotice] = useState<Exclude<UploadResult, { status: 'ok' }> | null>(null)
  const [phase, setPhase] = useState<'idle' | 'upload' | 'send'>('idle')
  const [consent, setConsent] = useState(false)
  const [honey, setHoney] = useState('')

  const [errors, setErrors] = useState<Errors>({})
  const [sending, setSending] = useState(false)
  const [done, setDone] = useState(false)
  const [notice, setNotice] = useState<Exclude<SubmitResult, { status: 'ok' }> | null>(null)
  const withFile = member && Boolean(fields.berkas)

  const summaryRef = useRef<HTMLDivElement>(null)
  const noticeRef = useRef<HTMLDivElement>(null)
  const successRef = useRef<HTMLDivElement>(null)
  const [summaryTick, setSummaryTick] = useState(0)
  const [noticeTick, setNoticeTick] = useState(0)

  // Fokus dipindah setelah render: ke ringkasan galat, ke kotak galat kirim, atau ke pesan sukses.
  useEffect(() => {
    if (summaryTick) summaryRef.current?.focus()
  }, [summaryTick])
  useEffect(() => {
    if (noticeTick) noticeRef.current?.focus()
  }, [noticeTick])
  useEffect(() => {
    if (done) successRef.current?.focus()
  }, [done])

  const tahun = yearOptions.includes(tahunRaw) ? tahunRaw : yearOptions[0]
  const id = (name: string) => `${idPrefix}-${name}`

  const describe = (error: FieldError, label: string): string => {
    switch (error.code) {
      case 'required':
        return f.required(label)
      case 'tooShort':
        return f.tooShort(label, error.min)
      case 'tooLong':
        return f.tooLong(label, error.max)
      case 'email':
        return f.invalidEmail
      case 'url':
        return f.invalidUrl(label)
    }
  }

  const validate = (): Errors => {
    const next: Errors = {}
    const check = (key: FieldKey, error: FieldError | null, label: string) => {
      if (error) next[key] = describe(error, label)
    }
    check('nama', validateText(nama, LIMITS.nama.min, LIMITS.nama.max, true), fields.nama.label)
    check('email', validateEmail(email), fields.email.label)
    check('institusi', validateText(institusi, LIMITS.institusi.min, LIMITS.institusi.max, member), fields.institusi.label)
    if (withFile && file) {
      const problem = validateProofFile(file)
      if (problem) next.berkas = problem === 'tooLarge' ? f.upload.tooLarge : problem === 'type' ? f.upload.badType : f.upload.empty
    }
    if (member && fields.bukti) check('bukti', validateOptionalUrl(bukti), fields.bukti.label)
    if (!consent) next.consent = f.consentRequired
    return next
  }

  const changeFile = (next: File | null) => {
    setFile(next)
    setUploadNotice(null)
    setErrors((e) => ({ ...e, berkas: undefined }))
  }

  /** `skipFile`: tombol "Kirim tanpa berkas" setelah unggah gagal — buang pilihan berkas lalu kirim. */
  const send = async (skipFile: boolean) => {
    if (sending) return
    setNotice(null)
    setUploadNotice(null)
    const chosen = skipFile ? null : file
    if (skipFile) {
      setFile(null)
      setFileKey((n) => n + 1)
    }
    const found = validate()
    if (skipFile) delete found.berkas
    setErrors(found)
    if (Object.keys(found).length > 0) {
      setSummaryTick((n) => n + 1)
      return
    }
    setSending(true)
    let buktiId: string | undefined
    if (withFile && chosen) {
      if (uploaded && uploaded.file === chosen) buktiId = uploaded.id
      else {
        setPhase('upload')
        const up = await uploadProof(chosen)
        if (up.status !== 'ok') {
          setPhase('idle')
          setSending(false)
          setUploadNotice(up)
          setNoticeTick((n) => n + 1)
          return
        }
        setUploaded({ file: chosen, id: up.id })
        buktiId = up.id
      }
    }
    setPhase('send')
    const result = await submitRegistration(postJson, endpoint, kind, {
      nama,
      email,
      institusi,
      tahun,
      bukti: member && fields.bukti ? bukti : '',
      buktiId,
      honeypot: honey,
    })
    setPhase('idle')
    setSending(false)
    // Server tidak mengenali id unggahan (kedaluwarsa/terpakai): unggah ulang pada kiriman berikutnya.
    if (result.status === 'rejected' && /bukti/i.test(result.message)) setUploaded(null)
    if (result.status === 'ok') {
      // Hapus isian dari memori; tampilan sukses menggantikan formulir.
      setNama('')
      setEmail('')
      setInstitusi('')
      setBukti('')
      setFile(null)
      setUploaded(null)
      setDone(true)
      return
    }
    setNotice(result)
    setNoticeTick((n) => n + 1)
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    void send(false)
  }

  if (done) {
    return (
      <StatusBox ref={successRef} tone="success" title={success.title}>
        <p className="m-0">{success.body}</p>
      </StatusBox>
    )
  }

  const summary = (['nama', 'email', 'institusi', 'berkas', 'bukti', 'consent'] as const)
    .filter((key) => errors[key])
    .map((key) => ({ id: id(key), message: errors[key] as string }))

  return (
    <form onSubmit={onSubmit} noValidate className="js-only relative grid gap-5" aria-busy={sending}>
      <p className="m-0 text-[0.92rem] text-muted">{f.requiredLegend}</p>
      <ErrorSummary ref={summaryRef} title={f.errorSummary(summary.length)} items={summary} />

      <TextField
        id={id('nama')}
        name="nama"
        label={fields.nama.label}
        hint={fields.nama.hint}
        value={nama}
        onChange={setNama}
        autoComplete="name"
        maxLength={LIMITS.nama.max + 50}
        required
        error={errors.nama}
      />
      <TextField
        id={id('email')}
        name="email"
        type="email"
        inputMode="email"
        label={fields.email.label}
        hint={fields.email.hint}
        value={email}
        onChange={setEmail}
        autoComplete="email"
        maxLength={LIMITS.email.max + 20}
        required
        error={errors.email}
      />
      <TextField
        id={id('institusi')}
        name="institusi"
        label={fields.institusi.label}
        hint={fields.institusi.hint}
        value={institusi}
        onChange={setInstitusi}
        autoComplete="organization"
        maxLength={LIMITS.institusi.max + 50}
        required={member}
        optionalText={member ? undefined : f.optional}
        error={errors.institusi}
      />
      {member && fields.tahun && (
        <SelectField
          id={id('tahun')}
          name="tahun_daftar"
          label={fields.tahun.label}
          hint={fields.tahun.hint}
          value={tahun}
          onChange={setTahun}
          options={yearOptions.map((value) => ({ value, label: value }))}
          required
        />
      )}
      {withFile && fields.berkas && (
        <FileField
          key={fileKey}
          id={id('berkas')}
          name="bukti_berkas"
          label={fields.berkas.label}
          hint={fields.berkas.hint}
          accept={PROOF_ACCEPT}
          file={file}
          onChange={changeFile}
          selectedText={file ? f.upload.selected(file.name, formatProofSize(file.size, lang)) : undefined}
          removeLabel={f.upload.remove}
          optionalText={f.optional}
          error={errors.berkas}
          disabled={sending}
        />
      )}
      {member && fields.bukti && (
        <TextField
          id={id('bukti')}
          name="bukti_bayar"
          type="url"
          inputMode="url"
          label={fields.bukti.label}
          hint={fields.bukti.hint}
          placeholder={fields.bukti.placeholder}
          value={bukti}
          onChange={setBukti}
          autoComplete="off"
          maxLength={LIMITS.bukti.max + 100}
          optionalText={f.optional}
          error={errors.bukti}
        />
      )}
      <CheckboxField id={id('consent')} name="persetujuan" checked={consent} onChange={setConsent} error={errors.consent}>
        {f.consent.before}
        <a href={ROUTE.privasi} target="_blank" rel="noopener noreferrer" className="text-accent underline">
          {f.consent.link}
          <span className="sr-only"> ({t.common.newTab})</span>
        </a>
        {f.consent.after}
      </CheckboxField>
      <Honeypot id={id('q7x2k')} value={honey} onChange={setHoney} />

      {uploadNotice && (
        <StatusBox ref={noticeRef} tone="error" title={f.upload.failedTitle}>
          <p className="m-0">
            {uploadNotice.status === 'tooLarge' && f.upload.tooLarge}
            {uploadNotice.status === 'type' && f.upload.badType}
            {uploadNotice.status === 'rejected' && (uploadNotice.message ? f.upload.rejected(uploadNotice.message) : f.upload.error)}
            {uploadNotice.status === 'rate' && f.upload.rate}
            {uploadNotice.status === 'disabled' && f.upload.disabled}
            {uploadNotice.status === 'error' && f.upload.error}
            {uploadNotice.status === 'unavailable' && f.upload.unavailable}
          </p>
          <p className="m-0">{f.upload.choices}</p>
          <p className="m-0">
            <button type="button" onClick={() => void send(true)} className={cx(buttonGhost, 'cursor-pointer')}>
              {f.upload.sendWithout}
            </button>
          </p>
        </StatusBox>
      )}

      {notice && (
        <StatusBox
          ref={noticeRef}
          tone="error"
          title={notice.status === 'unavailable' ? f.unavailable.title : f.serverError.title}
        >
          <p className="m-0">
            {notice.status === 'unavailable' && f.unavailable.body}
            {notice.status === 'error' && f.serverError.body}
            {notice.status === 'conflict' && f.conflict}
            {notice.status === 'rate' && f.rateLimited}
            {notice.status === 'rejected' && (notice.message ? f.rejected(notice.message) : f.serverError.body)}
          </p>
          {notice.status === 'unavailable' && (
            <p className="m-0">
              <a href={ROUTE.kontak} className={cx(buttonGhost, 'no-underline')}>
                {f.unavailable.cta}
              </a>
            </p>
          )}
        </StatusBox>
      )}

      <div>
        <button type="submit" disabled={sending} className={cx(buttonPrimary, 'cursor-pointer disabled:cursor-wait disabled:opacity-70')}>
          {sending ? (phase === 'upload' ? f.upload.uploading : f.sending) : submitLabel}
        </button>
      </div>
    </form>
  )
}
