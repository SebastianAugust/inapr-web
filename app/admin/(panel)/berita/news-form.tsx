'use client'

import { useActionState, useState } from 'react'
import { IDLE, type ActionState } from '@/lib/admin/action-core'
import { toParagraphs } from '@/lib/admin/format'
import { LIMITS, NEWS_STATUSES } from '@/lib/content-constants'
import { slugify } from '@/lib/normalize'
import { ActionMessage, Field, SelectField, SubmitButton, TextArea } from '../../_components/form-bits'
import { createNewsAction, updateNewsAction } from './actions'

export type NewsFormValues = {
  id?: number
  judul: string
  slug: string
  ringkasan: string
  isi: string
  tanggal: string
  penulis: string
  gambar_url: string
  status: string
}

const N = LIMITS.news

/**
 * Formulir buat/ubah berita. Isi = teks biasa (bukan HTML/Markdown): baris kosong = paragraf baru.
 * Pratinjau dirender sebagai teks oleh React (di-escape), sama seperti di situs publik.
 */
export function NewsForm({ mode, initial }: { mode: 'create' | 'edit'; initial: NewsFormValues }) {
  const [state, action] = useActionState<ActionState, FormData>(mode === 'create' ? createNewsAction : updateNewsAction, IDLE)
  const v = state.values
  const fe = state.fieldErrors ?? {}
  const p = mode === 'create' ? 'news-new' : 'news-edit'
  const text = (k: Exclude<keyof NewsFormValues, 'id'>) => (v ? (v[k] ?? '') : initial[k])
  const [isi, setIsi] = useState<string | null>(null)
  const [judul, setJudul] = useState<string | null>(null)
  const body = isi ?? text('isi')
  const paragraphs = toParagraphs(body)
  const autoSlug = slugify(judul ?? text('judul'), 110)
  return (
    <form action={action} className="adm-form" noValidate>
      {initial.id ? <input type="hidden" name="id" value={initial.id} /> : null}
      <ActionMessage state={state} />
      <div className="adm-field">
        <label htmlFor={`${p}-judul`}>
          Judul<span aria-hidden="true"> *</span>
        </label>
        <input
          id={`${p}-judul`}
          name="judul"
          required
          maxLength={N.judul}
          defaultValue={text('judul')}
          aria-invalid={fe.judul ? true : undefined}
          aria-describedby={fe.judul ? `${p}-judul-error` : undefined}
          onChange={(e) => setJudul(e.currentTarget.value)}
        />
        {fe.judul ? (
          <p id={`${p}-judul-error`} className="adm-field-error">
            {fe.judul}
          </p>
        ) : null}
      </div>
      <Field
        id={`${p}-slug`}
        name="slug"
        label="Slug (alamat URL)"
        maxLength={N.slug}
        defaultValue={text('slug')}
        error={fe.slug}
        hint={
          mode === 'create'
            ? `Kosongkan untuk otomatis dari judul${autoSlug ? ` (mis. "${autoSlug}")` : ''}; dibuat unik. Hanya a–z, 0–9, tanda hubung.`
            : 'Mengubah slug mengubah alamat /berita/{slug}; tautan lama tidak lagi berlaku. Kosongkan untuk mempertahankan slug sekarang.'
        }
      />
      <Field
        id={`${p}-ringkasan`}
        name="ringkasan"
        label="Ringkasan"
        maxLength={N.ringkasan}
        defaultValue={text('ringkasan')}
        error={fe.ringkasan}
        hint={`Opsional, satu paragraf, maks. ${N.ringkasan} karakter.`}
      />
      <TextArea
        id={`${p}-isi`}
        name="isi"
        label="Isi"
        rows={14}
        maxLength={N.isi}
        defaultValue={text('isi')}
        error={fe.isi}
        hint={`Teks biasa, maks. ${N.isi} karakter. Baris kosong = paragraf baru. HTML tidak diproses (tampil apa adanya).`}
        onValue={setIsi}
      />
      <section aria-labelledby={`${p}-preview-title`}>
        <h3 id={`${p}-preview-title`}>Pratinjau isi</h3>
        <div className="adm-preview" aria-live="off">
          {paragraphs.length === 0 ? <p className="adm-muted">(isi kosong)</p> : paragraphs.map((para, i) => <p key={i}>{para}</p>)}
        </div>
      </section>
      <Field id={`${p}-tanggal`} name="tanggal" label="Tanggal" type="date" required defaultValue={text('tanggal')} error={fe.tanggal} />
      <Field id={`${p}-penulis`} name="penulis" label="Penulis" maxLength={N.penulis} defaultValue={text('penulis')} error={fe.penulis} />
      <Field
        id={`${p}-gambar`}
        name="gambar_url"
        label="URL gambar"
        type="url"
        inputMode="url"
        maxLength={LIMITS.url}
        defaultValue={text('gambar_url')}
        error={fe.gambar_url}
        hint="Opsional; tautan http(s) ke gambar (unggah berkas belum tersedia)."
      />
      <SelectField
        id={`${p}-status`}
        name="status"
        label="Status"
        required
        options={NEWS_STATUSES.map((s) => ({ value: s, label: s === 'Terbit' ? 'Terbit (tampil di situs)' : 'Draft (tidak tampil)' }))}
        defaultValue={text('status') || 'Draft'}
        error={fe.status}
      />
      <div className="adm-actions">
        <SubmitButton>{mode === 'create' ? 'Simpan berita' : 'Simpan perubahan'}</SubmitButton>
      </div>
    </form>
  )
}
