import { useMemo, useRef, useState } from 'react';
import { fieldFor, phaseOf } from '../engine/fields.js';
import { Avatar } from '../shared/Avatar.jsx';
import { PHASES, PLAN, SHORT, START, THIN, auditField, surname } from './helpers.js';

export function FieldExplorer({
  data, photos, team, foe, side, phase, plan, match, score, customSpots, slowOverRate, has3d,
  onTeam, onFoe, onSide, onPhase, onPlan, onMatch, onScore, onCustomSpots, onSlowOverRate, onStartDuel, onSelectDuel, activeDuel,
}) {
  const other = side === team ? foe : team;
  const A = data.teams[side].players;
  const B = data.teams[other].players;
  const ipl = (b, w) => data.h2h[`${b}|${w}`];
  const all = (b, w) => data.h2hAll[`${b}|${w}`] ?? ipl(b, w);

  const can = useMemo(() => [
    data.teams[side].batters.filter(p => A[p].hand),
    Object.keys(B).filter(p => B[p].kind).sort((x, y) => (B[y].world ?? B[y]).bowlN - (B[x].world ?? B[x]).bowlN),
  ], [data, side, A, B]);

  const bowlers = useMemo(() => can[1].filter(w => can[0].some(b => all(b, w))), [can, data]);
  const met = useMemo(() => can[0].filter(b => bowlers.some(w => all(b, w))), [can, bowlers, data]);

  const defaultPair = useMemo(() => {
    const pairs = met.flatMap(b => bowlers.filter(w => all(b, w)).map(w => [b, w]));
    pairs.sort((x, y) => all(...y)[0] - all(...x)[0]);
    return pairs[0] ?? [can[0][0], can[1][0]];
  }, [met, bowlers, can, data]);

  const bId = activeDuel && can[0].includes(activeDuel[0]) ? activeDuel[0] : defaultPair[0];
  const wId = activeDuel && can[1].includes(activeDuel[1]) ? activeDuel[1] : defaultPair[1];
  const q = A[bId];
  const r = B[wId];

  const [scoreError, setScoreError] = useState('');
  const [dragIdx, setDragIdx] = useState(-1);
  const svgRef = useRef(null);
  const fieldGridRef = useRef(null);

  const plans = Object.keys(PLAN).filter(k => r.kind === 'pace' || k === '' || k === 'wide');
  const activePlan = plans.includes(plan) ? plan : '';

  const { move, mode, rated, why, spots: baseSpots } = fieldFor(data.fields, q, r, {
    phase,
    plan: activePlan,
    match: match ? { ...score, chase: match === 'chase' } : '',
  });
  const left = q.hand === 'L';
  const activeSpots = customSpots ?? baseSpots;
  const audit = auditField(activeSpots, left, phase, slowOverRate);
  const thin = [(q.world ?? q).batN < THIN && q.name, (r.world ?? r).bowlN < THIN && r.name].filter(Boolean);
  const turnNote = activePlan || move === 'pace' ? '' : `, so the ball mostly turns ${move === 'in' ? 'in to' : 'away from'} the bat`;
  const ratingNote = {
    attack: 'The ratings favour the bowler more than most pairings.',
    standard: 'The ratings are close to a typical pairing.',
    defend: 'The ratings favour the batter more than most pairings.',
  }[rated];
  const situationNote = why.length ? (mode !== rated ? ` However, ${why.join(' ')}` : ` ${why.join(' ')}`) : '';

  const iplRec = ipl(bId, wId);
  const allRec = all(bId, wId);
  const missingHand = [...Object.values(A), ...Object.values(B)].filter(x => !x.hand).map(x => x.name);
  const missingBowl = Object.values(B).filter(x => !x.kind && (x.bowls || x.balls >= 30 || (x.world?.balls ?? 0) >= 60)).map(x => x.name);
  const missingParts = [];
  if (missingHand.length) missingParts.push(`no batting hand on file: ${new Intl.ListFormat('en-GB').format(missingHand)}`);
  if (missingBowl.length) missingParts.push(`no bowling style on file: ${new Intl.ListFormat('en-GB').format(missingBowl)}`);

  const outRows = audit.rows.filter(p => p.out);
  const ringRows = audit.rows.filter(p => !p.out);
  const keepZ = r.kind === 'pace' ? -17.5 : -12.2;
  const isCatcher = p => data.fields.catchers.includes(p.name);
  const legDir = left ? -1 : 1;
  const beside = { keeper: legDir, bowler: legDir, 'extra cover': -legDir, 'short leg': legDir };
  const badLeg = audit.behindLeg > 2;

  const updateScoreField = (key, raw, min, max) => {
    if (raw === '') return;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < min || n > max) {
      setScoreError(`Using the last valid value for: ${key} (${min}\u2013${max}).`);
      return;
    }
    setScoreError('');
    const next = { ...score, [key]: n };
    onScore(next);
    if (key === 'over') onPhase(phaseOf(n));
    onCustomSpots(null);
  };

  const toSvgPt = e => {
    const rect = svgRef.current.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * 146 - 73,
      y: ((e.clientY - rect.top) / rect.height) * 146 - 73,
    };
  };

  const handlePointerDown = (e, idx) => {
    e.preventDefault();
    e.stopPropagation();
    setDragIdx(idx);
    if (!customSpots) onCustomSpots(baseSpots.map(s => ({ ...s })));
    svgRef.current?.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = e => {
    if (dragIdx < 0) return;
    const pt = toSvgPt(e);
    const rLen = Math.hypot(pt.x, pt.y);
    const maxR = 64.5;
    const k = rLen > maxR ? maxR / rLen : 1;
    const x = Math.round(pt.x * k * 10) / 10;
    let z = Math.round(pt.y * k * 10) / 10;
    if (Math.hypot(x, z + 8.75) < 4) z = -12.75;
    const base = customSpots ?? baseSpots;
    const next = base.map((s, i) => (i === dragIdx ? { ...s, x, z, moved: true } : s));
    onCustomSpots(next);
  };

  const handlePointerUp = () => {
    if (dragIdx >= 0) setDragIdx(-1);
  };

  const renderDot = (x, z, name, cls, idx = -1) => {
    const s = Math.sign(x);
    const isFar = Math.abs(x) > 40;
    const isBack = name === 'slip' || name === 'short third' || name === 'short fine leg';
    const dragged = idx >= 0 && activeSpots[idx]?.moved;
    const [tx, tz, end] = dragged ? [x, z + 5.8, 0]
      : name === 'slip' ? [x, z - 3.3, 0]
        : name === 'gully' ? [x - legDir * 2.4, z + 2.0, -legDir]
          : isBack ? [x - 4 * s, z - 3.2, s]
            : name === 'square leg' ? [x + legDir * 2.9, z + 1.2, legDir]
              : name === 'cover' ? [x - legDir * 3.0, z + 1.2, -legDir]
                : name === 'midwicket' ? [x + legDir * 0.5, z + 6.0, 0]
                  : name === 'bowler' ? [x + legDir * 3.1, z + 3.4, legDir]
                    : name in beside ? [x + 3.1 * beside[name], z + (name === 'keeper' ? 1.4 : name === 'short leg' ? 1.2 : 3.2), beside[name]]
                      : isFar ? [71.5 * s, z + 6.4, -s]
                        : [x, z + (z < -45 ? 7 : 6.4), 0];
    return (
      <g
        key={idx >= 0 ? `f-${idx}` : name}
        className={`${cls}${dragIdx === idx ? ' dragging' : ''}`}
        onPointerDown={idx >= 0 ? e => handlePointerDown(e, idx) : undefined}
      >
        <circle cx={x} cy={z} r="2" />
        <text x={tx} y={tz} textAnchor={end ? (end > 0 ? 'start' : 'end') : 'middle'}>{name}</text>
      </g>
    );
  };

  const teams = Object.keys(data.teams);
  const recordLine = (label, rec) => (
    <span>
      <i>{label}</i> {rec[1]} runs off {rec[0]} {rec[0] === 1 ? 'ball' : 'balls'}, SR {(100 * rec[1] / rec[0]).toFixed(1)}
      {rec[2] ? `, avg ${(rec[1] / rec[2]).toFixed(1)}` : ''}, out {rec[2] === 0 ? 'never' : rec[2] === 1 ? 'once' : `${rec[2]} times`}.
      {rec[0] < 20 ? ' Low sample.' : ''}
    </span>
  );

  return (
    <section id="duels" className="band">
      <div className="wrap">
        <div className="scene">
        <h2>Set the field</h2>
        <p className="measure">Pick any batter and bowler to see where all eleven fielders could stand.</p>
        </div>
        <div className="slab">
        <div className="matchup-bar">
          <label className="against">
            Your team{' '}
            <select id="duel-team" value={team} onChange={e => onTeam(e.target.value)}>
              {teams.map(k => <option key={k} value={k}>{data.teams[k].name}</option>)}
            </select>
          </label>
          <span className="vs-badge" aria-hidden="true">vs</span>
          <label className="against">
            Against{' '}
            <select id="foe" value={foe} onChange={e => onFoe(e.target.value)}>
              {teams.filter(k => k !== team).map(k => <option key={k} value={k}>{data.teams[k].name}</option>)}
            </select>
          </label>
          <div className="seg" id="side" role="group" aria-label="Batting side">
            {[team, foe].map(k => (
              <button key={k} type="button" aria-pressed={side === k} onClick={() => onSide(k)}>
                {SHORT[k]} batting
              </button>
            ))}
          </div>
        </div>

        <div className="field-grid" ref={fieldGridRef}>
          <div className="field-controls">
            <div className="picks">
              <label>
                Batter
                <select id="batter" value={bId} onChange={e => onSelectDuel(e.target.value, wId)}>
                  {can[0].map(p => <option key={p} value={p}>{A[p].name}</option>)}
                </select>
              </label>
              <label>
                Bowler
                <select id="bowler" value={wId} onChange={e => onSelectDuel(bId, e.target.value)}>
                  {can[1].map(p => <option key={p} value={p}>{B[p].name}</option>)}
                </select>
              </label>
            </div>

            <div id="duel" className="duel duel-card" role="status">
              <div className="duel-heads">
                <Avatar player={bId} name={q.name} teamKey={side} cls="md" photos={photos} />
                <span className="duel-vs" aria-hidden="true">vs</span>
                <Avatar player={wId} name={r.name} teamKey={other} cls="md" photos={photos} />
                {allRec && (
                  <span className={`trust-badge ${allRec[0] >= 20 ? 'ok' : 'low'}`}>
                    {allRec[0] >= 20 ? 'High sample' : 'Low sample'} · {allRec[0]}b
                  </span>
                )}
              </div>
              <b>{q.name} against {r.name}</b>
              {!allRec ? (
                <span>They have not met in the IPL or any other T20 we have.</span>
              ) : (
                <>
                  {iplRec ? recordLine('IPL', iplRec) : <span><i>IPL</i> They have not met.</span>}
                  {iplRec && iplRec[0] === allRec[0]
                    ? <span><i>All T20s</i> The same: they have met only in the IPL.</span>
                    : recordLine('All T20s', allRec)}
                </>
              )}
            </div>

            <div className="control-group">
              <div className="phase-head">
                <span className="field-label">Phase of innings</span>
                {match && <span id="phase-hint" className="note">Driven by overs below</span>}
              </div>
              <div className="seg" id="phase" role="group" aria-label="Part of the innings">
                {PHASES.map(([k, n]) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={phase === k}
                    disabled={Boolean(match)}
                    onClick={() => {
                      onPhase(k);
                      onScore({ ...score, over: START[k] });
                      onCustomSpots(null);
                    }}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div className="picks extra">
              <label>
                Match situation
                <select
                  id="match"
                  value={match}
                  onChange={e => {
                    const nextVal = e.target.value;
                    if (!match) {
                      const ov = START[phase];
                      onScore({ ...score, over: ov, runs: 8 * ov, wickets: Math.round(ov / 5) });
                    }
                    onMatch(nextVal);
                    setScoreError('');
                    onCustomSpots(null);
                  }}
                >
                  <option value="">Not set</option>
                  <option value="first">Batting first</option>
                  <option value="chase">Chasing</option>
                </select>
              </label>
              <label>
                Bowling plan
                <select id="plan" value={activePlan} onChange={e => { onPlan(e.target.value); onCustomSpots(null); }}>
                  {plans.map(k => <option key={k} value={k}>{PLAN[k]}</option>)}
                </select>
              </label>
            </div>

            {match && (
              <div id="score" className="score">
                <label>Overs <input id="s-over" type="number" inputMode="numeric" min={0} max={19} value={score.over} onChange={e => updateScoreField('over', e.target.value, 0, 19)} /></label>
                <label>Score <input id="s-runs" type="number" inputMode="numeric" min={0} max={350} value={score.runs} onChange={e => updateScoreField('runs', e.target.value, 0, 350)} /></label>
                <label>Wickets <input id="s-wickets" type="number" inputMode="numeric" min={0} max={9} value={score.wickets} onChange={e => updateScoreField('wickets', e.target.value, 0, 9)} /></label>
                {match === 'chase' && (
                  <label id="s-target-box">Target <input id="s-target" type="number" inputMode="numeric" min={1} max={350} value={score.target} onChange={e => updateScoreField('target', e.target.value, 1, 350)} /></label>
                )}
                <label className="tick">
                  <input id="s-fresh" type="checkbox" checked={score.fresh} onChange={e => { onScore({ ...score, fresh: e.target.checked }); onCustomSpots(null); }} />
                  {' '}The batter has just come in
                </label>
                {scoreError && <p id="s-error" className="score-error" role="alert">{scoreError}</p>}
              </div>
            )}

            <p id="why" className="why" role="status">
              <b>{{ attack: 'Attacking field', standard: 'Balanced field', defend: 'Defensive field' }[mode]}{customSpots ? ' (custom)' : ''}</b>{' '}
              {r.style} to a {left ? 'left' : 'right'}-hander{turnNote}. {ratingNote}{situationNote}{' '}
              {{ attack: 'This field looks for wickets.', standard: 'This field balances wickets and runs.', defend: 'This field saves boundaries.' }[mode]}
              {{ '': '', yorkers: ' Yorkers get hit straight or squeezed behind the wicket, so fielders cover those areas.', short: ' Short balls get pulled, hooked or top-edged, so fielders go deep on the leg side.', wide: ' With the ball wide outside off, most fielders are on the off side.', slower: ' Slower balls get mistimed high, straight or to the leg side, so fielders wait there.' }[activePlan]}
              {thin.length ? ` There is little recent T20 data on ${thin.join(' or ')}, so treat this as a starting point.` : ''}
            </p>

            <dl id="places" className="places">
              <div><dt>Inside the circle</dt><dd>{ringRows.map(p => p.name).join(', ')}, plus the bowler and wicketkeeper</dd></div>
              <div><dt>On the boundary</dt><dd>{outRows.map(p => p.name).join(', ')} <small>({audit.out} of the {audit.maxOut} allowed)</small></dd></div>
            </dl>

            <div id="places-list" className="places-list" aria-label="Nine fielders and distances">
              {audit.rows.map((p, i) => (
                <div key={i} className={`f-row${p.out ? ' out' : ''}${p.moved ? ' moved' : ''}`}>
                  <b>{p.name}</b>
                  <span>{Math.round(p.dist)}m · {p.out ? 'Deep' : 'Ring'}</span>
                </div>
              ))}
            </div>

            <div className="cta-row">
              {has3d && (
                <button id="faceoff-start" className="solid" type="button" onClick={() => onStartDuel(bId, wId, activeSpots, { move, mode, rated, why })}>
                  See this field in 3D
                </button>
              )}
              {(customSpots || !audit.isLegal) && (
                <button
                  id="field-reset"
                  className={`quiet${!audit.isLegal ? ' urgent' : ''}`}
                  type="button"
                  onClick={() => onCustomSpots(null)}
                >
                  Reset field
                </button>
              )}
            </div>
            {missingParts.length > 0 && (
              <p id="no-style" className="note">Omitted from one or both lists — {missingParts.join('; ')}.</p>
            )}
          </div>

          <figure className="map-card">
            <div className="field-hud-bar">
              <div id="field-hud" className="field-hud" role="status" aria-live="polite">
                {[
                  ['Outfield 9/9', true],
                  [`Outside 30y ${audit.out}/${audit.maxOut}`, audit.out <= audit.maxOut],
                  [`Leg side ${audit.leg}/5`, audit.leg <= 5],
                  [`Behind leg ${audit.behindLeg}/2`, audit.behindLeg <= 2],
                ].map(([txt, ok]) => (
                  <span key={txt} className={`law-pill${ok ? '' : ' bad'}`}>{txt}</span>
                ))}
              </div>
              <label className="penalty-toggle">
                <input id="field-penalty" type="checkbox" checked={slowOverRate} onChange={e => onSlowOverRate(e.target.checked)} />
                {' '}Slow over-rate (max 4 out)
              </label>
            </div>
            {!audit.isLegal && (
              <div id="field-warn" className="field-warn" role="alert">
                <strong>Illegal field placement (no-ball risk)</strong>
                {audit.violations.map((v, i) => <div key={i}>{v}</div>)}
              </div>
            )}
            <div className="map-legend" aria-hidden="true">
              <span><i className="mk catch" />Catching</span>
              <span><i className="mk field" />Fielder (drag to move)</span>
              <span><i className="mk bat" />Batter</span>
              <span><i className="mk ring" />30-yd circle</span>
            </div>
            <svg
              id="map"
              ref={svgRef}
              className="map"
              viewBox="-73 -73 146 146"
              role="img"
              aria-labelledby="map-title"
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            >
              <title id="map-title">Field for {q.name} against {r.name}: {activeSpots.map(p => p.name).join(', ')}</title>
              <circle className="grass" r="70" />
              <circle className="rope" r="66" />
              <defs><clipPath id="ground-clip"><circle r="66" /></clipPath></defs>
              <path className="mow" d="M-66 -56H66V-42H-66ZM-66 -30H66V-16H-66ZM-66 -2H66V12H-66ZM-66 26H66V40H-66Z" clipPath="url(#ground-clip)" />
              {badLeg && (
                <>
                  <rect className="leg-zone" x={left ? -66 : 0} y="-66" width="66" height="57.25" clipPath="url(#ground-clip)" />
                  <line className="crease-ref" x1="-66" y1="-8.75" x2="66" y2="-8.75" />
                </>
              )}
              <path className={`circle${audit.out > audit.maxOut ? ' bad' : ''}`} d="M-27.43 -10.06A27.43 27.43 0 0 1 27.43 -10.06V10.06A27.43 27.43 0 0 1 -27.43 10.06Z" />
              <rect className="strip" x="-1.52" y="-10.6" width="3.04" height="21.2" />
              <line className="crease" x1="-1.9" y1="-8.8" x2="1.9" y2="-8.8" />
              <line className="crease" x1="-1.9" y1="8.8" x2="1.9" y2="8.8" />
              <rect className="stump" x="-.36" y="-10.1" width=".72" height=".3" />
              <rect className="stump" x="-.36" y="9.8" width=".72" height=".3" />
              <text className="side" x={left ? 40 : -40} y="-26" textAnchor="middle">Off side</text>
              <text className="side" x={left ? -40 : 40} y="-26" textAnchor="middle">Leg side</text>
              {audit.rows.map((p, i) => renderDot(p.x, p.z, p.name, `fielder${isCatcher(p) ? ' catch' : ''}${p.behindLeg && badLeg ? ' bad' : ''}`, i))}
              {renderDot(left ? 0.5 : -0.5, keepZ, 'keeper', 'keep')}
              {renderDot(0, 13, 'bowler', '')}
              <g className="bat"><rect x="-1.6" y="-10.4" width="3.2" height="3.2" rx=".6" /></g>
            </svg>
          </figure>
        </div>

        <p className="note measure">
          These are ordinary coaching fields, chosen by how the ball moves to this batter, the part of the innings and how the two players&apos; ratings compare. Those ratings use T20 internationals and 19 leagues, not only the IPL. A match situation or bowling plan you enter then changes them by simple rules. Our data has no shot directions or bowling plans, so the field cannot show where a particular batter likes to hit.
        </p>

        <h3>Who has met whom</h3>
        <div className="table-intro">
          <p className="measure">
            Runs scored, with balls faced in brackets, and a cross for each time the bowler got them out. &quot;IPL&quot; is the IPL only. &quot;All&quot; adds T20 internationals and 18 other leagues, and is shown when it has more. Pairs who never met in the IPL show &quot;All&quot; alone. Select a cell to inspect its field.
          </p>
          <div className="sample-legend" aria-hidden="true">
            <span><i className="cell-key firm" />20+ balls</span>
            <span><i className="cell-key faint hatched" />Low sample (&lt;20)</span>
          </div>
        </div>
        <div className="table-card">
          <div className="scroll" tabIndex={0} role="region" aria-label="Batter against bowler records">
            <table id="matrix" className="matrix">
              <thead>
                <tr>
                  <td />
                  {bowlers.map(w => <th key={w} scope="col">{surname(w, B)}</th>)}
                </tr>
              </thead>
              <tbody>
                {met.map(b => (
                  <tr key={b}>
                    <th scope="row">{A[b].name}</th>
                    {bowlers.map(w => {
                      const i = ipl(b, w);
                      const t = all(b, w);
                      if (!t) return <td key={w} />;
                      const renderCell = (lbl, rec) => (
                        <span>
                          <small>{lbl}</small> {rec[1]} <small>({rec[0]})</small>
                          {rec[2] > 0 && <em aria-label={`out ${rec[2]}`}>{rec[2] > 3 ? `${rec[2]}\u00d7` : '\u00d7'.repeat(rec[2])}</em>}
                        </span>
                      );
                      return (
                        <td key={w}>
                          <button
                            type="button"
                            className={t[0] >= 20 ? 'firm' : 'faint'}
                            aria-pressed={b === bId && w === wId}
                            onClick={() => {
                              onSelectDuel(b, w);
                              fieldGridRef.current?.scrollIntoView();
                            }}
                          >
                            {i && renderCell('IPL', i)}
                            {!(i && i[0] === t[0]) && renderCell('All', t)}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <p className="note measure">
          This is history, not a forecast. In our tests, past meetings barely predicted the next one, so they do not affect the team above.
        </p>
        </div>
      </div>
    </section>
  );
}
