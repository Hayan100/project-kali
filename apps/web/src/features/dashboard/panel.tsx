import type { ReactNode } from 'react';

// White dashboard card, as on the reference dashboard.
export const Panel = ({ title, children }: { title?: string; children: ReactNode }) => (
  <section className="rounded-[10px] border border-[#e7eaec] bg-white p-5">
    {title && <h2 className="mb-4 font-semibold text-[#3c4a57]">{title}</h2>}
    {children}
  </section>
);
