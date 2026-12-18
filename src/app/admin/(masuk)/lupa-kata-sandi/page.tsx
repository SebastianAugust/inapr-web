import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { tokenResetBerlaku } from "@/lib/auth/masuk-admin";
import { tokenSahFormat } from "@/lib/auth/token";
import { PengantarAdmin } from "../bagian";
import { FormLupa, FormSandiBaru } from "./form-lupa";

export const metadata: Metadata = { title: "Lupa kata sandi" };

async function Isi({ searchParams }: { searchParams: PageProps<"/admin/lupa-kata-sandi">["searchParams"] }) {
  await connection();
  const token = (await searchParams).token;
  if (token === undefined) return <FormLupa tautanGagal={false} />;
  const berlaku = tokenSahFormat(token) && (await tokenResetBerlaku(token));
  return berlaku ? <FormSandiBaru token={token} /> : <FormLupa tautanGagal />;
}

/** Admin lupa kata sandi (A5). Dengan ?token= dari email: formulir kata sandi baru. */
export default function HalamanLupaSandi({ searchParams }: PageProps<"/admin/lupa-kata-sandi">) {
  return (
    <>
      <PengantarAdmin judul="Lupa kata sandi bukan akhir." />
      <Suspense>
        <Isi searchParams={searchParams} />
      </Suspense>
    </>
  );
}
