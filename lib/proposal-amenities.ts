import { comparisonKey, displayCase } from './proposal-format';

const translations = new Map([
    ['ginasio', 'Academia'],
    ['equipa multilingue', 'Equipe multilíngue'],
    ['sala de pequeno-almoco', 'Sala de café da manhã'],
    ['detetor de incendios', 'Detector de incêndio'],
    ['chapeus-de-sol', 'Guarda-sóis'],
    ['estabelecimento para nao fumadores', 'Não é permitido fumar nesta propriedade'],
    ['espaco kids', 'Espaço infantil'],
    ['estacionamento gratuito', 'Estacionamento grátis'],
]);
const ignored = new Set(['todos os dias']);

// Most specific option first. Keep qualifications such as limited accessibility visible.
const priorities = [
    ['piscina', 'piscina ao ar livre', 'piscina infantil'],
    ['buffet de cafe da manha incluido', 'cafe da manha incluido', 'cafe da manha'],
    ['wi-fi gratis', 'wi-fi'],
    ['estacionamento gratis sem manobrista', 'estacionamento gratis', 'estacionamento vigiado', 'estacionamento'],
    ['sauna seca', 'sauna'],
    ['academia'],
    ['espaco infantil', 'parque infantil'],
    ['acessivel para cadeira de rodas (pode haver limitacoes)', 'acessivel a cadeiras de rodas', 'acessibilidade'],
];

export function hotelAmenities(values: string[]): { highlights: string[]; all: string[] } {
    const items = new Map<string, string>();
    for (const value of values) {
        const text = value.trim().replace(/\s+/g, ' ').replace(/\b24\s*h(?:oras)?(?: por dia)?\b/gi, '24 horas');
        const key = comparisonKey(text);
        if (!key || ignored.has(key)) continue;
        const label = translations.get(key) ?? displayCase(text);
        const normalized = comparisonKey(label);
        if (!items.has(normalized)) items.set(normalized, label);
    }
    // A specific entry subsumes a generic one, but paid, guarded and valet options differ.
    for (const [specific, generic] of [
        ['estacionamento gratis sem manobrista', 'estacionamento gratis'],
        ['estacionamento gratis sem manobrista', 'estacionamento'],
        ['estacionamento gratis', 'estacionamento'],
        ['estacionamento vigiado', 'estacionamento'],
        ['wi-fi gratis', 'wi-fi'],
        ['buffet de cafe da manha incluido', 'cafe da manha incluido'],
        ['acessivel para cadeira de rodas (pode haver limitacoes)', 'acessivel a cadeiras de rodas'],
    ]) {
        if (items.has(specific)) items.delete(generic);
    }
    const highlights = priorities.flatMap((group) => {
        const key = group.find((option) => items.has(option));
        return key ? [items.get(key)!] : [];
    });
    return { highlights, all: [...items.values()] };
}
