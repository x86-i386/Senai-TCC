const headers = {
  Accept: 'application/json',
  'User-Agent': 'UrbanLink-Flow/1.0 (+https://github.com/x86-i386/Senai-TCC)'
};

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
    parse: (data) => [data.logradouro, data.bairro, data.localidade, data.uf]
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

async function lookupCep(value, { fetchImpl = fetch, timeoutMs = 2800 } = {}) {
  const cep = normalizeCep(value);
  if (cep.length !== 8) throw cepError('Informe um CEP válido com 8 números.', 422);

  let addressFound = false;
  let notFound = false;
  for (const provider of providers) {
    try {
      const response = await fetchImpl(provider.url(cep), { headers, signal: AbortSignal.timeout(timeoutMs) });
      const data = await response.json();
      if ((response.ok || response.status === 404) && provider.missing(data)) {
        notFound = true;
        continue;
      }
      if (!response.ok) continue;

      const [street = '', neighborhood = '', city, state, lat, lng] = provider.parse(data);
      if (!city || !state) continue;
      addressFound = true;
      const latitude = coordinate(lat, 90);
      const longitude = coordinate(lng, 180);
      if (latitude === null || longitude === null || (latitude === 0 && longitude === 0)) continue;

      return { cep, address: [street, neighborhood, city, state].filter(Boolean).join(', '),
        street, neighborhood, city, state, latitude, longitude };
    } catch (_error) {
      // Um provedor fora do ar não deve impedir a consulta aos demais.
    }
  }

  if (addressFound) throw cepError('O CEP foi encontrado, mas está sem coordenadas para o mapa. Tente um CEP de rua próximo.', 422);
  if (notFound) throw cepError('CEP não encontrado. Confira os oito números.', 404);
  throw cepError('Os serviços de CEP estão temporariamente indisponíveis. Tente novamente em instantes.', 503);
}

module.exports = { lookupCep, normalizeCep };
