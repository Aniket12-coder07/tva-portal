import React, { useEffect, useState } from 'react';
import { useCandidate } from '../../auth/CandidateContext';

export const WatermarkOverlay: React.FC = () => {
  const { student } = useCandidate();
  const [timestamp, setTimestamp] = useState<string>(() => new Date().toLocaleString());
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    const timer = setInterval(() => {
      setTimestamp(new Date().toLocaleString());
      setOffset((prev) => ({
        x: (prev.x + 17) % 80,
        y: (prev.y + 11) % 60,
      }));
    }, 4000);
    return () => clearInterval(timer);
  }, []);

  if (!student) return null;

  const idPart = student.student_code ? ` · ${student.student_code}` : '';
  const label = `${student.name}${idPart} · ${student.email} · ${timestamp}`;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-30 overflow-hidden select-none"
    >
      <div
        className="grid h-[140%] w-[140%] -translate-x-[15%] -translate-y-[15%] grid-cols-2 gap-10 transition-transform duration-1000 sm:grid-cols-3"
        style={{
          transform: `translate(${offset.x - 40}px, ${offset.y - 30}px) rotate(-22deg)`,
        }}
      >
        {Array.from({ length: 15 }).map((_, idx) => (
          <div
            key={idx}
            className="flex items-center justify-center whitespace-nowrap text-[11px] font-semibold tracking-wider text-white/30"
            style={{ textShadow: '0 1px 3px rgba(0,0,0,0.65)' }}
          >
            {label}
          </div>
        ))}
      </div>
    </div>
  );
};
