/** Industry sets. Stage 1 uses only the way of working; price categories and asset types join in stage 2. */
export const industries = ["hvac", "field", "shop"] as const;
export type Industry = (typeof industries)[number];
