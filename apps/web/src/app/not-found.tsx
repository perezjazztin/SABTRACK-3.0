import React from 'react';
import { NotFoundState } from '@/components/ui/SystemStates';

export default function GlobalNotFound() {
  return (
    <div className="flex min-h-[calc(100vh-8rem)] items-center justify-center bg-[#f4f8f5] px-4 py-10">
      <NotFoundState homeHref="/" />
    </div>
  );
}
