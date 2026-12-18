import { z } from 'zod';

/**
 * A screen crash or an uncaught script error, reported by the web and phone apps
 * (POST /v1/client-errors, docs/monitoring.md → Errors in the apps). Only the error text and
 * where it happened: never message text, form values or tokens. The server counts them for
 * the metrics endpoint and logs a short line.
 */
export const CLIENT_ERROR_KINDS = ['render', 'script', 'promise'] as const;
export const ClientErrorReportSchema = z.object({
  app: z.enum(['web', 'phone', 'desktop']),
  kind: z.enum(CLIENT_ERROR_KINDS),
  /** Error name and message, cut short by the app. */
  message: z.string().trim().max(300),
  /** The section or route on screen (`messages`, `/app`), never a full URL with a query. */
  where: z.string().trim().max(80).default(''),
  /** App build, when known. */
  version: z.string().trim().max(40).default(''),
});
export type ClientErrorReport = z.input<typeof ClientErrorReportSchema>;
/** Most reports one page load sends; the rest are dropped on the device. */
export const CLIENT_ERROR_REPORTS_PER_LOAD = 5;
