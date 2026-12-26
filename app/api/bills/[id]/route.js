// app/api/bills/[id]/route.js

import fs from 'fs';
import { connectDB, getSettings } from '@/lib/db';
import { wrap, HttpError, body } from '@/lib/http';
import { evalExpr } from '@/lib/calc';
import { ledgerAmount } from '@/lib/billService';
import { Bill, LedgerEntry } from '@/models';

export const dynamic = 'force-dynamic';

async function load(params) {
  await connectDB();
  const billNo = Number(params.id);
  const bill = await Bill.findOne({ billNo }).lean();
  if (!bill) throw new HttpError(404, 'Bill not found');
  return { billNo, bill };
}

export const GET = wrap(async (req, { params }) => Response.json((await load(params)).bill));

// Deletes EVERYTHING of a bill: scan files on disk, ledger entries, and the bill document
// (which also holds the application, resolution and files list).
export const DELETE = wrap(async (req, { params }) => {
  const { billNo, bill } = await load(params);

  // 1) scan files on disk first. If one can't be removed, stop BEFORE touching the database,
  //    so the bill still knows about its files and the delete can simply be retried.
  const failed = [];
  for (const f of bill.files || []) {
    if (!f.savedPath) continue;
    try {
      fs.unlinkSync(f.savedPath);
    } catch (e) {
      // ENOENT = file is already gone, which is fine
      if (e.code !== 'ENOENT') failed.push(`${f.originalName || f.savedName}: ${e.message}`);
    }
  }
  if (failed.length) {
    throw new HttpError(500, 'Could not delete these files from disk, so the bill was NOT deleted: ' + failed.join('; '));
  }

  // 2) ledger entries (one per category used by the bill), then 3) the bill itself
  await LedgerEntry.deleteMany({ billNo });
  await Bill.deleteOne({ billNo });

  return Response.json({ ok: true, message: 'Bill deleted' });
});

export const PATCH = wrap(async (req, { params }) => {
  const { billNo, bill } = await load(params);
  const b = await body(req);
  const set = {};
  for (const k of ['status', 'dateLabel', 'department', 'paidDate']) if (b[k] !== undefined) set[k] = String(b[k]);
  if (b.itemDescription !== undefined) { set.itemDescription = String(b.itemDescription); set.descManual = true; }
  if (b.sl !== undefined) set.sl = Number(b.sl) || 0;
  if (b.paymentStatus !== undefined) {
    if (!['Due', 'Paid'].includes(b.paymentStatus)) throw new HttpError(400, 'Invalid Due/Paid value');
    set.paymentStatus = b.paymentStatus;
    set.paidDate = b.paymentStatus === 'Paid' ? (b.paidDate || new Date().toISOString().slice(0, 10)) : '';
  }
  if (b.summaryAmountExpr !== undefined) {
    const expr = String(b.summaryAmountExpr).trim();
    if (!expr) {
      set.summaryAmount = ledgerAmount(bill.resolution || bill.application, await getSettings());
      set.summaryAmountExpr = '';
      set.summaryManual = false;
    } else {
      try { set.summaryAmount = evalExpr(expr); } catch (e) { throw new HttpError(400, e.message); }
      set.summaryAmountExpr = expr;
      set.summaryManual = true;
    }
  }
  // Update supplier invoice refs (multiple invoice no + amount) on application or resolution.
  if (b.supplierInvoices !== undefined) {
    const which = b.doc === 'resolution' ? 'resolution' : 'application';
    if (which === 'resolution' && !bill.resolution) throw new HttpError(400, 'No resolution yet');
    if (which === 'application' && !bill.application) throw new HttpError(400, 'No application yet');
    const list = (Array.isArray(b.supplierInvoices) ? b.supplierInvoices : [])
      .map((x) => ({
        invoiceNo: String((x && x.invoiceNo) || '').trim(),
        invoiceDate: String((x && x.invoiceDate) || '').trim(),
        amount: Number(x && x.amount) || 0,
      }))
      .filter((x) => x.invoiceNo || x.invoiceDate || x.amount > 0);
    set[`${which}.supplierInvoices`] = list;
  }
  set.updatedAt = new Date();
  await Bill.updateOne({ billNo }, { $set: set });
  return Response.json({ ok: true, bill: await Bill.findOne({ billNo }).lean() });
});