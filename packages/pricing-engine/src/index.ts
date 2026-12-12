import { createHash } from 'node:crypto';
import { priceLargeFormat, type LargeFormatEstimate, type LargeFormatInput, type LargeFormatRule } from './core';

export * from './core';

export const calculateLargeFormat = (rule: LargeFormatRule, input: LargeFormatInput): LargeFormatEstimate => {
  const { estimate, normalized } = priceLargeFormat(rule, input);
  return { ...estimate, fingerprint: createHash('sha256').update(JSON.stringify(normalized)).digest('hex') };
};
