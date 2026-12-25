import { Avatar } from '../shared/Avatar.jsx';
import { Pie } from '../shared/Pie.jsx';
import { PHASES, THIN, roleOf, signed, surname } from './helpers.js';
import { PAUSED } from '../shared/paused.js';
import { Credit } from './ui.jsx';

const t20 = w => [
  w.faced ? `${w.runs.toLocaleString()} runs at a strike rate of ${(100 * w.runs / w.faced).toFixed(1)}` : '',
  w.balls >= 30 ? `${w.wickets} wickets at ${(6 * w.conceded / w.balls).toFixed(2)} an over` : '',
].filter(Boolean).join(' and ');

function Bars({ title, vals, n }) {
  const max = 40;
  return (
    <>
      <h4>{title}</h4>
      {n < THIN && <p className="thin">Little recent IPL data, so this is mostly a cautious guess.</p>}
      <div className="bars">
        {PHASES.map(([, name], i) => {
          const x = vals[i];
          const w = (Math.min(Math.abs(x), max) / max) * 50;
          return (
            <div key={name} style={{ display: 'contents' }}>
              <span>{name}</span>
              <div className="axis">
                <i className={x < 0 ? 'neg' : 'pos'} style={{ width: `${w}%` }} />
              </div>
              <b>{signed(x)}</b>
            </div>
          );
        })}
      </div>
    </>
  );
}

export function PlayerCard({ p, team, data, photos, stats, sheet, squad, pieAt, onPieAt, onClose, onRuleOut }) {
  if (!p) return null;
  const q = squad[p];
  const o = sheet.overs[p];
  const job = [sheet.order.includes(p) ? `Bats at ${sheet.order.indexOf(p) + 1}` : '', o ? `bowls ${o.PP + o.MID + o.DEATH} overs` : ''].filter(Boolean).join(', ');
  const why = p === sheet.impact ? `Comes on for ${squad[sheet.replaced].name}.` : p === sheet.replaced ? `Goes off for ${squad[sheet.impact].name}.` : '';
  const st = stats?.players?.[p];
  const kindOrder = [['caught', 'c'], ['bowled', 'b'], ['lbw', 'lbw'], ['stumped', 'st'], ['caught and bowled', 'c&b'], ['hit wicket', 'hw']];
  const kindSummary = st?.bowl?.wickets ? kindOrder.filter(([k]) => st.bowl.kinds[k]).map(([k, lbl]) => `${st.bowl.kinds[k]} ${lbl}`).join(', ') : '';
  const places = Object.entries(data.venues.grounds)
    .filter(([, g]) => g.records[p]?.bat?.[0])
    .sort(([, a], [, b]) => b.records[p].bat[1] - a.records[p].bat[1]);
  const selectedPie = places.some(([k]) => k === pieAt) ? pieAt : '';
  const atGround = selectedPie ? data.venues.grounds[selectedPie]?.records[p]?.bat : null;

  return (
    <aside id="card" className="card" aria-live="polite">
      <button className="close" type="button" aria-label="Close player" onClick={onClose}>Close</button>
      <div className="card-head">
        <Avatar player={p} name={q.name} teamKey={team} cls="lg" photos={photos} />
        <div>
          <h2>{q.name}</h2>
          <p className="role">{roleOf(q)}</p>
          {!PAUSED && <p><a href={`community.html#${encodeURIComponent('p-' + p)}`}>Talk about {q.name}</a></p>}
        </div>
      </div>
      {photos[p] && (
        <p className="photo-credit">
          Photo: <Credit photo={photos[p]} />, cropped
        </p>
      )}
      {(job || why) && (
        <p>{job ? `${job[0].toUpperCase()}${job.slice(1)}. ` : ''}{why}</p>
      )}
      {(q.faced || q.balls >= 30) ? (
        <dl className="career">
          {q.faced > 0 && (
            <>
              <div><dt>Runs</dt><dd>{q.runs.toLocaleString()}</dd></div>
              <div><dt>Strike rate</dt><dd>{(100 * q.runs / q.faced).toFixed(1)}</dd></div>
            </>
          )}
          {q.balls >= 30 && (
            <>
              <div><dt>Wickets</dt><dd>{q.wickets}</dd></div>
              <div><dt>Economy</dt><dd>{(6 * q.conceded / q.balls).toFixed(2)}</dd></div>
            </>
          )}
        </dl>
      ) : (
        <p>No IPL matches with bat or ball yet.</p>
      )}
      {st?.bat?.faced > 0 && (
        <p className="card-detail-stats">
          IPL batting: {st.bat.outs ? `avg ${(st.bat.runs / st.bat.outs).toFixed(1)}, ` : ''}
          {st.bat.fours} fours, {st.bat.sixes} sixes ({st.bat.inns} inns).
        </p>
      )}
      {st?.bowl?.balls > 0 && (
        <p className="card-detail-stats">
          IPL bowling: {st.bowl.noballs} no-balls, {st.bowl.wides} wides
          {kindSummary ? ` · Wickets: ${kindSummary}` : ''}.
        </p>
      )}
      {q.world && t20(q.world) && (
        <p>In all T20s we have: {t20(q.world)}, in {q.world.matches} matches.</p>
      )}
      {q.world?.split && (
        <>
          <h4>Where the runs come from</h4>
          {places.length > 0 && (
            <select className="pie-at" aria-label="Which matches" value={selectedPie} onChange={e => onPieAt(e.target.value)}>
              <option value="">All T20s, every ground</option>
              {places.map(([k, g]) => (
                <option key={k} value={k}>IPL at {g.city} ({g.records[p].bat[0]} runs)</option>
              ))}
            </select>
          )}
          <div className="pie-box">
            {atGround?.[0] ? (
              <>
                <Pie split={atGround.slice(3)} faced={atGround[1]} />
                <p className="thin">
                  Strike rate {(100 * atGround[0] / atGround[1]).toFixed(1)}, out {atGround[2]} {atGround[2] === 1 ? 'time' : 'times'}.
                </p>
              </>
            ) : (
              <Pie split={q.world.split} faced={q.world.faced} />
            )}
          </div>
        </>
      )}
      <Bars title="Batting" vals={q.bat} n={q.batN} />
      {q.bowls && <Bars title="Bowling" vals={q.bowl} n={q.bowlN} />}
      <p className="note">Runs per 100 balls better (+) or worse (&minus;) than the IPL average. Recent matches count more.</p>
      <button className="quiet rule" type="button" onClick={() => onRuleOut(p)}>
        Rule out {surname(p, squad)}
      </button>
    </aside>
  );
}
