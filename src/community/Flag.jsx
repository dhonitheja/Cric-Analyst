/* A club's flag on its pole: one of eight patterns in the club's colour, with cream and gold. */
import { useId } from 'react';
import { PAINTS } from './club.js';

const CREAM = '#fcf6e7', GOLD = '#eab747';
export const FLAG_NAMES = ['The ball', 'Two halves', 'The slash', 'The cross', 'Hoops', 'The arrow', 'Four quarters', 'The diamond'];
const DRAWN = [
  () => <><circle cx="62" cy="36" r="17" fill={CREAM} /><path d="M52 22Q60 36 52 50M72 22Q64 36 72 50" fill="none" stroke={GOLD} strokeWidth="3" strokeDasharray="4 2.5" /></>,
  () => <rect y="36" width="120" height="60" fill={CREAM} />,
  () => <path d="M30-10H58L98 90H70z" fill={GOLD} />,
  () => <path d="M36-10H50V28H130V42H50V90H36V42H0V28H36z" fill={CREAM} />,
  () => <path d="M0 16H130V29H0zM0 43H130V56H0z" fill={CREAM} />,
  () => <><path d="M0-10L62 36L0 84z" fill={GOLD} /><path d="M0 4L42 36L0 70z" fill={CREAM} /></>,
  () => <path d="M0-10H62V36H0zM62 36H130V90H62z" fill={CREAM} />,
  () => <><path d="M62 6L98 36L62 66L26 36z" fill={GOLD} /><path d="M62 18L84 36L62 54L40 36z" fill={CREAM} /></>,
];
export function Flag({ flag = 0, colour = 0, className = '', label }) {
  const id = useId(), Pattern = DRAWN[flag] ?? DRAWN[0];
  return (
    <svg className={`club-flag ${className}`} viewBox="0 0 124 150" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : 'true'}>
      <defs>
        <clipPath id={`${id}c`}><path d="M9 9C30-1 47 17 68 10S104 3 118 10L112 36L118 64C102 57 88 72 68 66S30 55 9 65z" /></clipPath>
        <linearGradient id={`${id}f`}><stop offset="0" stopOpacity=".28" /><stop offset=".22" stopColor="#fff" stopOpacity=".18" /><stop offset=".45" stopOpacity=".2" /><stop offset=".7" stopColor="#fff" stopOpacity=".16" /><stop offset="1" stopOpacity=".22" /></linearGradient>
      </defs>
      <g className="cloth"><g clipPath={`url(#${id}c)`}><rect width="130" height="90" fill={PAINTS[colour] ?? PAINTS[0]} /><Pattern /><rect width="130" height="90" fill={`url(#${id}f)`} /></g></g>
      <path d="M7 5V148" stroke="#7d5a33" strokeWidth="5" strokeLinecap="round" /><circle cx="7" cy="5" r="5" fill={GOLD} />
    </svg>
  );
}
