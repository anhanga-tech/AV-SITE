import handler from '../../api/odoo-conversion-hook';

interface Context {
  request: Request;
  env: Record<string, string>;
  waitUntil: (promise: Promise<unknown>) => void;
}

export const onRequest = async (context: Context): Promise<Response> => {
  Object.assign(process.env, context.env);
  return handler(context.request, promise => context.waitUntil(promise));
};
