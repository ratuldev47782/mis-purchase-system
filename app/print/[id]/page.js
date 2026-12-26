// app/print/[id]/page.js
// Print copy = the same paper form as the Excel "REQUEST FOR PAYMENT" sheet.
'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api } from '@/lib/client';
import RequestForm from '@/app/components/RequestForm';
import { paperFromBill } from '@/lib/paper';

const BTN = 'inline-flex h-10 flex-1 items-center justify-center whitespace-nowrap rounded-md border px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/40 sm:flex-none';
const BTN_PRI = `${BTN} border-teal-800 bg-teal-800 text-white hover:bg-teal-900`;
const BTN_SEC = `${BTN} border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50`;

export default function PrintPage() {
  const { id } = useParams();
  const [b, setB] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (id) api('/api/bills/' + id).then(setB).catch((e) => setErr(e.message));
  }, [id]);

  if (err) return <div className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-700">{err}</div>;
  if (!b) return <p className="text-sm text-zinc-500">Loading...</p>;

  return (
    <>
      <style>{'@media print{nav,header,footer,.nav,.sidebar{display:none!important}main,.container,body{padding:0!important;margin:0!important;max-width:none!important}}'}</style>
      <div className="noprint mx-auto mb-3 flex w-full max-w-[210mm] flex-wrap gap-2 print:hidden">
        <button type="button" className={BTN_PRI} onClick={() => window.print()}>Print</button>
        <a className={BTN_SEC} href={`/api/export/bill/${b.billNo}`}>Export to Excel</a>
        <a className={BTN_SEC} href={'/bill/' + b.billNo}>Back to Bill</a>
      </div>
      <RequestForm d={paperFromBill(b)} />
    </>
  );
}