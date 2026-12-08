// Usage: pnpm import <bank-id> <path>
//   <path> is a JSON file (one question or an array) or a bank folder containing questions/*.json and images/.
// Validates and sanitizes everything first, then imports in one transaction (all or nothing).
// A changed question must keep its id and raise its version; same version + different content is refused.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import postgres from 'postgres';
import { contentOf, Question } from '../packages/core/src/question.ts';
import { sanitizeQuestion } from '../packages/core/src/sanitize.ts';

const [bankId, path] = process.argv.slice(2);
if (!bankId || !path) throw new Error('Usage: import <bank-id> <file.json | bank folder>');

const isDir = statSync(path).isDirectory();
const files = isDir
  ? readdirSync(join(path, 'questions'))
      .filter(f => f.endsWith('.json'))
      .map(f => join(path, 'questions', f))
  : [path];
const imagesDir = isDir ? join(path, 'images') : null;

const batch: { q: unknown; file: string }[] = files.flatMap(file => {
  const parsed = JSON.parse(readFileSync(file, 'utf8'));
  return (Array.isArray(parsed) ? parsed : [parsed]).map(q => ({ q, file }));
});

const problems = batch.flatMap(({ q, file }) =>
  (Question.safeParse(q).error?.issues ?? []).map(i => `${file} ${(q as Question)?.id ?? ''}: ${i.path.join('.')}: ${i.message}`),
);
const ids = batch.map(({ q }) => (q as Question).id);
for (const id of ids.filter((id, i) => ids.indexOf(id) !== i)) problems.push(`duplicate id: ${id}`);
for (const { q, file } of batch)
  for (const img of (q as Question).images ?? []) {
    if (!imagesDir) problems.push(`${file}: images need a bank folder with images/`);
    else if (!existsSync(join(imagesDir, img.file))) problems.push(`${file}: missing image ${img.file}`);
  }
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}

const questions = batch.map(({ q }) => sanitizeQuestion(Question.parse(q)));
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set (see .env.example)');
const sql = postgres(process.env.DATABASE_URL, { prepare: false, max: 1 });
let added = 0,
  updated = 0,
  unchanged = 0;
await sql.begin(async tx => {
  const [bank] = await tx`SELECT id FROM qbank.banks WHERE id = ${bankId}`;
  if (!bank) throw new Error(`Unknown bank "${bankId}". Create it first: INSERT INTO qbank.banks (id, name, exam) VALUES (...)`);
  const existing = new Map(
    (
      await tx`SELECT id, version, status, subject, system, topic, data FROM qbank.questions
    WHERE bank_id = ${bankId} AND id IN ${tx(ids)}`
    ).map(r => [r.id, r]),
  );
  for (const q of questions) {
    const data = JSON.parse(JSON.stringify(contentOf(q))),
      old = existing.get(q.id);
    if (old) {
      const sameContent = isDeepStrictEqual(old.data, data);
      // Status/classification-only changes may keep the version; content changes may not.
      if (q.version < old.version || (q.version === old.version && !sameContent))
        throw new Error(`${q.id}: content changed but version ${q.version} is not above ${old.version}`);
      if (
        sameContent &&
        q.version === old.version &&
        old.status === q.status &&
        old.subject === q.subject &&
        old.system === q.system &&
        old.topic === (q.topic ?? '')
      ) {
        unchanged++;
        continue;
      }
    }
    await tx`INSERT INTO qbank.questions (bank_id, id, version, status, subject, system, topic, data, updated_at)
             VALUES (${bankId}, ${q.id}, ${q.version}, ${q.status}, ${q.subject}, ${q.system}, ${q.topic ?? ''}, ${tx.json(data)}, now())
             ON CONFLICT (bank_id, id) DO UPDATE SET version = EXCLUDED.version, status = EXCLUDED.status, subject = EXCLUDED.subject,
               system = EXCLUDED.system, topic = EXCLUDED.topic, data = EXCLUDED.data, updated_at = now()`;
    await tx`INSERT INTO qbank.question_versions (bank_id, question_id, version, data)
             VALUES (${bankId}, ${q.id}, ${q.version}, ${tx.json(data)}) ON CONFLICT DO NOTHING`;
    old ? updated++ : added++;
  }
});
await sql.end();
console.log(`Imported into ${bankId}: ${added} added, ${updated} updated, ${unchanged} unchanged`);
