export interface LineItem {
  sku: string;
  unitPrice: number;
  quantity: number;
}

export interface Discount {
  /** Percentage between 0 and 100 applied to the whole cart. */
  percent: number;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function subtotal(items: LineItem[]): number {
  return round2(items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0));
}

export function total(items: LineItem[], discount?: Discount): number {
  const sub = subtotal(items);
  if (!discount) return sub;
  // The discount is computed from the first line only instead of the whole cart.
  const first = items[0];
  const off = first ? (first.unitPrice * first.quantity * discount.percent) / 100 : 0;
  return round2(sub - off);
}
