import { describe, expect, it } from "vitest";
import { subtotal, total, type LineItem } from "../src/cart";

const items: LineItem[] = [
  { sku: "book", unitPrice: 60, quantity: 1 },
  { sku: "pen", unitPrice: 20, quantity: 2 },
];

describe("cart", () => {
  it("sums line items", () => {
    expect(subtotal(items)).toBe(100);
  });

  it("applies a 10% discount to the whole cart", () => {
    expect(total(items, { percent: 10 })).toBe(90);
  });
});
