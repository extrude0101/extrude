/* ==========================================================================
   EXTRUDE — Live Site Weather / Wind / Solar Connector (Open-Meteo, Free)
   No API key required. Fetches real prevailing wind direction, speed (m/s),
   and outdoor air temperature (°C) for any city to seed 2D LBM, 3D CFD, and
   the Pareto cross-ventilation optimizer. Falls back cleanly when offline.
   ========================================================================== */
(function (root) {
  'use strict';

  const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const degToCompass = (deg) => COMPASS[Math.round(((deg % 360) + 360) % 360 / 45) % 8];

  async function fetchCityWeather(query) {
    const q = String(query || '').trim();
    if (!q) throw new Error('Enter a city name');

    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=en&format=json`
    );
    if (!geoRes.ok) throw new Error(`Geocoding HTTP ${geoRes.status}`);
    const geo = await geoRes.json();
    const hit = geo && geo.results && geo.results[0];
    if (!hit) throw new Error(`City "${q}" not found`);

    const wxRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${hit.latitude}&longitude=${hit.longitude}&current=temperature_2m,wind_speed_10m,wind_direction_10m&wind_speed_unit=ms`
    );
    if (!wxRes.ok) throw new Error(`Weather HTTP ${wxRes.status}`);
    const wx = await wxRes.json();
    const cur = wx && wx.current;
    if (!cur) throw new Error('No current wind data');

    const windDegRaw = Number(cur.wind_direction_10m) || 0;
    const windDegSnapped = (Math.round(windDegRaw / 45) * 45) % 360;
    const windMs = Math.max(0.4, Math.min(8.0, Number(cur.wind_speed_10m) || 1.5));
    const tempC = Number(cur.temperature_2m);

    return {
      city: hit.name,
      country: hit.country_code || '',
      lat: hit.latitude,
      lon: hit.longitude,
      tempC: Number.isFinite(tempC) ? tempC : 24,
      windMs,
      windDegRaw,
      windDegSnapped,
      windCompass: degToCompass(windDegRaw)
    };
  }

  const api = { fetchCityWeather, degToCompass };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EXTRUDE_WEATHER = api;
})(typeof window !== 'undefined' ? window : globalThis);
