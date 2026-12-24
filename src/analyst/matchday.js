/* Real teams beside the model's. Names come from another source, so they are matched to our squads by spelling. */
const words = n => n.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, '').split(' ').filter(Boolean);

/** Our id for a name: the same spelling, or the only player in the squad with that surname and first initial. */
export function findPlayer(players, name) {
  const w = words(name), all = Object.entries(players).map(([id, p]) => [id, words(p.name)]);
  const same = all.find(([, x]) => x.join('') === w.join(''));
  if (same) return same[0];
  const near = all.filter(([, x]) => x.at(-1) === w.at(-1) && x[0][0] === w[0]?.[0]);
  return near.length === 1 ? near[0][0] : null;
}

/** Whether a team bats first, or null before the toss. */
export const batsFirst = (m, team) => (m.toss ? (m.toss.won === team) === (m.toss.chose === 'bat') : null);

/** The named team against the model's twelve for the same toss (batting first until there is one). */
export function compare(data, m, team) {
  const got = m.named[m.teams.indexOf(team)], { players, sheets } = data.teams[team];
  const s = sheets[''][batsFirst(m, team) === false ? 'BOWL_FIRST' : 'BAT_FIRST'], model = [...s.xi, s.impact];
  if (!got) return { model, named: null };
  const read = names => names.map(name => { const id = findPlayer(players, name); return { id, name: players[id]?.name ?? name, picked: model.includes(id) }; });
  const xi = read(got.xi), subs = read(got.subs), seen = [...xi, ...subs].map(p => p.id);
  return { model, named: { xi, subs, starts: xi.filter(p => p.picked).length, missing: model.filter(id => !seen.includes(id)), unknown: [...xi, ...subs].filter(p => !p.id).map(p => p.name) } };
}

/** A made-up match, shown until real data is connected. */
export function sample(data) {
  const teams = ['mi', 'csk'];
  const named = teams.map((t, i) => {
    const { players, sheets } = data.teams[t], s = sheets[''][i ? 'BOWL_FIRST' : 'BAT_FIRST'];
    const rest = Object.keys(players).filter(p => players[p].rated && !s.xi.includes(p) && p !== s.impact).slice(0, 6), name = p => players[p].name;
    return { xi: [...s.xi.slice(0, 9), ...rest.slice(0, 2)].map(name), subs: [s.impact, ...rest.slice(2)].map(name) };
  });
  return { id: 'sample', starts: null, city: 'Mumbai', teams, toss: { won: 'csk', chose: 'bowl' }, named };
}
