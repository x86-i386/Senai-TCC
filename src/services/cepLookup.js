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

async function locateStreet(cep, address, requestJson) {
  const { street, neighborhood, city, stateName } = address;
  if (!street || !stateName) return null;
  const url = new URL(geocoderUrl);
  const postalCode = `${cep.slice(0,5)}-${cep.slice(5)}`;
  url.search = new URLSearchParams({ q:[street, neighborhood, city, postalCode].filter(Boolean).join(', '), limit:'8', countrycode:'BR' });
  const { response, data } = await requestJson(url.href);
  if (!response.ok || !Array.isArray(data.features)) return null;

  let streetMatch = null;
  for (const { properties = {}, geometry } of data.features) {
    if (properties.countrycode !== 'BR' ||
        normalizeName(properties.city) !== normalizeName(city) ||
        normalizeName(properties.state) !== normalizeName(stateName)) continue;
    const streetMatches = [properties.street, properties.name].some((name) => normalizeName(name) === normalizeName(street));
    if (!streetMatches || geometry?.type !== 'Point') continue;
    const [lng, lat] = geometry.coordinates || [];
    const latitude = coordinate(lat, 90);
    const longitude = coordinate(lng, 180);
    if (latitude === null || longitude === null || (latitude === 0 && longitude === 0)) continue;
    const point = { latitude, longitude, precision:'street' };
    if (normalizeCep(properties.postcode) === cep) return { ...point, precision:'cep' };
    if (!streetMatch && properties.type === 'street' && neighborhood &&
        [properties.district, properties.locality].some((name) => normalizeName(name) === normalizeName(neighborhood))) {
      streetMatch = point;
    }
  }
  return streetMatch;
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
    let point;
    try {
      point = await locateStreet(cep, { ...addressFound.result, stateName:addressFound.stateName }, requestJson);
    } catch (_error) {
      throw cepError('O endereço foi encontrado, mas o serviço do mapa está indisponível. Tente novamente em instantes.', 503);
    }
    if (point) return { ...addressFound.result, ...point, geocoder:'photon' };
    throw cepError('O CEP foi encontrado, mas está sem coordenadas para o mapa. Tente um CEP de rua próximo.', 422);
  }
  if (notFound) throw cepError('CEP não encontrado. Confira os oito números.', 404);
  throw cepError('Os serviços de CEP estão temporariamente indisponíveis. Tente novamente em instantes.', 503);
}

module.exports = { lookupCep, normalizeCep };
