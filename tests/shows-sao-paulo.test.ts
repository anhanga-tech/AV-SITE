import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import ShowsApp from '../components/landings/shows/ShowsApp.tsx';
import { isValidIsoDate } from '../lib/achados.ts';
import { buildShowContact, formatShowDates, getUpcomingShows, SHOWS, type Show } from '../lib/shows.ts';

const show = (id: string, dates: string[]): Show => ({ id, artist: id, venue: 'MorumBIS', dates });

const renderApp = (shows: Show[]) =>
  renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(ShowsApp, { shows })));

test('agenda some com o show que passou e mantém o do próprio dia', () => {
  const shows = [show('depois', ['2027-03-10']), show('hoje', ['2027-02-20']), show('ontem', ['2027-02-19'])];
  assert.deepEqual(getUpcomingShows(shows, '2027-02-20').map((s) => s.id), ['hoje', 'depois']);
});

test('temporada em andamento mostra só as noites que faltam', () => {
  const [u2] = getUpcomingShows([show('u2', ['2027-03-10', '2027-03-12', '2027-03-14'])], '2027-03-11');
  assert.deepEqual(u2.dates, ['2027-03-12', '2027-03-14']);
});

test('data inválida não vai ao ar', () => {
  assert.deepEqual(getUpcomingShows([show('x', ['2027-02-30'])], '2027-01-01'), []);
});

test('datas saem por extenso, inclusive atravessando o mês', () => {
  assert.equal(formatShowDates(['2027-02-20']), '20 de fevereiro de 2027');
  assert.equal(formatShowDates(['2027-03-10', '2027-03-12', '2027-03-14']), '10, 12 e 14 de março de 2027');
  assert.equal(formatShowDates(['2027-01-31', '2027-02-01']), '31 de janeiro de 2027 e 1 de fevereiro de 2027');
});

test('agenda publicada tem ids únicos e datas válidas', () => {
  assert.equal(new Set(SHOWS.map((s) => s.id)).size, SHOWS.length);
  for (const { id, dates } of SHOWS) {
    assert.ok(dates.length > 0 && dates.every(isValidIsoDate), id);
  }
});

test('contato leva show e cidade de origem', () => {
  const contact = buildShowContact({ artist: 'U2', venue: 'MorumBIS' }, ' Recife ');
  assert.equal(contact.destination, 'Show em São Paulo: U2, MorumBIS');
  assert.equal(contact.originCity, 'Recife');
  assert.match(contact.message, /U2, MorumBIS.*Saio de Recife/);
  assert.equal(buildShowContact(null).originCity, undefined);
});

test('landing deixa claro que o ingresso não está incluso', () => {
  const html = renderApp([show('Banda', ['2027-03-10'])]);
  assert.match(html, /Ingresso não incluso/);
  assert.match(html, /data-testid="show-card"/);
  assert.doesNotMatch(html, /lista de espera|Lolla 2027|ingresso em mãos/i);
});

test('sem shows na agenda a landing continua de pé, com o campo para outro show', () => {
  const html = renderApp([]);
  assert.doesNotMatch(html, /data-testid="show-card"/);
  assert.match(html, /id="shows-planner-other"/);
});
