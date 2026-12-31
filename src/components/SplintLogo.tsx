interface SplintLogoProps {
  size?: number;
  className?: string;
}

export function SplintLogo({ size = 24, className = '' }: SplintLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        width="32"
        height="32"
        rx="7"
        fill="#220c16"
        stroke="#7dd3fc"
        strokeOpacity="0.45"
        strokeWidth="1"
      />
      <path
        d="M6 16H9L11.5 9L14 16H17"
        stroke="#7dd3fc"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M13 18.5H16L18.5 24L21 12.5L23.5 18.5H26"
        stroke="#38bdf8"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M8.5 21.5L11.5 17.5" stroke="#e11d48" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M20.5 9.5L23.5 13.5" stroke="#e11d48" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
