import type { ReactNode } from 'react';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-[18px] border border-[var(--lens-line)] bg-[rgba(255,255,255,0.03)] p-4 ${className}`}>
      {children}
    </div>
  );
}
