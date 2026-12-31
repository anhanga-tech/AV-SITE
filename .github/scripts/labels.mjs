import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const catalog = [
  ['bug', 'd73a4a', 'Comportamento incorreto ou regressão'],
  ['enhancement', '1d76db', 'Nova funcionalidade ou melhoria'],
  ['refactor', '1d76db', 'Reorganização interna sem mudança funcional'],
  ['tests', '1d76db', 'Testes automatizados e garantia de qualidade'],
  ['chore', '1d76db', 'Manutenção e tarefas operacionais'],
  ['documentation', '1d76db', 'Documentação técnica ou editorial'],
  ['breaking-change', '1d76db', 'Mudança incompatível com o comportamento anterior'],
  ['priority-high', 'b60205', 'Prioridade alta de execução'],
  ['priority-medium', 'fbca04', 'Prioridade média de execução'],
  ['priority-low', 'c2e0c6', 'Prioridade baixa de execução'],
  ['critical', '800020', 'Gravidade crítica do impacto, independente da prioridade'],
  ['severity-high', 'd73a4a', 'Gravidade alta do impacto'],
  ['severity-medium', 'f9a825', 'Gravidade média do impacto'],
  ['status:backlog', 'c5def5', 'Aguardando triagem'],
  ['status:ready', '0e8a16', 'Pronta para implementação'],
  ['status:in-progress', '1d76db', 'Implementação em andamento'],
  ['status:review', '5319e7', 'Aguardando revisão humana'],
  ['released', '0e8a16', 'Incluída em uma versão publicada'],
  ['question', '8250df', 'Aguardando esclarecimento ou informação externa'],
  ['discussion', '8250df', 'Decisão ou discussão em aberto'],
  ['todo', '8250df', 'Pendência registrada a partir de um TODO'],
  ['duplicate', 'cfd3d7', 'Já existe uma issue ou PR equivalente'],
  ['invalid', 'cfd3d7', 'Registro inválido ou não reproduzível'],
  ['wontfix', 'cfd3d7', 'Sem previsão de implementação por decisão de triagem'],
  ['good first issue', '7057ff', 'Tarefa adequada para uma primeira contribuição'],
  ['help wanted', '008672', 'Ajuda de colaboradores é bem-vinda'],
  ['chatbot', '006b75', 'Assistente de viagens e integrações de chat'],
  ['ChatLeadForm', '006b75', 'Formulário de captação de leads no chat'],
  ['proposta-link', '006b75', 'Link rastreável de proposta comercial'],
  ['quiz', '006b75', 'Questionário de perfil de viagem'],
  ['landing-page', '006b75', 'Páginas de campanha ou destino'],
  ['blog', '006b75', 'Plataforma e páginas do blog'],
  ['content', '006b75', 'Conteúdo editorial e textos do site'],
  ['ux', '006b75', 'Experiência do usuário e usabilidade'],
  ['a11y', '006b75', 'Acessibilidade digital'],
  ['error-handling', '006b75', 'Tratamento de erros e recuperação de falhas'],
  ['seo', '0052cc', 'Otimização para mecanismos de busca'],
  ['geo', '0052cc', 'Otimização para mecanismos de resposta generativa'],
  ['schema', '0052cc', 'Dados estruturados e marcação Schema.org'],
  ['performance', '0052cc', 'Desempenho e métricas Web Vitals'],
  ['infra', '5319e7', 'Infraestrutura, integração contínua e deploy'],
  ['cloudflare', '5319e7', 'Cloudflare Pages, CDN, Workers e AI Gateway'],
  ['n8n', '5319e7', 'Integrações e fluxos do n8n'],
  ['dependencies', '5319e7', 'Atualizações de dependências'],
  ['github_actions', '5319e7', 'Atualizações de ações do GitHub'],
  ['javascript', '5319e7', 'Dependências JavaScript'],
  ['react-doctor', '5319e7', 'Diagnósticos gerados pelo React Doctor'],
  ['decap-cms/draft', '5319e7', 'Rascunho editorial do Decap CMS'],
  ['decap-cms/pending_review', '5319e7', 'Revisão editorial pendente no Decap CMS'],
  ['security', '9c2856', 'Segurança da aplicação e da infraestrutura'],
  ['compliance', '9c2856', 'Conformidade regulatória e controles internos'],
  ['lgpd', '9c2856', 'Conformidade com a Lei Geral de Proteção de Dados'],
  ['privacy', '9c2856', 'Privacidade e tratamento de dados pessoais'],
  ['beto-carrero', 'd4c5f9', 'Destino e campanhas do Beto Carrero World'],
  ['orlando', 'd4c5f9', 'Destino e campanhas de Orlando'],
  ['lollapalooza', 'd4c5f9', 'Campanhas do Lollapalooza'],
];
const aliases = { 'high-priority': 'priority-high', feature: 'enhancement', test: 'tests', chat: 'chatbot' };
const targets = new Map(catalog.map(([name, color, description]) => [name, { color, description, archived: false }]));
if (targets.size !== catalog.length || catalog.some(([, color, description]) =>
  !/^[0-9a-f]{6}$/.test(color) || !description || description.length > 100)) throw Error('Catálogo inválido');
for (const [alias, name] of Object.entries(aliases)) {
  if (!targets.has(name) || targets.has(alias)) throw Error(alias);
  targets.set(alias, { archived: true });
}

export function syncLabels(api, repository, apply = false) {
  const endpoint = 'repos/' + repository + '/labels';
  const labels = api(endpoint + '?per_page=100');
  const changes = [];
  const differs = (label, fields) => Object.entries(fields).some(([key, value]) =>
    (key === 'archived' ? Boolean(label.archived_at) : label[key]) !== value);
  for (const [name, fields] of targets) {
    const label = labels.find(l => l.name === name) ?? api(endpoint + '/' + encodeURIComponent(name));
    if (!label) throw Error('Label ausente: ' + name);
    if (differs(label, fields)) changes.push([name, fields]);
  }
  for (const [name, fields] of changes) {
    if (!apply) continue;
    const result = api('--method', 'PATCH', endpoint + '/' + encodeURIComponent(name),
      ...Object.entries(fields).flatMap(([key, value]) => [typeof value === 'boolean' ? '-F' : '-f', key + '=' + value]));
    if (differs(result, fields)) throw Error(name);
  }
  return changes;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const api = (...args) => JSON.parse(execFileSync('gh', ['api', ...args], { encoding: 'utf8' }));
  const changes = syncLabels(api, process.env.GITHUB_REPOSITORY, process.argv.includes('--apply'));
  for (const [name, fields] of changes) console.log(name, fields);
  console.log('Labels com alterações:', changes.length);
}
