export interface LineItem {
  sku: string;
  unitPrice: number;
  quantity: number;
}

export interface Discount {
  percent: number;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function subtotal(items: LineItem[]): number {
  return round2(items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0));
}

// A different cause: the discount lookup now crashes inside total().
export function total(items: LineItem[], discount?: Discount): number {
  const sub = subtotal(items);
  if (!discount) return sub;
  const rules = (discount as unknown as { rules: { percent: number } }).rules;
  return round2(sub - (sub * rules.percent) / 100);
}
