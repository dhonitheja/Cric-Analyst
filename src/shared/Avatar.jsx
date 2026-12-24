import { useState } from 'react';

export const TEAM_SHIRT = {
  csk: '#e0ac00', dc: '#2a62d6', gt: '#26375f', kkr: '#552f98', lsg: '#1f56a8',
  mi: '#0b5cad', pbks: '#d8232a', rcb: '#c8102e', rr: '#e4458f', srh: '#f26a1b',
};

const initials = name =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');

/** A player's photo over their initials, so a missing or broken photo still leaves the initials. */
export function Avatar({ player, name, teamKey, cls, photos }) {
  const [failed, setFailed] = useState(false);
  const bg = TEAM_SHIRT[teamKey] ?? '#2a3548';
  const photo = photos?.[player];

  return (
    <span className={`avatar ${cls}`}>
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <rect width="64" height="64" rx="14" fill={bg} />
        <circle cx="32" cy="21" r="9.5" fill="rgb(255 255 255 / .24)" />
        <path d="M12 60c2-15 11-23 20-23s18 8 20 23z" fill="rgb(255 255 255 / .20)" />
        <text x="32" y="42" textAnchor="middle" fill="#fff" fontFamily="Barlow, sans-serif" fontWeight="700" fontSize="22">
          {initials(name)}
        </text>
      </svg>
      {photo && !failed && (
        <img
          src={photo.file}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}
