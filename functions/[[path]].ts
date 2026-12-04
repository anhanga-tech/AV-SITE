import markdownHandler from '../api/markdown';
import {
  isUnsupportedDiscoveryPath,
  normalizeAgentPath,
  requestsMarkdown,
} from '../lib/agent-readiness';
import { handleAirhelpRequest } from '../lib/airhelp-redirect';
import { handleNpsInviteRequest } from '../lib/nps-invite-redirect';
import { handleQuizPrefillRequest } from '../lib/quiz-prefill-redirect';

interface PagesContext {
  request: Request;
  next: () => Promise<Response>;
  env: Record<string, string>;
}

function notFoundResponse(): Response {
  return new Response('Not Found\n', {
    status: 404,
    headers: {
      'Cache-Control': 'public, max-age=300',
      'Content-Type': 'text/plain; charset=utf-8',
      'X-Robots-Tag': 'noindex',
    },
  });
}

async function markdownResponseFor(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const markdownUrl = new URL('/api/markdown', url.origin);
  markdownUrl.searchParams.set('path', normalizeAgentPath(url.pathname));

  return markdownHandler(new Request(markdownUrl, {
    method: 'GET',
    headers: request.headers,
  }));
}

export const onRequest = async ({ request, next, env }: PagesContext): Promise<Response> => {
  Object.assign(process.env, env);
  const pathname = new URL(request.url).pathname;

  if (isUnsupportedDiscoveryPath(pathname)) {
    return notFoundResponse();
  }

  // AirHelp partner link: case-insensitive, optional trailing slash.
  const airhelpRedirect = handleAirhelpRequest(request);
  if (airhelpRedirect) {
    return airhelpRedirect;
  }

  // Must answer before the static /nps/ HTML (and the Zaraz Pageview it
  // boots) ever sees the invite token in the URL — issue #1666.
  const npsInviteRedirect = await handleNpsInviteRequest(request);
  if (npsInviteRedirect) {
    return npsInviteRedirect;
  }

  // Same for the /quiz pre-fill: e-mail and name leave the URL before the HTML loads.
  const quizPrefillRedirect = handleQuizPrefillRequest(request);
  if (quizPrefillRedirect) {
    return quizPrefillRedirect;
  }

  if (request.method !== 'GET' || !requestsMarkdown(request.headers.get('Accept'))) {
    return next();
  }

  return markdownResponseFor(request);
};
