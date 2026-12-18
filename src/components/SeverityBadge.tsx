import React from 'react';
import { AlertTriangle, Info, ShieldAlert } from 'lucide-react';
import type { Severity } from '../types.ts';

interface SeverityBadgeProps {
  severity: Severity;
}

export const SeverityBadge: React.FC<SeverityBadgeProps> = ({ severity }) => {
  if (severity === 'High') {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-bold bg-[#DC143C] text-[#FFFFFF] font-mono">
        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
        <span>High</span>
      </span>
    );
  }

  if (severity === 'Medium') {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-bold bg-[#CC5500] text-[#FFFFFF] font-mono">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>Medium</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-semibold bg-[rgba(255,255,255,0.08)] text-[#F5F5F5] font-mono">
      <Info className="w-3.5 h-3.5 shrink-0 text-[#A3A3A3]" />
      <span>Low</span>
    </span>
  );
};
