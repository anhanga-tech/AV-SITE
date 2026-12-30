import './helpers/dom-setup.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/*
  Regressão (30/12/2026): whatsapp_cta_click casava em `.btn-whatsapp`, uma classe visual
  presente em <button>s que só abrem o ContactModal (blog, /cruzeiros/, pacotes Pastore).
  Os 3 eventos de dezembro no GA4 eram "abriu o formulário", não "foi ao WhatsApp", e
  pareciam leads perdidos. Agora só um <a href="wa.me"> sem data-no-whatsapp-cta conta.
*/

type DataLayerEvent = { event?: string; cta_id?: string };

const script = fs.readFileSync(path.resolve(process.cwd(), 'public/utm-tracking.js'), 'utf8');
const dataLayer: DataLayerEvent[] = [];
(window as unknown as { dataLayer: DataLayerEvent[] }).dataLayer = dataLayer;
new Function(script)();

function clickAndCollect(html: string): DataLayerEvent[] {
  document.body.innerHTML = html;
  dataLayer.length = 0;
  const el = document.body.querySelector('[data-tracking]') as HTMLElement;
  el.addEventListener('click', (event) => event.preventDefault());
  el.click();
  return dataLayer.filter((e) => e.event === 'whatsapp_cta_click');
}

test('botão .btn-whatsapp que só abre o modal não conta como whatsapp_cta_click', () => {
  const events = clickAndCollect(
    '<button type="button" class="btn-whatsapp btn-specialist" data-tracking="footer-blog-post">Conversar com um Especialista</button>',
  );
  assert.equal(events.length, 0);
});

test('link wa.me de verdade conta como whatsapp_cta_click', () => {
  const events = clickAndCollect(
    '<a href="https://wa.me/5511955021519?text=Ol%C3%A1" class="btn-whatsapp" data-tracking="success-corporativo">WhatsApp</a>',
  );
  assert.equal(events.length, 1);
  assert.equal(events[0].cta_id, 'success-corporativo');
});

test('link wa.me com data-no-whatsapp-cta (abre o modal com JS) não conta', () => {
  const events = clickAndCollect(
    '<a href="https://wa.me/5511955021519" class="btn-whatsapp" data-no-whatsapp-cta data-tracking="whatsapp-band-corporativo">Falar no WhatsApp</a>',
  );
  assert.equal(events.length, 0);
});
