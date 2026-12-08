import { Search } from 'lucide-react';
import { useState } from 'react';
import { Switch } from '@/components/ui/switch';
import { LAB_TABS } from '@/lib/lab-values';
import { cn } from '@/lib/utils';

/** Lab values reference: tabs, search across all tabs, and an SI units switch. Used as a page and in the test player. */
export function LabValues({ className }: { className?: string }) {
  const [tab, setTab] = useState(LAB_TABS[0].id);
  const [query, setQuery] = useState('');
  const [si, setSi] = useState(false);
  const q = query.trim().toLowerCase();
  const rows = q
    ? LAB_TABS.flatMap(t => t.rows.filter(r => !r.group && r.test.toLowerCase().includes(q)))
    : (LAB_TABS.find(t => t.id === tab)?.rows ?? []);

  return (
    <div className={cn('flex min-h-0 flex-col text-sm text-[#3c4a57]', className)}>
      <div className="flex flex-wrap border-b border-[#e7eaec]">
        {LAB_TABS.map(t => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTab(t.id);
              setQuery('');
            }}
            className={cn('px-4 py-2', !q && tab === t.id ? 'border-b-2 border-primary text-primary' : 'text-[#676a6c]')}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-4 py-3">
        <label className="flex flex-1 items-center border-b border-[#e5e6e7]">
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search"
            className="flex-1 bg-transparent py-1.5 outline-none"
          />
          <Search className="size-4 text-[#8d99a6]" />
        </label>
        <span className="flex items-center gap-2 text-xs whitespace-nowrap">
          <Switch id="lab-si" checked={si} onCheckedChange={setSi} />
          <label htmlFor="lab-si">SI Reference Intervals</label>
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <table className="w-full">
          <thead className="sticky top-0 bg-white">
            <tr className="border-b border-[#e7eaec] text-left">
              <th className="py-2 pr-3 font-semibold">Test</th>
              <th className="py-2 font-semibold">{si ? 'SI Reference Interval' : 'Reference Range'}</th>
            </tr>
          </thead>
          <tbody>
            {!rows.length && (
              <tr>
                <td colSpan={2} className="py-6 text-center text-[#8d99a6]">
                  No lab values match.
                </td>
              </tr>
            )}
            {rows.map(r =>
              r.group ? (
                <tr key={r.test}>
                  <td colSpan={2} className="bg-[#f4f5f7] px-2 py-1.5 font-semibold">
                    {r.group}
                  </td>
                </tr>
              ) : (
                <tr key={r.test} className="border-b border-[#f0f0f0]">
                  <td className="py-2 pr-3">{r.test}</td>
                  <td className="py-2">{si ? r.si : r.us}</td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
