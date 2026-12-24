/* Live forecast for the IPL grounds from Open-Meteo: no key, free for non-commercial use, credit required. */
// Good enough for a forecast grid several kilometres wide, not for a map pin.
export const PLACES = {
  ahmedabad: [23.092, 72.597], bengaluru: [12.979, 77.599], chennai: [13.063, 80.279], delhi: [28.638, 77.243],
  dharamsala: [32.198, 76.326], guwahati: [26.145, 91.736], hyderabad: [17.406, 78.55], jaipur: [26.894, 75.803],
  kolkata: [22.565, 88.343], lucknow: [26.811, 81.017], mumbai: [18.939, 72.826], new_chandigarh: [30.8, 76.73],
};
export const AHEAD = 15;   // days the forecast reaches, today included

/** The date in India n days from now, as YYYY-MM-DD. */
export const dayIn = (n = 0, at = Date.now()) => new Date(at + n * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export function forecastUrl(ground, day) {
  const [latitude, longitude] = PLACES[ground];
  return `https://api.open-meteo.com/v1/forecast?${new URLSearchParams({
    latitude, longitude, timezone: 'Asia/Kolkata', start_date: day, end_date: day,
    current: 'temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m',
    hourly: 'temperature_2m,relative_humidity_2m,dew_point_2m,precipitation_probability,wind_speed_10m',
  })}`;
}

/** An evening match, 7 pm to 11 pm in India. Throws when the forecast has gaps. */
export function evening({ hourly: h, current }) {
  const hours = [19, 20, 21, 22, 23], at = (k, hrs = hours) => hrs.map(i => {
    if (!Number.isFinite(h[k]?.[i])) throw new Error(`No ${k} for ${i}:00`);
    return h[k][i];
  });
  const mean = a => Math.round(a.reduce((x, y) => x + y, 0) / a.length), temp = at('temperature_2m'), late = [21, 22, 23];
  // ponytail: rule of thumb (air close to its dew point, little wind), never checked against real matches; fit it if dew records turn up
  const t = at('temperature_2m', late), d = at('dew_point_2m', late), gap = Math.min(...t.map((x, i) => x - d[i])), still = mean(at('wind_speed_10m', late)) < 12;
  return {
    temp: [Math.round(Math.max(...temp)), Math.round(Math.min(...temp))],
    rain: Math.max(...at('precipitation_probability')), humidity: mean(at('relative_humidity_2m')), wind: mean(at('wind_speed_10m')),
    dew: gap <= 2.5 && still ? 'Likely' : gap <= 5 ? 'Possible' : 'Unlikely',
    now: Number.isFinite(current?.temperature_2m) ? current : null,
  };
}
