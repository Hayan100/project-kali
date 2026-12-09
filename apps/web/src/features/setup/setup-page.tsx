import { Globe2, GraduationCap, MapPin } from 'lucide-react';
import { type FormEvent, useMemo, useState } from 'react';
import { AppLogo } from '@/components/app-logo';
import { Combobox } from '@/components/combobox';
import { useSession } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import { INTERNATIONAL_COLLEGES, PAKISTAN_COLLEGES } from './colleges';
import { CLASS_YEARS, type Exam, type Profile, STUDY_EXAMS, saveProfile } from './profile';

export const sorted = (list: string[]) => [...list].sort((a, b) => a.localeCompare(b));
const countryNames = new Intl.DisplayNames(['en'], { type: 'region' });
// Two-letter region codes A–Z; DisplayNames drops the ones that are not countries.
export const COUNTRIES = sorted([
  ...new Set(
    Array.from({ length: 26 * 26 }, (_, i) => String.fromCharCode(65 + Math.floor(i / 26), 65 + (i % 26)))
      .map(code => countryNames.of(code))
      .filter((n): n is string => !!n && !/^[A-Z]{2}$/.test(n) && n !== 'Pakistan' && !n.includes('Unknown')),
  ),
]);

const input =
  'h-12 w-full rounded-xl border border-[#e3e6ea] bg-[#f8f9fb] px-4 text-base outline-none transition placeholder:text-[#8a93a0] focus:border-primary focus:bg-white focus:ring-4 focus:ring-primary/10';

/** "Let's set up your account": asked once, after the first sign-in. */
export function SetupPage() {
  const { session } = useSession();
  const meta = session?.user.user_metadata;
  const [name, setName] = useState(String(meta?.display_name ?? meta?.full_name ?? meta?.name ?? '').slice(0, 80));
  const [origin, setOrigin] = useState<'pk' | 'intl'>('pk');
  const [whatsapp, setWhatsapp] = useState('');
  const [country, setCountry] = useState('');
  const [college, setCollege] = useState('');
  const [exam, setExam] = useState<Exam>();
  const [classYear, setClassYear] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const colleges = useMemo(() => sorted(origin === 'pk' ? PAKISTAN_COLLEGES : INTERNATIONAL_COLLEGES), [origin]);
  const phone = (origin === 'pk' ? `+92${whatsapp.replace(/^0/, '')}` : whatsapp).replace(/[\s-]/g, '');
  const ready = name.trim() && /^\+?\d{9,15}$/.test(phone) && college && classYear && exam && (origin === 'pk' || country);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready || !exam) return setError('Please fill in every field.');
    setSaving(true);
    setError(undefined);
    const profile: Profile = {
      display_name: name.trim(),
      whatsapp: phone,
      student_origin: origin,
      country: origin === 'pk' ? 'Pakistan' : country,
      college,
      class_year: classYear,
      exam,
    };
    try {
      await saveProfile(profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save. Try again.');
      setSaving(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#f6f7f9] px-4 py-8 sm:py-14">
      <form onSubmit={submit} className="mx-auto max-w-xl space-y-6">
        <div className="text-center">
          <AppLogo className="mx-auto mb-5 h-12 w-auto" />
          <h1 className="text-3xl font-bold tracking-tight text-[#1f2530]">Let’s set up your account</h1>
          <p className="mt-2 text-[#596375]">A few details so we can show you the QBanks that matter to you.</p>
        </div>

        <div className="space-y-5 rounded-2xl border border-[#e7eaec] bg-white p-5 shadow-[0_20px_50px_-30px_rgba(20,21,25,0.25)] sm:p-7">
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-[#2d3540]">Full name</span>
            <input className={input} value={name} maxLength={80} autoComplete="name" onChange={e => setName(e.target.value)} />
          </label>

          <fieldset>
            <legend className="mb-1.5 text-sm font-semibold text-[#2d3540]">Where are you studying?</legend>
            <div className="grid grid-cols-2 gap-3">
              {(
                [
                  ['pk', 'Pakistani student', MapPin],
                  ['intl', 'International student', Globe2],
                ] as const
              ).map(([value, label, Icon]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={origin === value}
                  onClick={() => {
                    setOrigin(value);
                    setCollege('');
                  }}
                  className={cn(
                    'flex items-center gap-2.5 rounded-xl border-2 p-3.5 text-left text-sm font-semibold transition',
                    origin === value
                      ? 'border-primary bg-[#fdf2f4] text-[#9a2232]'
                      : 'border-[#e3e6ea] text-[#2d3540] hover:border-[#c9ced5]',
                  )}
                >
                  <Icon className="size-5 shrink-0" /> {label}
                </button>
              ))}
            </div>
          </fieldset>

          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-[#2d3540]">WhatsApp number</span>
            <div className="flex gap-2">
              {origin === 'pk' && (
                <span className="grid h-12 place-items-center rounded-xl border border-[#e3e6ea] bg-[#f1f2f4] px-3 font-medium text-[#596375]">
                  +92
                </span>
              )}
              <input
                className={input}
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder={origin === 'pk' ? '3XX XXXXXXX' : '+1 555 123 4567'}
                value={whatsapp}
                onChange={e => setWhatsapp(e.target.value.replace(/[^\d+\s-]/g, '').slice(0, 20))}
              />
            </div>
          </label>

          {origin === 'intl' && (
            <Combobox
              label="Country"
              value={country}
              options={COUNTRIES}
              onChange={setCountry}
              placeholder="Choose your country"
            />
          )}
          <Combobox
            label="Medical college"
            value={college}
            options={colleges}
            onChange={setCollege}
            placeholder="Search your college"
            custom="Use"
          />
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-[#2d3540]">Class year</span>
            <select className={input} value={classYear} onChange={e => setClassYear(e.target.value)}>
              <option value="" disabled>
                Choose your year
              </option>
              {CLASS_YEARS.map(y => (
                <option key={y}>{y}</option>
              ))}
            </select>
          </label>

          <fieldset>
            <legend className="mb-1.5 text-sm font-semibold text-[#2d3540]">What are you preparing for?</legend>
            <p className="-mt-1 mb-2 text-xs text-[#8a93a0]">
              This can't be changed later. Each account is for one exam; for another exam, create another account.
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
              {(Object.entries(STUDY_EXAMS) as [Exam, string][]).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={exam === value}
                  onClick={() => setExam(value)}
                  className={cn(
                    'flex flex-col items-start gap-2 rounded-xl border-2 p-4 text-left transition',
                    exam === value ? 'border-primary bg-[#fdf2f4]' : 'border-[#e3e6ea] hover:border-[#c9ced5]',
                  )}
                >
                  <GraduationCap className={cn('size-5', exam === value ? 'text-primary' : 'text-[#8a93a0]')} />
                  <span className="font-semibold text-[#2d3540]">{label.replace('USMLE ', '').replace(' (Pastest)', '')}</span>
                  <span className="text-xs text-[#8a93a0]">{value === 'mrcpch' ? 'Pastest' : 'USMLE'}</span>
                </button>
              ))}
            </div>
          </fieldset>

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={!ready || saving}
            className="h-12 w-full rounded-xl bg-gradient-to-r from-[#e2404f] to-[#c22a3a] font-semibold text-white shadow-[0_12px_24px_-12px_rgba(226,64,79,0.8)] transition disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Continue'}
          </button>
        </div>
      </form>
    </div>
  );
}
