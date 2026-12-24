import { BadgeArt } from './Art.jsx';
/** Every badge, with how far along you are. shown: the ids on your shirt front; onPin(id) puts one there or takes it off. */
export const BadgeWall = ({ list, shown, onPin }) => (
  <ul className="badges">
    {list.map(b => (
      <li key={b.id} className={b.done ? 'done' : ''}>
        <BadgeArt id={b.id} done={b.done} />
        <div>
          <h3>{b.name}</h3><p className={`rarity ${b.rarity.toLowerCase()}`}>{b.rarity}</p>
          <p>{b.done ? b.joke : b.how}</p>
          {b.done ? <button type="button" className="pin" aria-pressed={shown.includes(b.id)} onClick={() => onPin(b.id)}>{shown.includes(b.id) ? 'On your profile' : 'Show on profile'}</button>
            : <p className="prog"><progress max={b.need} value={b.n} aria-label={`${b.name} progress`} /><span className="mono">{b.n}/{b.need}</span></p>}
        </div>
      </li>
    ))}
  </ul>
);
