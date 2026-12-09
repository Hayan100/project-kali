import { DurableObject } from 'cloudflare:workers';
import {
  type AdminReceipt,
  defaultSupportSettings,
  type ReceiptDetails,
  type SpendingDetails,
  type StudentReceipt,
  type StudentSupport,
  type SupportSettings,
  SupportSettingsSchema,
  type SupportSpending,
  type SupportStatus,
} from '@app/core';

const PENDING_BYTES = 32 * 1024 * 1024;
const MAX_PENDING_PER_USER = 3;
const SPENDING_PROOF_BYTES = 64 * 1024 * 1024;

export function proofMime(data: ArrayBuffer) {
  const bytes = new Uint8Array(data, 0, Math.min(data.byteLength, 12));
  if (bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => bytes[i] === b)) return 'image/png';
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (bytes.length === 12 && String.fromCharCode(...bytes.slice(0, 4), ...bytes.slice(8)) === 'RIFFWEBP') return 'image/webp';
}

type SupportEnv = {
  SUPPORT_ENABLED?: string;
  SUPPORT_ACCOUNT_TITLE?: string;
  SUPPORT_ACCOUNT_IBAN?: string;
};

export class Support extends DurableObject<SupportEnv> {
  constructor(ctx: DurableObjectState, env: SupportEnv) {
    super(ctx, env);
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY, details TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS receipts (
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL, amount INTEGER NOT NULL, reference TEXT NOT NULL,
        public_name TEXT, created_at INTEGER NOT NULL, reviewed_at INTEGER, status TEXT NOT NULL,
        mime TEXT, proof BLOB
      );
      CREATE UNIQUE INDEX IF NOT EXISTS receipt_reference ON receipts(reference) WHERE status <> 'rejected';
      CREATE INDEX IF NOT EXISTS receipt_user ON receipts(user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS receipt_status ON receipts(status, reviewed_at DESC);
      CREATE TABLE IF NOT EXISTS spending (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, summary TEXT NOT NULL, category TEXT NOT NULL, amount INTEGER NOT NULL,
        spent_on TEXT NOT NULL, published INTEGER NOT NULL, mime TEXT, proof BLOB
      );
      CREATE INDEX IF NOT EXISTS public_spending ON spending(published, spent_on DESC);
    `);
  }

  settings(): SupportSettings {
    const row = this.ctx.storage.sql.exec<{ details: string }>('SELECT details FROM settings WHERE id = 1').toArray()[0];
    if (row) return { ...defaultSupportSettings, ...JSON.parse(row.details) };
    const configured = SupportSettingsSchema.safeParse({
      ...defaultSupportSettings,
      enabled: this.env.SUPPORT_ENABLED === '1',
      accountTitle: this.env.SUPPORT_ACCOUNT_TITLE ?? '',
      accountNumber: this.env.SUPPORT_ACCOUNT_IBAN ?? '',
    });
    return configured.success ? configured.data : defaultSupportSettings;
  }

  saveSettings(settings: SupportSettings) {
    this.ctx.storage.sql.exec(
      'INSERT INTO settings (id, details) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET details = excluded.details',
      JSON.stringify(settings),
    );
  }

  studentPage(user: string): StudentSupport {
    const sql = this.ctx.storage.sql;
    const { enabled, bank, accountTitle, accountNumber, impactUpdate, usdRate } = this.settings();
    const totals = sql
      .exec<{ total: number; supporters: number; anonymous: number }>(
        "SELECT COALESCE(SUM(amount),0) total, COUNT(DISTINCT user_id) supporters, COUNT(*) - COUNT(public_name) anonymous FROM receipts WHERE status = 'confirmed'",
      )
      .one();
    const named = sql
      .exec<{ name: string }>(
        "SELECT public_name name FROM receipts WHERE status = 'confirmed' AND public_name IS NOT NULL GROUP BY public_name ORDER BY MAX(reviewed_at) DESC LIMIT 48",
      )
      .toArray();
    const receipts = sql
      .exec<StudentReceipt>(
        'SELECT id, amount, created_at createdAt, status FROM receipts WHERE user_id = ? ORDER BY created_at DESC LIMIT 25',
        user,
      )
      .toArray();
    return {
      transfer: enabled ? { bank, accountTitle, accountNumber } : null,
      impactUpdate,
      usdRate,
      total: totals.total,
      supporters: totals.supporters,
      spent: this.totalSpent(),
      spending: this.spending(),
      named,
      anonymous: totals.anonymous > 0,
      receipts,
    };
  }

  submit(user: string, receipt: ReceiptDetails, mime: string, proof: ArrayBuffer) {
    return this.ctx.storage.transactionSync(() => {
      const sql = this.ctx.storage.sql;
      if (!this.settings().enabled) return 'closed';
      const same = sql
        .exec<{ user_id: string; status: SupportStatus }>(
          "SELECT user_id, status FROM receipts WHERE reference = ? AND status <> 'rejected'",
          receipt.reference,
        )
        .toArray()[0];
      if (same) return same.user_id === user ? 'already-received' : 'duplicate';
      // One account can't fill the shared review queue and block everyone else's contributions.
      const { mine } = sql
        .exec<{ mine: number }>("SELECT COUNT(*) mine FROM receipts WHERE user_id = ? AND status = 'pending'", user)
        .one();
      if (mine >= MAX_PENDING_PER_USER) return 'busy';
      const { bytes } = sql
        .exec<{ bytes: number }>("SELECT COALESCE(SUM(length(proof)),0) bytes FROM receipts WHERE status = 'pending'")
        .one();
      if (bytes + proof.byteLength > PENDING_BYTES) return 'full';
      sql.exec(
        "INSERT INTO receipts (id, user_id, amount, reference, public_name, created_at, status, mime, proof) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)",
        crypto.randomUUID(),
        user,
        receipt.amount,
        receipt.reference,
        receipt.publicName || null,
        Date.now(),
        mime,
        proof,
      );
      return 'received';
    });
  }

  private totalSpent() {
    return this.ctx.storage.sql
      .exec<{ amount: number }>('SELECT COALESCE(SUM(amount),0) amount FROM spending WHERE published = 1')
      .one().amount;
  }

  spending(): SupportSpending[] {
    return this.ctx.storage.sql
      .exec<SupportSpending>(
        'SELECT id, title, summary, category, amount, spent_on spentOn FROM spending WHERE published = 1 ORDER BY spent_on DESC, rowid DESC LIMIT 50',
      )
      .toArray();
  }

  publishSpending(entry: SpendingDetails, mime: string, proof: ArrayBuffer) {
    return this.ctx.storage.transactionSync(() => {
      const sql = this.ctx.storage.sql;
      const { amount: funds } = sql
        .exec<{ amount: number }>("SELECT COALESCE(SUM(amount),0) amount FROM receipts WHERE status = 'confirmed'")
        .one();
      if (entry.amount > funds - this.totalSpent()) return 'balance';
      const { bytes } = sql
        .exec<{ bytes: number }>('SELECT COALESCE(SUM(length(proof)),0) bytes FROM spending WHERE published = 1')
        .one();
      if (bytes + proof.byteLength > SPENDING_PROOF_BYTES) return 'full';
      sql.exec(
        'INSERT INTO spending (id, title, summary, category, amount, spent_on, published, mime, proof) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)',
        crypto.randomUUID(),
        entry.title,
        entry.summary,
        entry.category,
        entry.amount,
        entry.spentOn,
        mime,
        proof,
      );
      return 'published';
    });
  }

  spendingProof(id: string) {
    return this.ctx.storage.sql
      .exec<{ proof: ArrayBuffer; mime: string }>('SELECT proof, mime FROM spending WHERE id = ? AND published = 1', id)
      .toArray()[0];
  }

  unpublishSpending(id: string) {
    return (
      this.ctx.storage.sql
        .exec('UPDATE spending SET published = 0, mime = NULL, proof = NULL WHERE id = ? AND published = 1 RETURNING id', id)
        .toArray().length > 0
    );
  }

  reviewQueue(status: SupportStatus): AdminReceipt[] {
    return this.ctx.storage.sql
      .exec<AdminReceipt>(
        'SELECT id, amount, reference, public_name publicName, created_at createdAt, status FROM receipts WHERE status = ? ORDER BY created_at DESC LIMIT 100',
        status,
      )
      .toArray();
  }

  proof(id: string) {
    return this.ctx.storage.sql
      .exec<{ proof: ArrayBuffer; mime: string }>("SELECT proof, mime FROM receipts WHERE id = ? AND status = 'pending'", id)
      .toArray()[0];
  }

  review(id: string, status: 'confirmed' | 'rejected') {
    // Freeze the review and clear the uploaded image atomically. Keep the reference to reconcile the transfer.
    return (
      this.ctx.storage.sql
        .exec(
          "UPDATE receipts SET status = ?, reviewed_at = ?, mime = NULL, proof = NULL WHERE id = ? AND status = 'pending' RETURNING id",
          status,
          Date.now(),
          id,
        )
        .toArray().length > 0
    );
  }
}
