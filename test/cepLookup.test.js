const test = require('node:test');
const assert = require('node:assert/strict');
const { lookupCep, normalizeCep } = require('../src/services/cepLookup');

test('normaliza e consulta CEP retornando endereço e coordenadas', async () => {
  let requestedUrl = '';
  const fetchImpl = async (url) => {
    requestedUrl = url;
    return {
      ok: true,
      json: async () => ({
        address: 'Praça da Sé', district: 'Sé', city: 'São Paulo', state: 'SP', lat: '-23.5505', lng: '-46.6333'
      })
    };
  };
  const result = await lookupCep('01001-000', { fetchImpl, timeoutMs: 100 });
  assert.equal(normalizeCep('01001-000'), '01001000');
  assert.match(requestedUrl, /01001000$/);
  assert.equal(result.address, 'Praça da Sé, Sé, São Paulo, SP');
  assert.equal(result.latitude, -23.5505);
  assert.equal(result.longitude, -46.6333);
});

test('rejeita CEP incompleto antes da consulta externa', async () => {
  await assert.rejects(() => lookupCep('123', { fetchImpl: async () => assert.fail('não deveria consultar') }), /CEP válido/);
});

test('usa o provedor alternativo quando a consulta de CEP falha', async () => {
  const result = await lookupCep('01310100', { fetchImpl: async (url) => {
    if (url.includes('awesomeapi')) throw new Error('Indisponível');
    assert.match(url, /brasilapi/);
    return { ok: true, json: async () => ({
      street: 'Avenida Paulista', city: 'São Paulo', state: 'SP',
      location: { coordinates: { latitude: -23.56, longitude: -46.65 } }
    }) };
  } });
  assert.equal(result.street, 'Avenida Paulista');
  assert.equal(result.longitude, -46.65);
});

test('não confunde falha de provedor com CEP inexistente', async () => {
  const fetchImpl = async (url) => {
    if (url.includes('brasilapi')) return { ok: false, status: 404, json: async () => ({ type: 'service_error' }) };
    throw new Error('Indisponível');
  };
  await assert.rejects(() => lookupCep('01001000', { fetchImpl }), { status: 503 });
  await assert.rejects(() => lookupCep('99999999', {
    fetchImpl: async (url) => url.includes('viacep')
      ? { ok: true, json: async () => ({ erro: 'true' }) } : fetchImpl(url)
  }), { status: 404 });
});

test('recusa coordenadas vazias de um CEP que existe', async () => {
  await assert.rejects(() => lookupCep('01001000', { fetchImpl: async (url) => {
    if (url.includes('awesomeapi')) return { ok: true, json: async () => ({ city: 'São Paulo', state: 'SP', lat: null, lng: '' }) };
    if (url.includes('viacep')) return { ok: true, json: async () => ({ localidade: 'São Paulo', uf: 'SP' }) };
    throw new Error('Indisponível');
  } }), { status: 422, message: /sem coordenadas/ });
});

test('confere rua, bairro e cidade antes de usar um ponto aproximado do Photon', async () => {
  const street = {
    name: 'Rua José de Anchieta', type: 'street', countrycode: 'BR', city: 'Nova Iguaçu',
    state: 'Rio de Janeiro', district: 'Vila de Cava', postcode: '26031-570'
  };
  const match = (properties, coordinates) => ({ properties, geometry: { type:'Point', coordinates } });
  const result = await lookupCep('26052-390', { fetchImpl: async (url) => {
    if (url.includes('viacep')) return { ok: true, json: async () => ({
      logradouro:street.name, bairro:street.district, localidade:street.city, uf:'RJ', estado:street.state
    }) };
    if (url.includes('photon')) return { ok: true, json: async () => ({ features: [
      match({ ...street, city:'Outro município', postcode:'26052-390' }, [-43.5,-22.7]),
      match(street, [-43.4385277,-22.6759811])
    ] }) };
    throw new Error('Indisponível');
  } });
  assert.equal(result.geocoder, 'photon');
  assert.equal(result.precision, 'street');
  assert.equal(result.latitude, -22.6759811);
  assert.equal(result.longitude, -43.4385277);
});
