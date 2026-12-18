import React from 'react';
import { CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import type { CheckStatus } from '../types.ts';

interface StatusIndicatorProps {
  status: CheckStatus;
  label?: string;
}

export const StatusIndicator: React.FC<StatusIndicatorProps> = ({ status, label }) => {
  if (status === 'pass') {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-bold bg-[#34D399] text-[#0A0A0A]">
        <CheckCircle2 className="w-4 h-4 shrink-0" />
        <span>{label || 'Pass'}</span>
      </span>
    );
  }

  if (status === 'warn') {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-bold bg-[#CC5500] text-[#FFFFFF]">
        <AlertTriangle className="w-4 h-4 shrink-0" />
        <span>{label || 'Warning'}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-bold bg-[#DC143C] text-[#FFFFFF]">
      <XCircle className="w-4 h-4 shrink-0" />
      <span>{label || 'Critical'}</span>
    </span>
  );
};
