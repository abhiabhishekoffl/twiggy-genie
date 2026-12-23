import type { Request, Response, NextFunction, RequestHandler } from "express";

/** Wraps async Express route handlers so thrown errors reach the global error handler. */
export function asyncHandler<P = Record<string, string>, ResBody = unknown, ReqBody = unknown, ReqQuery = unknown>(
  fn: (req: Request<P, ResBody, ReqBody, ReqQuery>, res: Response, next: NextFunction) => Promise<unknown>
): RequestHandler<P, ResBody, ReqBody, ReqQuery> {
  return (req, res, next) => {
    void fn(req, res, next).catch(next);
  };
}
