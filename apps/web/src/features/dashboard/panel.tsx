import type { ReactNode } from 'react';

// White dashboard card, as on the reference dashboard.
export const Panel = ({ title, action, children }: { title?: string; action?: ReactNode; children: ReactNode }) => (
  <section className="rounded-[10px] border border-[#e7eaec] bg-white p-5">
    {title && (
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="font-semibold text-[#3c4a57]">{title}</h2>
        {action}
      </div>
    )}
    {children}
  </section>
);
