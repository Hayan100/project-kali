import { z } from 'zod';

export const SUPPORT_PROOF_BYTES = 750_000;
const singleLine = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine(s => [...s].every(c => c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127));

function isPakistanIban(iban: string) {
  if (!/^PK[0-9]{2}[A-Z]{4}[A-Z0-9]{16}$/.test(iban)) return false;
  const digits = [...iban.slice(4), ...iban.slice(0, 4)]
    .map(c => (/^[0-9]$/.test(c) ? c : String(c.charCodeAt(0) - 55)))
    .join('');
  return BigInt(digits) % 97n === 1n;
}

export const SupportSettingsSchema = z
  .object({
    enabled: z.boolean(),
    bank: singleLine(50),
    accountTitle: singleLine(80),
    accountNumber: z
      .string()
      .trim()
      .max(40)
      .toUpperCase()
      .transform(s => s.replace(/\s/g, ''))
      .refine(s => !s || isPakistanIban(s)),
    impactUpdate: z.string().trim().max(600),
    usdRate: z.number().finite().min(1).max(10_000).default(276),
  })
  .refine(s => !s.enabled || !!(s.bank && s.accountTitle && s.accountNumber), {
    message: 'Enter a bank, account holder and valid Pakistani IBAN before enabling transfers.',
  });
export type SupportSettings = z.infer<typeof SupportSettingsSchema>;
export const defaultSupportSettings: SupportSettings = {
  enabled: false,
  bank: 'SadaPay',
  accountTitle: '',
  accountNumber: '',
  impactUpdate: '',
  usdRate: 276,
};

export const SupportReceiptSchema = z.object({
  amount: z.coerce.number().int().positive().max(100_000_000), // PKR paisa
  reference: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9 -]{4,60}$/)
    .transform(s => s.replace(/[\s-]/g, ''))
    .pipe(z.string().min(4)),
  publicName: singleLine(60).optional(),
});
export type ReceiptDetails = z.infer<typeof SupportReceiptSchema>;
export type SupportStatus = 'pending' | 'confirmed' | 'rejected';
export type StudentReceipt = { id: string; amount: number; createdAt: number; status: SupportStatus };
export type AdminReceipt = StudentReceipt & { reference: string; publicName: string | null };
export const spendingCategories = {
  fees: 'Education fees',
  books: 'Books',
  learning: 'Learning essentials',
} as const;
export const SupportSpendingSchema = z.object({
  title: singleLine(120).pipe(z.string().min(3)),
  summary: z.string().trim().min(15).max(600),
  category: z.enum(['fees', 'books', 'learning']),
  amount: z.coerce.number().int().positive().max(100_000_000),
  spentOn: z.iso.date(),
});
export type SpendingDetails = z.infer<typeof SupportSpendingSchema>;
export type SupportSpending = SpendingDetails & { id: string };

export type StudentSupport = {
  transfer: Pick<SupportSettings, 'bank' | 'accountTitle' | 'accountNumber'> | null;
  impactUpdate: string;
  usdRate: number;
  total: number;
  supporters: number;
  spent: number;
  spending: SupportSpending[];
  named: { name: string }[];
  anonymous: boolean;
  receipts: StudentReceipt[];
};
