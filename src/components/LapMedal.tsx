import React, { useState } from "react";
import { Player } from "../types";
import { getConfirmedLaps } from "../utils/achievements";

export { getConfirmedLaps };

export interface LapMedalProps {
  laps: number;
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
  showTooltip?: boolean;
}

export default function LapMedal({
  laps,
  size = "sm",
  className = "",
  showTooltip = true,
}: LapMedalProps) {
  const [isTooltipOpen, setIsTooltipOpen] = useState(false);

  if (!laps || laps <= 0) return null;

  const sizeClasses = {
    xs: "px-1 py-0 text-[8px] gap-0.5",
    sm: "px-1.5 py-0.5 text-[9px] gap-1",
    md: "px-2 py-0.5 text-[10px] gap-1.5",
    lg: "px-2.5 py-1 text-xs gap-2",
  };

  const iconSizes = {
    xs: "w-2.5 h-2.5",
    sm: "w-3 h-3",
    md: "w-3.5 h-3.5",
    lg: "w-4 h-4",
  };

  return (
    <span
      className={`relative inline-flex items-center shrink-0 rounded-full font-mono font-black uppercase tracking-wider select-none cursor-pointer transition-all duration-300 hover:scale-105 active:scale-95 bg-gradient-to-r from-amber-500/30 via-yellow-400/40 to-amber-600/30 border border-yellow-400/90 text-yellow-300 shadow-[0_0_8px_rgba(250,204,21,0.6)] ${sizeClasses[size]} ${className}`}
      onClick={(e) => {
        e.stopPropagation();
        setIsTooltipOpen((prev) => !prev);
      }}
      onMouseEnter={() => setIsTooltipOpen(true)}
      onMouseLeave={() => setIsTooltipOpen(false)}
      title={`Ключ Ядра: завершено кругов — ${laps}`}
    >
      {/* Cyber Golden Medal Icon */}
      <svg
        className={`${iconSizes[size]} text-yellow-400 drop-shadow-[0_0_4px_rgba(250,204,21,0.9)] shrink-0`}
        viewBox="0 0 24 24"
        fill="currentColor"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Ribbon */}
        <path d="M7 2L12 6L17 2V9L12 7L7 9V2Z" fill="#F59E0B" opacity="0.9" />
        {/* Outer Medal Circle */}
        <circle cx="12" cy="15" r="7" fill="#FBBF24" stroke="#FDE047" strokeWidth="1.2" />
        {/* Inner Core */}
        <circle cx="12" cy="15" r="4.2" fill="#D97706" />
        {/* Star Motif */}
        <path
          d="M12 12.3L12.8 13.9L14.6 14.1L13.3 15.4L13.6 17.1L12 16.2L10.4 17.1L10.7 15.4L9.4 14.1L11.2 13.9L12 12.3Z"
          fill="#FEF08A"
        />
      </svg>

      <span className="font-black text-yellow-100 drop-shadow-[0_0_2px_rgba(0,0,0,0.8)]">
        {laps}
      </span>

      {/* Tooltip on hover / tap */}
      {showTooltip && isTooltipOpen && (
        <span className="absolute bottom-full mb-1.5 left-1/2 -translate-x-1/2 z-[80] whitespace-nowrap px-2 py-1 bg-black/95 border border-yellow-400/80 rounded-lg shadow-[0_0_12px_rgba(250,204,21,0.5)] text-[9px] font-sans font-normal text-yellow-100 pointer-events-none normal-case tracking-normal">
          <span className="font-bold font-mono text-yellow-300 block">
            🎖️ Ключ Ядра · Круг {laps}
          </span>
          Подтверждено администрацией Hapstore
        </span>
      )}
    </span>
  );
}
