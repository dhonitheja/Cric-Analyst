import { useEffect, useState } from 'react';
import { PitchNote } from './PitchNote.jsx';
import { AHEAD, dayIn, evening, forecastUrl } from './weather.js';

const DEW = {
  Likely: 'A wet ball is harder to grip, so bowling second could be tougher.',
  Possible: 'Dew may settle late in the second innings.',
  Unlikely: 'The ball should stay dry.',
};

export function Weather({ ground, city }) {
  const [day, setDay] = useState(() => dayIn()), [got, setGot] = useState({}), [tries, setTries] = useState(0);
  const key = `${ground} ${day}`, w = got.key === key ? got : {};
  useEffect(() => {
    const stop = new AbortController();
    const load = () => fetch(forecastUrl(ground, day), { signal: stop.signal })
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(`Weather ${r.status}`))))
      .then(d => setGot({ key, ...evening(d) }))
      .catch(e => { if (e.name !== 'AbortError') { console.warn(e); setGot(g => (g.key === key && g.temp ? g : { key, failed: true })); } });
    load();
    const again = setInterval(() => { if (!document.hidden) load(); }, 15 * 60e3);
    return () => { stop.abort(); clearInterval(again); };
  }, [key, tries]);
  const now = day === dayIn() && w.now;
  return (
    <div className="weather">
      <h3>Weather in {city}</h3>
      <label className="against v-pick">
        Match day{' '}
        <input type="date" value={day} min={dayIn()} max={dayIn(AHEAD - 1)} onChange={e => { if (e.target.value && e.target.checkValidity()) setDay(e.target.value); }} />
      </label>
      <div role="status">
        {w.failed ? <p>The forecast did not load. <button type="button" className="linkish" onClick={() => { setGot({}); setTries(n => n + 1); }}>Try again</button></p>
          : !w.temp ? <p>Loading the forecast</p>
            : <>
              {now && <p>Now: {Math.round(now.temperature_2m)}°C, {now.relative_humidity_2m}% humidity, wind {Math.round(now.wind_speed_10m)} km/h, {now.precipitation > 0 ? 'raining' : 'no rain'}.</p>}
              <div className="kpi-strip" aria-label="Forecast from 7 pm to 11 pm">
                {[['7 pm to 11 pm', `${w.temp[0]} to ${w.temp[1]}°C`], ['Highest rain chance', `${w.rain}%`], ['Humidity', `${w.humidity}%`], ['Wind', `${w.wind} km/h`], ['Dew', w.dew]].map(([k, v]) => (
                  <div key={k} className="kpi-pill"><small>{k}</small><b>{v}</b></div>
                ))}
              </div>
              <p>{DEW[w.dew]}</p>
            </>}
      </div>
      <p className="note measure">
        Times are in India. Forecast by <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>, updated every 15 minutes. Dew is our own estimate from temperature, moisture and wind. The team sheet does not use any of this.
      </p>
      <PitchNote key={key} ground={ground} city={city} day={day} />
    </div>
  );
}
