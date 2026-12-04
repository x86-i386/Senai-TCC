const { optimizeRoute } = require('./optimizer');
const { roadRoute } = require('./roadRouter');

const round = (value) => Number(value.toFixed(2));

function roadMetrics(road, baseline, options, comparisonMode) {
  const serviceMinutes = options.serviceMinutes * road.stops.length;
  const durationMinutes = Math.round(road.drivingMinutes + serviceMinutes);
  const baselineDurationMinutes = baseline ? Math.round(baseline.drivingMinutes + serviceMinutes) : null;
  const compared = baseline && comparisonMode !== 'unavailable';
  const savedDistance = compared ? Math.max(0, baseline.distanceKm - road.distanceKm) : null;
  return {
    algorithm: 'vizinho-mais-proximo-com-roteamento-viario',
    routingMode: 'road',
    comparisonMode,
    geometry: road.geometry,
    orderedStops: road.stops.map((stop, index) => ({ ...stop, legDistanceKm: round(road.legDistancesKm[index]) })),
    distanceKm: round(road.distanceKm),
    durationMinutes,
    baselineDistanceKm: baseline ? round(baseline.distanceKm) : null,
    baselineDurationMinutes,
    savedDistanceKm: savedDistance === null ? null : round(savedDistance),
    savedMinutes: compared ? Math.max(0, baselineDurationMinutes - durationMinutes) : null,
    estimatedCo2Kg: round(road.distanceKm * options.emissionFactor),
    co2SavedKg: savedDistance === null ? null : round(savedDistance * options.emissionFactor),
    emissionFactor: options.emissionFactor,
    serviceLevel: durationMinutes <= options.slaMinutes ? 'DENTRO_DO_SLA' : 'RISCO_DE_ATRASO'
  };
}

async function planRoute(origin, stops, destination, options, { router = roadRoute, useRoad = true } = {}) {
  const originalStops = (destination ? [...stops, destination] : stops)
    .map((stop, originalIndex) => ({ ...stop, originalIndex }));
  const estimate = optimizeRoute(origin, stops, options, destination);
  const sameOrder = estimate.orderedStops.every((stop, index) => stop.originalIndex === index);
  const fallback = {
    ...estimate,
    routingMode: useRoad ? 'estimated-fallback' : 'estimated-test',
    comparisonMode: sameOrder ? 'same-order' : 'estimated',
    emissionFactor: options.emissionFactor
  };
  if (!useRoad) return fallback;

  const loadRoad = async (order) => ({ ...await router([origin, ...order]), stops:order });
  if (sameOrder) {
    try {
      const road = await loadRoad(originalStops);
      return roadMetrics(road, road, options, 'same-order');
    } catch (error) {
      console.warn('Roteamento viário indisponível:', error.message);
      return fallback;
    }
  }

  const [original, suggested] = await Promise.allSettled([
    loadRoad(originalStops), loadRoad(estimate.orderedStops)
  ]);
  if (original.status === 'rejected' && suggested.status === 'rejected') {
    console.warn('Roteamento viário indisponível:', original.reason.message);
    return fallback;
  }
  if (original.status === 'rejected' || suggested.status === 'rejected') {
    const available = original.status === 'fulfilled' ? original.value : suggested.value;
    const baseline = original.status === 'fulfilled' ? original.value : null;
    return roadMetrics(available, baseline, options, 'unavailable');
  }

  const a = original.value;
  const b = suggested.value;
  const shorter = b.distanceKm < a.distanceKm || (b.distanceKm === a.distanceKm && b.drivingMinutes < a.drivingMinutes);
  return roadMetrics(shorter ? b : a, a, options, 'road');
}

module.exports = { planRoute };
