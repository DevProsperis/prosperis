import React from 'react'

interface ProsperisLogoProps {
  size?: 'sm' | 'md' | 'lg'
  showTag?: boolean
  tagText?: string
  iconOnly?: boolean
  className?: string
}

export function ProsperisLogo({
  size = 'md',
  showTag = false,
  tagText = 'SaaS Preditivo',
  iconOnly = false,
  className = '',
}: ProsperisLogoProps) {
  const iconDim = size === 'sm' ? 28 : size === 'lg' ? 40 : 34
  const textClass =
    size === 'sm'
      ? 'text-lg font-extrabold tracking-tight text-emerald-950'
      : size === 'lg'
      ? 'text-2xl font-extrabold tracking-tight text-emerald-950'
      : 'text-xl font-extrabold tracking-tight text-emerald-950'

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={iconDim}
        height={iconDim}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="prosperisGreen" x1="8" y1="6" x2="26" y2="44" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#047857" />
            <stop offset="100%" stopColor="#022C22" />
          </linearGradient>
          <linearGradient id="prosperisAmber" x1="12" y1="14" x2="42" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#B45309" />
          </linearGradient>
        </defs>
        {/* Haste vertical fluida em verde-floresta (Conceito 4) */}
        <path
          d="M11 16C11 10.4772 15.4772 6 21 6H26C33.732 6 40 12.268 40 20C40 22.05 39.55 24 38.75 25.75C37.2 19.6 31.8 15 25.2 15H20V35C20 39.9706 15.9706 44 11 44V16Z"
          fill="url(#prosperisGreen)"
        />
        {/* Arco envolvente em âmbar/dourado (Conceito 4) */}
        <path
          d="M11 33C11 26.9249 15.9249 22 22 22H26.5C30.6421 22 34 18.6421 34 14.5C34 11.4 32.1 8.75 29.4 7.6C35.6 9.1 40 14.7 40 21.3C40 29.032 33.732 35.3 26 35.3H20C15.0294 35.3 11 39.3294 11 44V33Z"
          fill="url(#prosperisAmber)"
        />
      </svg>

      {!iconOnly && <span className={textClass}>Prosperis</span>}

      {showTag && (
        <span className="hidden sm:inline-block text-[11px] font-semibold text-gray-500 bg-gray-100 px-2.5 py-0.5 rounded-md border border-gray-200/70">
          {tagText}
        </span>
      )}
    </div>
  )
}
