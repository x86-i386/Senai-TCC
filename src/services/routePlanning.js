const { optimizeRoute } = require('./optimizer');
const { roadRoute } = require('./roadRouter');

const round = (value) => Number(value.toFixed(2));

function roadMetrics(road, baseline, options, comparisonMode, alternative = null) {
  const serviceMinutes = options.serviceMinutes * road.stops.length;
  const durationMinutes = Math.round(road.drivingMinutes + serviceMinutes);
  const baselineDurationMinutes = baseline ? Math.round(baseline.drivingMinutes + serviceMinutes) : null;
  const compared = baseline && comparisonMode !== 'unavailable';
  const savedDistance = compared ? Math.max(0, baseline.distanceKm - road.distanceKm) : null;
  return {
    algorithm: 'comparacao-de-sequencias-viarias',
    routingMode: 'road',
    comparisonMode,
    geometry: road.geometry,
    orderedStops: road.stops.map((stop, index) => ({ ...stop, legDistanceKm: round(road.legDistancesKm[index]) })),
    distanceKm: round(road.distanceKm),
    durationMinutes,
    baselineDistanceKm: baseline ? round(baseline.distanceKm) : null,
    baselineDurationMinutes,
    comparison: alternative ? {
      selectedOrder: road === alternative ? 'alternative' : 'original',
      alternativeDistanceKm: round(alternative.distanceKm),
      alternativeDurationMinutes: Math.round(alternative.drivingMinutes + serviceMinutes),
      alternativeEstimatedCo2Kg: round(alternative.distanceKm * options.emissionFactor)
    } : null,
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
  if (stops.length < 2) {
    try {
      const road = await loadRoad(originalStops);
      return roadMetrics(road, road, options, 'same-order');
    } catch (error) {
      console.warn('Roteamento viário indisponível:', error.message);
      return fallback;
    }
  }

  // Uma sugestão igual à ordem de entrada ainda pode ter uma alternativa viária melhor.
  const reversedStops = () => {
    const intermediateStops = originalStops.slice(0, stops.length).reverse();
    return destination ? [...intermediateStops, originalStops.at(-1)] : intermediateStops;
  };
  const alternativeStops = sameOrder ? reversedStops() : estimate.orderedStops;
  const [original, suggested] = await Promise.allSettled([
    loadRoad(originalStops), loadRoad(alternativeStops)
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
  return roadMetrics(shorter ? b : a, a, options, 'road', b);
}

module.exports = { planRoute };
