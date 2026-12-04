const headers = {
  Accept: 'application/json',
  'User-Agent': 'UrbanLink-Flow/1.0 (+https://github.com/x86-i386/Senai-TCC)'
};
const geocoderUrl = process.env.GEOCODING_API_URL || 'https://photon.komoot.io/api/';

const providers = [
  {
    url: (cep) => `https://cep.awesomeapi.com.br/json/${cep}`,
    missing: (data) => data.code === 'not_found',
    parse: (data) => [data.address, data.district, data.city, data.state, data.lat, data.lng]
  },
  {
    url: (cep) => `https://brasilapi.com.br/api/cep/v2/${cep}`,
    // A BrasilAPI também devolve 404 quando seus serviços estão indisponíveis.
    missing: (data) => data.type === 'not_found',
    parse: (data) => [data.street, data.neighborhood, data.city, data.state,
      data.location?.coordinates?.latitude, data.location?.coordinates?.longitude]
  },
  {
    url: (cep) => `https://viacep.com.br/ws/${cep}/json/`,
    missing: (data) => data.erro === true || data.erro === 'true',
    parse: (data) => [data.logradouro, data.bairro, data.localidade, data.uf, null, null, data.estado]
  }
];

function normalizeCep(value) {
  return String(value || '').replace(/\D/g, '');
}

function coordinate(value, limit) {
  if (value == null || (typeof value === 'string' && !value.trim())) return null;
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const number = Number(value);
  return Number.isFinite(number) && Math.abs(number) <= limit ? number : null;
}

function cepError(message, status) {
  return Object.assign(new Error(message), { status, expose: true });
}

function normalizeName(value) {
  return String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase();
}

function streetCandidates(features, address) {
  const { street, neighborhood, city, stateName } = address;
  const matches = [];
  for (const { properties = {}, geometry } of features) {
    if (properties.countrycode !== 'BR' ||
        normalizeName(properties.city) !== normalizeName(city) ||
        normalizeName(properties.state) !== normalizeName(stateName)) continue;
    const streetMatches = [properties.street, properties.name].some((name) => normalizeName(name) === normalizeName(street));
    if (!streetMatches || geometry?.type !== 'Point') continue;
    const [lng, lat] = geometry.coordinates || [];
    const latitude = coordinate(lat, 90);
    const longitude = coordinate(lng, 180);
    if (latitude === null || longitude === null || (latitude === 0 && longitude === 0)) continue;
    matches.push({
      latitude, longitude, cep:normalizeCep(properties.postcode), type:properties.type,
      sameNeighborhood: Boolean(neighborhood) &&
        [properties.district, properties.locality].some((name) => normalizeName(name) === normalizeName(neighborhood))
    });
  }
  return matches;
}

async function locateStreet(cep, address, requestJson) {
  const { street, neighborhood, city, stateName } = address;
  if (!street || !stateName) return null;
  const postalCode = `${cep.slice(0,5)}-${cep.slice(5)}`;
  const queries = [[street, neighborhood, city, postalCode], [street, city, stateName]];
  for (const [index, terms] of queries.entries()) {
    try {
      const url = new URL(geocoderUrl);
      url.search = new URLSearchParams({ q:terms.filter(Boolean).join(', '), limit:'8', countrycode:'BR' });
      const { response, data } = await requestJson(url.href);
      if (!response.ok || !Array.isArray(data.features)) continue;
      const matches = streetCandidates(data.features, address);
      const exact = matches.find((match) => match.cep === cep);
      if (exact) return { latitude:exact.latitude, longitude:exact.longitude, precision:'cep' };
      const streets = matches.filter((match) => match.type === 'street');
      const nearby = streets.find((match) => match.cep.length === 8 && match.cep.startsWith(cep.slice(0,4)));
      // Quando os bairros divergem, exija a mesma faixa postal e descarte ruas homônimas distantes.
      const consistent = nearby && streets.every((match) =>
        Math.hypot(match.latitude - nearby.latitude, match.longitude - nearby.longitude) < 0.006);
      const match = streets.find((candidate) => candidate.sameNeighborhood) || (index === 1 && consistent ? nearby : null);
      if (match) return { latitude:match.latitude, longitude:match.longitude, precision:'street' };
    } catch (_error) {
      // O endereço postal continua disponível mesmo quando a busca cartográfica falha.
    }
  }
  return null;
}

async function locateCity(city, stateName, requestJson) {
  if (!stateName) return null;
  try {
    const url = new URL(geocoderUrl);
    url.search = new URLSearchParams({q:`${city}, ${stateName}`, limit:'4', countrycode:'BR'});
    const {response, data} = await requestJson(url.href);
    if (!response.ok || !Array.isArray(data.features)) return null;
    const match = data.features.find(({properties = {}, geometry}) =>
      properties.countrycode === 'BR' && ['city', 'town', 'municipality'].includes(properties.osm_value) &&
      normalizeName(properties.name) === normalizeName(city) &&
      normalizeName(properties.state) === normalizeName(stateName) && geometry?.type === 'Point');
    const [lng, lat] = match?.geometry.coordinates || [];
    const latitude = coordinate(lat, 90);
    const longitude = coordinate(lng, 180);
    if (latitude !== null && longitude !== null) return [latitude, longitude];
  } catch (_error) {
    // O mapa ainda pode ser navegado sem um centro sugerido.
  }
  return null;
}

async function lookupCep(value, { fetchImpl = fetch, timeoutMs = 2800 } = {}) {
  const cep = normalizeCep(value);
  if (cep.length !== 8) throw cepError('Informe um CEP válido com 8 números.', 422);

  const requestJson = async (url, timeout = timeoutMs) => {
    const response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(timeout) });
    return { response, data: await response.json() };
  };
  let addressFound = null;
  let notFound = false;
  for (const provider of providers) {
    try {
      const { response, data } = await requestJson(provider.url(cep));
      if ((response.ok || response.status === 404) && provider.missing(data)) {
        notFound = true;
        continue;
      }
      if (!response.ok) continue;

      const [street = '', neighborhood = '', city, state, lat, lng, stateName] = provider.parse(data);
      if (!city || !state) continue;
      const result = { cep, address:[street, neighborhood, city, state].filter(Boolean).join(', '), street, neighborhood, city, state };
      addressFound = { result, stateName };
      const latitude = coordinate(lat, 90);
      const longitude = coordinate(lng, 180);
      if (latitude === null || longitude === null || (latitude === 0 && longitude === 0)) continue;

      return { ...result, latitude, longitude, precision:'cep' };
    } catch (_error) {
      // Um provedor fora do ar não deve impedir a consulta aos demais.
    }
  }

  if (addressFound) {
    const point = await locateStreet(cep, { ...addressFound.result, stateName:addressFound.stateName }, requestJson);
    if (point) return { ...addressFound.result, ...point, geocoder:'photon' };
    const mapCenter = await locateCity(addressFound.result.city, addressFound.stateName, requestJson);
    return { ...addressFound.result, latitude:null, longitude:null, precision:'unavailable', mapCenter };
  }
  if (notFound) throw cepError('CEP não encontrado. Confira os oito números.', 404);
  throw cepError('Os serviços de CEP estão temporariamente indisponíveis. Tente novamente em instantes.', 503);
}

module.exports = { lookupCep, normalizeCep };
