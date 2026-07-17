import React from 'react';
import { Loader2 } from 'lucide-react';

export const ProcessingStatus: React.FC<{ status: string }> = ({ status }) => {
  return (
    <div className="flex flex-col items-center justify-center py-12 space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <Loader2 className="w-10 h-10 text-indigo-500 animate-spin" />
      <p className="text-lg font-medium text-slate-300">{status}</p>
    </div>
  );
};