/* A finished match as a line in the scorebook, and a table of them. */
import { COLOURS } from './Art.jsx';
import { mine, verdictLine } from './record.js';
import { GAMES } from '../engine/sim.js';

const day = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
export const Swatch = ({ team }) => <i className="swatch" style={{ '--a': COLOURS[team]?.[0], '--b': COLOURS[team]?.[1] }} aria-hidden="true" />;
export const Book = ({ matches, link = true }) => (
  <div className="scroll">
    <table className="book">
      <thead><tr><th>Date</th><th>Against</th><th>You</th><th>Them</th><th>Result</th></tr></thead>
      <tbody>
        {matches.map(m => {
          const { me, them, won } = mine(m), text = won === null ? 'Tied' : `${won ? 'Won' : 'Lost'} ${m.text}`;
          return (
            <tr key={m.id}>
              <td><time dateTime={new Date(m.at).toISOString()}>{day.format(m.at)}</time></td>
              <td><Swatch team={them.team} />{m.computer ? `Computer, ${m.level}` : them.name}<small>{GAMES[m.mode].name}</small></td>
              <td className="num">{me.runs}/{me.wickets}</td><td className="num">{them.runs}/{them.wickets}</td>
              <td className={won ? 'won' : won === false ? 'lost' : ''}>{link ? <a href={`result.html#${encodeURIComponent(m.id)}`} aria-label={`${text}. ${verdictLine(m)}. Open the scorecard`}>{text}</a> : text}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);
