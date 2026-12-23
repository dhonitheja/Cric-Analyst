import { useMemo, useState } from 'react';
import { Avatar } from '../shared/Avatar.jsx';
import { oversFmt } from './helpers.js';
import { KindPills } from './ui.jsx';

const FIRST = 20;

export function RecordsSection({ data, stats, photos }) {
  const [tab, setTab] = useState('bat');
  const [team, setTeam] = useState('all');
  const [sort, setSort] = useState('runs');
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);

  const sorts = tab === 'bat'
    ? [['runs', 'Total runs'], ['sr', 'Strike rate (60+ balls)'], ['avg', 'Average (60+ balls)'], ['sixes', 'Sixes'], ['fours', 'Fours']]
    : tab === 'bowl'
      ? [['wickets', 'Total wickets'], ['econ', 'Economy (60+ balls)'], ['noballs', 'No-balls'], ['wides', 'Wides'], ['balls', 'Overs bowled']]
      : [['matches', 'Matches'], ['rpo', 'Avg runs / over'], ['avgFirst', 'Avg 1st innings'], ['nbPerMatch', 'No-balls / match'], ['wktsPerInns', 'Wickets / innings']];

  const activeSort = sorts.some(([k]) => k === sort) ? sort : sorts[0][0];

  const rows = useMemo(() => {
    if (!stats) return [];
    const q = query.trim().toLowerCase();
    if (tab === 'bat') {
      const sr = p => (100 * p.bat.runs) / p.bat.faced;
      const avg = p => (p.bat.outs ? p.bat.runs / p.bat.outs : p.bat.runs);
      return Object.entries(stats.players)
        .filter(([, p]) => p.bat?.faced > 0 && (team === 'all' || p.team === team) && (!q || p.name.toLowerCase().includes(q)))
        .filter(([, p]) => (activeSort === 'sr' || activeSort === 'avg' ? p.bat.faced >= 60 : true))
        .sort(([, a], [, b]) => activeSort === 'sr' ? sr(b) - sr(a) : activeSort === 'avg' ? avg(b) - avg(a) : b.bat[activeSort] - a.bat[activeSort]);
    }
    if (tab === 'bowl') {
      const econ = p => (6 * p.bowl.conceded) / p.bowl.balls;
      return Object.entries(stats.players)
        .filter(([, p]) => p.bowl?.balls > 0 && (team === 'all' || p.team === team) && (!q || p.name.toLowerCase().includes(q)))
        .filter(([, p]) => (activeSort === 'econ' ? p.bowl.balls >= 60 : true))
        .sort(([, a], [, b]) => activeSort === 'econ' ? econ(a) - econ(b) : b.bowl[activeSort] - a.bowl[activeSort]);
    }
    return stats.grounds
      .filter(g => !q || g.venue.toLowerCase().includes(q))
      .sort((a, b) => b[activeSort] - a[activeSort]);
  }, [stats, tab, team, activeSort, query]);
  const shown = all ? rows : rows.slice(0, FIRST);

  return (
    <section id="records" className="band alt">
      <div className="wrap">
        <div className="section-head">
          <div>
            <p className="eyebrow">IPL career &amp; venue totals</p>
            <h2>Runs, wickets, no-balls &amp; grounds</h2>
            <p className="measure">
              All-time IPL totals across the current ten squads and every ground with 5+ matches. Cricsheet does not record clock time per over, so ground rate averages are shown as <strong>runs per over</strong>.
            </p>
          </div>
          {stats && (
            <div id="rec-kpis" className="kpi-strip" aria-label="IPL totals">
              {[
                ['Matches', stats.totals.matches.toLocaleString()],
                ['Runs', stats.totals.runs.toLocaleString()],
                ['Wickets', stats.totals.wickets.toLocaleString()],
                ['No-balls', stats.totals.noballs.toLocaleString()],
                ['Runs / over', stats.totals.rpo.toFixed(2)],
              ].map(([k, v]) => (
                <div key={k} className="kpi-pill"><small>{k}</small><b>{v}</b></div>
              ))}
            </div>
          )}
        </div>

        <div className="rec-controls">
          <div className="seg" id="rec-tabs" role="group" aria-label="Records view">
            {[['bat', 'Batters'], ['bowl', 'Bowlers'], ['grounds', 'Grounds']].map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                aria-pressed={tab === k}
                onClick={() => { setTab(k); setSort(''); setAll(false); }}
              >
                {lbl}
              </button>
            ))}
          </div>
          {tab !== 'grounds' && (
            <label className="against" id="rec-team-wrap">
              Team{' '}
              <select id="rec-team" value={team} onChange={e => setTeam(e.target.value)}>
                <option value="all">All teams</option>
                {Object.keys(data.teams).map(k => (
                  <option key={k} value={k}>{data.teams[k].name}</option>
                ))}
              </select>
            </label>
          )}
          <label className="against">
            Sort by{' '}
            <select id="rec-sort" value={activeSort} onChange={e => setSort(e.target.value)}>
              {sorts.map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </label>
          <input
            id="rec-q"
            className="rec-search"
            type="search"
            placeholder="Search player or ground"
            aria-label="Search player or ground"
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
        </div>

        <div className="table-card">
          <div className="scroll" tabIndex={0} role="region" aria-label="IPL career and ground records">
            <table id="rec-table" className="rec-table">
              {!stats ? (
                <tbody>
                  <tr>
                    <td className="left">
                      Run <code>python scripts/export_stats.py</code> to generate <code>public/stats.json</code>.
                    </td>
                  </tr>
                </tbody>
              ) : tab === 'bat' ? (
                <>
                  <thead>
                    <tr><th>Batter</th><th>Team</th><th>Runs</th><th>Balls</th><th>SR</th><th>Avg</th><th>4s</th><th>6s</th><th>Outs</th></tr>
                  </thead>
                  <tbody>
                    {rows.length ? shown.map(([id, p]) => {
                      const b = p.bat;
                      return (
                        <tr key={id}>
                          <th scope="row">
                            <span className="rec-player">
                              <Avatar player={id} name={p.name} teamKey={p.team} cls="sm" photos={photos} />
                              {p.name}
                            </span>
                          </th>
                          <td><span className="team-chip">{p.team.toUpperCase()}</span></td>
                          <td className="rec-num">{b.runs.toLocaleString()}</td>
                          <td>{b.faced.toLocaleString()}</td>
                          <td>{(100 * b.runs / b.faced).toFixed(1)}</td>
                          <td>{b.outs ? (b.runs / b.outs).toFixed(1) : '—'}</td>
                          <td>{b.fours.toLocaleString()}</td>
                          <td>{b.sixes.toLocaleString()}</td>
                          <td>{b.outs}</td>
                        </tr>
                      );
                    }) : (
                      <tr><td colSpan={9} className="left note">No matching batters.</td></tr>
                    )}
                  </tbody>
                </>
              ) : tab === 'bowl' ? (
                <>
                  <thead>
                    <tr><th>Bowler</th><th>Team</th><th>Wickets</th><th>Overs</th><th>Econ</th><th>No-balls</th><th>Wides</th><th className="left">How wickets fell</th></tr>
                  </thead>
                  <tbody>
                    {rows.length ? shown.map(([id, p]) => {
                      const b = p.bowl;
                      return (
                        <tr key={id}>
                          <th scope="row">
                            <span className="rec-player">
                              <Avatar player={id} name={p.name} teamKey={p.team} cls="sm" photos={photos} />
                              {p.name}
                            </span>
                          </th>
                          <td><span className="team-chip">{p.team.toUpperCase()}</span></td>
                          <td className="rec-num">{b.wickets}</td>
                          <td>{oversFmt(b.balls)}</td>
                          <td>{(6 * b.conceded / b.balls).toFixed(2)}</td>
                          <td>{b.noballs}</td>
                          <td>{b.wides}</td>
                          <td className="left"><KindPills kinds={b.kinds} /></td>
                        </tr>
                      );
                    }) : (
                      <tr><td colSpan={8} className="left note">No matching bowlers.</td></tr>
                    )}
                  </tbody>
                </>
              ) : (
                <>
                  <thead>
                    <tr><th>Ground</th><th>Matches</th><th>Runs / over</th><th>Avg 1st inns</th><th>Wkts / inns</th><th>No-balls / match</th><th>Wides / match</th><th className="left">How wickets fell</th></tr>
                  </thead>
                  <tbody>
                    {rows.length ? shown.map(g => (
                      <tr key={g.venue}>
                        <th scope="row">{g.venue}</th>
                        <td>{g.matches}</td>
                        <td className="rec-num">{g.rpo.toFixed(2)}</td>
                        <td>{g.avgFirst.toFixed(1)}</td>
                        <td>{g.wktsPerInns.toFixed(2)}</td>
                        <td>{g.nbPerMatch.toFixed(2)} <small className="note">({g.noballs})</small></td>
                        <td>{g.wdPerMatch.toFixed(2)} <small className="note">({g.wides})</small></td>
                        <td className="left"><KindPills kinds={g.kinds} /></td>
                      </tr>
                    )) : (
                      <tr><td colSpan={8} className="left note">No matching grounds.</td></tr>
                    )}
                  </tbody>
                </>
              )}
            </table>
          </div>
        </div>

        {rows.length > FIRST && (
          <button id="rec-more" className="quiet" type="button" aria-expanded={all} onClick={() => setAll(a => !a)}>
            {all ? `Show the first ${FIRST}` : `Show all ${rows.length}`}
          </button>
        )}

        {stats && (
          <p id="rec-note" className="note measure">
            {tab === 'bat'
              ? `Showing ${shown.length} of ${rows.length} batters from the ten IPL 2027 squads. Strike rate and average sorting filter to 60+ balls faced.`
              : tab === 'bowl'
                ? `Showing ${shown.length} of ${rows.length} bowlers from the ten IPL 2027 squads. Bowler wickets exclude run outs and retired dismissals. Economy sorting filters to 60+ legal balls.`
                : `Showing ${shown.length} of ${rows.length} grounds with 5+ IPL matches (renamed grounds merged, e.g. Bangalore/Bengaluru and Feroz Shah Kotla/Arun Jaitley). All dismissal types including run outs are counted on grounds.`}
          </p>
        )}
      </div>
    </section>
  );
}
