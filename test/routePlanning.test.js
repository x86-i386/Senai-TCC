const test = require('node:test');
const assert = require('node:assert/strict');
const { planRoute } = require('../src/services/routePlanning');

const options = { averageSpeed:29, serviceMinutes:7, slaMinutes:180, emissionFactor:0.192 };
const origin = { name:'Sé', lat:-23.55008, lng:-46.63408 };
const near = { name:'Paulista', lat:-23.5628, lng:-46.6543 };
const far = { name:'Vila Madalena', lat:-23.5464, lng:-46.6905 };
const destination = { name:'Pinheiros', lat:-23.5653, lng:-46.6941 };
const road = (points, distanceKm, drivingMinutes) => ({
  distanceKm, drivingMinutes,
  legDistancesKm: points.slice(1).map(() => distanceKm / (points.length - 1)),
  geometry: points.map(({lat, lng}) => [lat, lng])
});

test('uma sequência fixa tem emissões totais e economia zero', async () => {
  let calls = 0;
  const result = await planRoute(origin, [near], destination, options, {
    router: async (points) => { calls++; return road(points, 10, 24); }
  });
  assert.equal(calls, 1);
  assert.equal(result.comparisonMode, 'same-order');
  assert.equal(result.distanceKm, result.baselineDistanceKm);
  assert.equal(result.durationMinutes, 38);
  assert.equal(result.estimatedCo2Kg, 1.92);
  assert.equal(result.savedDistanceKm, 0);
  assert.equal(result.savedMinutes, 0);
  assert.equal(result.co2SavedKg, 0);
});

test('compara distância, tempo e CO₂ com a ordem informada pelas ruas', async () => {
  const result = await planRoute(origin, [far, near], destination, options, {
    router: async (points) => points[1].name === far.name ? road(points, 18, 29) : road(points, 12, 19)
  });
  assert.deepEqual(result.orderedStops.map((stop) => stop.name), [near.name, far.name, destination.name]);
  assert.equal(result.baselineDistanceKm, 18);
  assert.equal(result.baselineDurationMinutes, 50);
  assert.equal(result.distanceKm, 12);
  assert.equal(result.savedDistanceKm, 6);
  assert.equal(result.savedMinutes, 10);
  assert.equal(result.estimatedCo2Kg, 2.3);
  assert.equal(result.co2SavedKg, 1.15);
});

test('mantém a ordem informada se o caminho sugerido for mais longo pelas ruas', async () => {
  const result = await planRoute(origin, [far, near], destination, options, {
    router: async (points) => points[1].name === far.name ? road(points, 12, 19) : road(points, 18, 29)
  });
  assert.deepEqual(result.orderedStops.map((stop) => stop.name), [far.name, near.name, destination.name]);
  assert.equal(result.distanceKm, 12);
  assert.equal(result.co2SavedKg, 0);
  assert.equal(result.comparison.selectedOrder, 'original');
  assert.equal(result.comparison.alternativeDistanceKm, 18);
});

test('compara uma ordem alternativa mesmo quando a sugestão por proximidade mantém as paradas', async () => {
  const result = await planRoute(origin, [near, far], destination, options, {
    router: async (points) => points[1].name === near.name ? road(points, 18, 29) : road(points, 12, 19)
  });
  assert.deepEqual(result.orderedStops.map((stop) => stop.name), [far.name, near.name, destination.name]);
  assert.equal(result.baselineDistanceKm, 18);
  assert.equal(result.comparison.selectedOrder, 'alternative');
  assert.equal(result.comparison.alternativeDistanceKm, 12);
  assert.equal(result.savedMinutes, 10);
  assert.equal(result.savedDistanceKm, 6);
});

test('mantém a rota viária e diferencia uma comparação indisponível de zero', async () => {
  for (const unavailable of [near, far]) {
    const result = await planRoute(origin, [far, near], destination, options, {
      router: async (points) => {
        if (points[1].name === unavailable.name) throw new Error('Roteador indisponível');
        return road(points, 12, 19);
      }
    });
    assert.equal(result.comparisonMode, 'unavailable');
    assert.equal(result.routingMode, 'road');
    assert.equal(result.estimatedCo2Kg, 2.3);
    assert.equal(result.savedDistanceKm, null);
    assert.equal(result.co2SavedKg, null);
    assert.ok(result.geometry.length > 0);
  }
});
