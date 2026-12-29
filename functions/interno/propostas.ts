import { handleProposalFormRequest } from '../../lib/proposal-form-page';

interface CFCtx { request: Request; env: Record<string, string> }

export const onRequest = async ({ request, env }: CFCtx): Promise<Response> => {
  Object.assign(process.env, env);
  return handleProposalFormRequest(request);
};
