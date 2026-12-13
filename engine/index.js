// Calculation engine. Pure functions, no I/O: runs the same in the browser and in tests.
// Every plan is a set of changes to one baseline; the result is the change in the
// person's net euros per year, by category. See docs/spec.md.

export const BASELINE_YEAR = 2027;

export const CATEGORIES = ['incomeTax', 'benefits', 'vat', 'fuelAndExcise', 'other'];

/**
 * Calculate a person's yearly net euros under the baseline and each plan.
 * Not implemented yet (build step 3 onward).
 */
export function calculate(_inputs) {
  throw new Error('Engine not implemented yet');
}
