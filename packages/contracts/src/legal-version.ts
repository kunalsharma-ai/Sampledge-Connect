import { z } from 'zod';

/** Sent with a sign-up: the version of the legal texts the person saw beside the box. */
export const LegalVersionSchema = z.number().int().min(1).max(1_000_000);
