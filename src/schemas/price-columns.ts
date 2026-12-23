export const priceColumns = ["name", "description", "category", "code", "unit", "price", "supplier", "cost"] as const;
export type PriceColumn = (typeof priceColumns)[number];
