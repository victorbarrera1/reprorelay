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

// Same root bug moved to the last line: the stable message changes (96 instead of 94).
export function total(items: LineItem[], discount?: Discount): number {
  const sub = subtotal(items);
  if (!discount) return sub;
  const last = items[items.length - 1];
  const off = last ? (last.unitPrice * last.quantity * discount.percent) / 100 : 0;
  return round2(sub - off);
}
