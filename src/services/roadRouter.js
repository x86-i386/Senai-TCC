const { setTimeout: sleep } = require('node:timers/promises');

const publicRouter = 'https://router.project-osrm.org';
const baseUrl = (process.env.ROUTING_API_URL || publicRouter).replace(/\/+$/, '');
let nextPublicRequest = 0;

async function roadRoute(points, { timeoutMs = 8000, fetchImpl = global.fetch } = {}) {
  const coordinates = points.map((point) => `${Number(point.lng)},${Number(point.lat)}`).join(';');
  const url = `${baseUrl}/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=false`;
  const signal = AbortSignal.timeout(timeoutMs);
  if (baseUrl === publicRouter && fetchImpl === global.fetch) {
    const now = Date.now();
    const delay = Math.max(0, nextPublicRequest - now);
    if (delay >= timeoutMs) throw new Error('O serviço de rotas está ocupado.');
    nextPublicRequest = now + delay + 1050;
    if (delay) await sleep(delay, undefined, { signal });
  }
  const response = await fetchImpl(url, {
    signal,
    headers: { Accept: 'application/json', 'User-Agent': 'UrbanLink-Flow/1.0 (+https://github.com/x86-i386/Senai-TCC)' }
  });
  if (!response.ok) throw new Error(`Serviço de rotas respondeu ${response.status}.`);
  const payload = await response.json();
  const route = payload.routes?.[0];
  if (payload.code !== 'Ok' || !route?.geometry?.coordinates?.length ||
      route.legs?.length !== points.length - 1 ||
      ![route.distance, route.duration, ...route.legs.map((leg) => leg.distance)].every(Number.isFinite)) {
    throw new Error('O serviço não encontrou um trajeto viário.');
  }
  return {
    distanceKm: route.distance / 1000,
    drivingMinutes: route.duration / 60,
    legDistancesKm: route.legs.map((leg) => leg.distance / 1000),
    geometry: route.geometry.coordinates.map(([lng, lat]) => [lat, lng])
  };
}

module.exports = { roadRoute };
