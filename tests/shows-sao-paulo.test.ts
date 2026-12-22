import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import ShowsApp from '../components/landings/shows/ShowsApp.tsx';
import { SHOWS_FAQ } from '../components/landings/shows/content.ts';
import { isValidIsoDate } from '../lib/achados.ts';
import {
  buildShowContact, formatShowDates, formatShowDays, getUpcomingShows, groupShowsByMonth, SHOWS, type Show,
} from '../lib/shows.ts';

const show = (id: string, dates: string[]): Show => ({
  id, artist: id, venue: 'MorumBIS', dates, featured: true,
});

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

test('calendário agrupa por mês e divide a temporada que atravessa o mês', () => {
  const months = groupShowsByMonth([
    show('longa', ['2027-09-30', '2027-10-02']),
    show('antes', ['2027-09-04']),
  ]);
  assert.deepEqual(
    months.map(({ label, shows }) => [label, shows.map((s) => `${s.id}: ${formatShowDays(s.dates)}`)]),
    [
      ['setembro de 2027', ['antes: 4', 'longa: 30']],
      ['outubro de 2027', ['longa: 2']],
    ],
  );
});

test('show sem destaque fica só no calendário', () => {
  const html = renderApp([show('Destaque', ['2027-03-10']), { ...show('Discreto', ['2027-03-11']), featured: false }]);
  assert.equal(html.match(/data-testid="show-card"/g)?.length, 1);
  assert.equal(html.match(/data-testid="calendar-show"/g)?.length, 2);
  assert.match(html, /Planejar: Discreto, 11 de março de 2027/);
});

test('calendário continua no ar quando não sobra nenhum destaque', () => {
  const html = renderApp([{ ...show('Discreto', ['2027-03-11']), featured: false }]);
  assert.doesNotMatch(html, /data-testid="show-card"/);
  assert.match(html, /data-testid="calendar-show"/);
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
  assert.equal(
    buildShowContact({ artist: 'Xuxa', venue: 'Nubank Parque', when: 'setembro de 2027' }).destination,
    'Show em São Paulo: Xuxa, Nubank Parque, setembro de 2027',
  );
  assert.equal(buildShowContact(null).originCity, undefined);
});

test('landing deixa claro que o ingresso não está incluso', () => {
  const html = renderApp([show('Banda', ['2027-03-10'])]);
  assert.match(html, /Ingresso e transporte não inclusos/);
  assert.match(html, /data-testid="show-card"/);
  assert.doesNotMatch(html, /lista de espera|Lolla 2027|ingresso em mãos/i);
});

test('sem shows na agenda a landing continua de pé, com o campo para outro show', () => {
  const html = renderApp([]);
  assert.doesNotMatch(html, /data-testid="show-card"/);
  assert.match(html, /id="shows-planner-other"/);
});

test('foto de terceiros vai ao ar com autor, fonte e licença, e o arquivo existe', () => {
  const html = renderApp(SHOWS);
  for (const { id, photo } of SHOWS) {
    if (!photo?.credit) continue;
    const { author, sourceUrl, license, licenseUrl } = photo.credit;
    // Monta o link como o React, para o escape de HTML bater; a classe não faz parte do contrato.
    const link = renderToStaticMarkup(React.createElement('a', { href: sourceUrl }, author));
    assert.ok(html.replace(/ class="[^"]*"/g, '').includes(link), id);
    assert.ok(html.includes(licenseUrl ?? license), id);
    const files = [photo.src, ...(photo.srcSet?.split(',').map((entry) => entry.trim().split(' ')[0]) ?? [])];
    for (const file of files) assert.ok(existsSync(`public${file}`), file);
  }
});

test('landing e guia de deslocamento apontam um para o outro', () => {
  const guidePath = '/blog/como-se-locomover-em-sao-paulo-shows/';
  assert.ok(renderApp([]).includes(`href="${guidePath}"`));
  const guide = readFileSync(`content${guidePath.slice(0, -1)}.mdx`, 'utf8');
  assert.ok(guide.includes('](/shows-em-sao-paulo/)'));
  assert.match(guide, /Transporte e ingresso não estão inclusos/);
});

test('foto que não é do próprio evento vai ao ar com aviso', () => {
  assert.match(renderApp(SHOWS), /Foto ilustrativa: The Town\./);
  assert.doesNotMatch(renderApp(SHOWS.filter(({ id }) => id !== 'the-town')), /Foto ilustrativa/);
});

test('foto de show que saiu da agenda não deixa crédito para trás', () => {
  assert.doesNotMatch(renderApp([show('Banda', ['2027-03-10'])]), /Fotos, com recorte/);
});

/** Posiciona os cards como o CSS Grid (auto-flow: row) e devolve quantas células ficam vazias. */
function countGridHoles(tiles: { cols: number; rows: number }[], columns: number): number {
  const taken = new Set<string>();
  let row = 0;
  let col = 0;
  let lastRow = 0;
  for (const { cols, rows } of tiles) {
    const cells = () =>
      Array.from({ length: rows * cols }, (_, i) => `${row + Math.floor(i / cols)}:${col + (i % cols)}`);
    while (col + cols > columns || cells().some((cell) => taken.has(cell))) {
      col += 1;
      if (col + cols > columns) {
        col = 0;
        row += 1;
      }
    }
    cells().forEach((cell) => taken.add(cell));
    lastRow = Math.max(lastRow, row + rows);
    col += cols;
  }
  return lastRow * columns - taken.size;
}

test('simulador de grade acusa buraco no meio, mesmo com a soma dos spans certa', () => {
  const tiles = [2, 1, 2, 1].map((cols) => ({ cols, rows: 1 }));
  assert.equal(countGridHoles(tiles, 2), 2);
});

test('bento da agenda fecha sem buraco enquanto os shows vão passando', () => {
  for (let total = 1; total <= 9; total += 1) {
    const shows = Array.from({ length: total }, (_, i) => show(`s${i}`, [`2027-03-1${i}`]));
    const cards = [...renderApp(shows).matchAll(/data-testid="show-card" class="([^"]*)"/g)].map((m) => m[1]);
    assert.equal(cards.length, total);
    const span = (cls: string, name: string) => Number(cls.match(new RegExp(`(?:^| )${name}-(\\d)`))?.[1] ?? 0);
    const tablet = cards.map((cls) => ({ cols: span(cls, 'md:col-span') || 1, rows: 1 }));
    const desktop = cards.map((cls) => ({
      cols: span(cls, 'lg:col-span') || span(cls, 'md:col-span') || 1,
      rows: span(cls, 'lg:row-span') || 1,
    }));
    assert.equal(countGridHoles(tablet, 2), 0, `tablet com ${total}`);
    assert.equal(countGridHoles(desktop, 3), 0, `desktop com ${total}`);
  }
});

test('landing não promete transporte e avisa que ele não está incluso', () => {
  const html = renderApp(SHOWS);
  const copy = [html, JSON.stringify(SHOWS_FAQ), buildShowContact({ artist: 'U2' }).message].join(' ');
  assert.match(html, /Ingresso e transporte não inclusos/);
  assert.match(copy, /O transporte não está incluso/);
  assert.doesNotMatch(copy, /(hotel|hospedagem) (e|\+) (o )?transporte|cuida .{0,40}transporte|ida e volta|transfer|a logística é nossa|cuida do resto/i);
});
