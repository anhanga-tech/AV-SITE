import assert from 'node:assert/strict';
import test from 'node:test';
import { buildLollaStayContact, LOLLA_2027_DAYS } from '../lib/lollapalooza.ts';
import { SHOWS } from '../lib/shows.ts';

test('pedido de hospedagem leva os dias em ordem e a cidade de origem', () => {
  assert.deepEqual(buildLollaStayContact(['2027-03-21', '2027-03-19'], '  Curitiba '), {
    source: 'lollapalooza',
    destination: 'Hospedagem Lollapalooza Brasil 2027: 19 e 21 de março de 2027',
    originCity: 'Curitiba',
    message: 'Olá! Quero hospedagem para o Lollapalooza Brasil 2027, para os shows de 19 e 21 de março de 2027. Saio de Curitiba.',
  });
});

test('pedido de hospedagem sem dia nem cidade continua válido', () => {
  const contact = buildLollaStayContact([]);
  assert.equal(contact.destination, 'Hospedagem Lollapalooza Brasil 2027');
  assert.equal(contact.originCity, undefined);
  assert.equal(contact.message, 'Olá! Quero hospedagem para o Lollapalooza Brasil 2027.');
});

test('dias do formulário são os mesmos da agenda de shows', () => {
  const lolla = SHOWS.find((show) => show.id === 'lollapalooza');
  assert.deepEqual(LOLLA_2027_DAYS.map((day) => day.date), lolla?.dates);
});
