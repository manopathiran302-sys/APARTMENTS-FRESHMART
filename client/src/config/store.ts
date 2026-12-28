export const CURRENCY = import.meta.env.VITE_CURRENCY_SYMBOL || "₹";
// Keep these equal to the server's DELIVERY_FEE, FREE_DELIVERY_ABOVE and TAX_RATE
export const DELIVERY_FEE = Number(import.meta.env.VITE_DELIVERY_FEE || 0);
export const FREE_DELIVERY_ABOVE = Number(import.meta.env.VITE_FREE_DELIVERY_ABOVE || 0);
export const TAX_RATE = Number(import.meta.env.VITE_TAX_RATE || 0);
export const CARD_ENABLED = import.meta.env.VITE_ENABLE_CARD === "true";

export const deliveryFeeFor = (subtotal: number) =>
  FREE_DELIVERY_ABOVE > 0 && subtotal > FREE_DELIVERY_ABOVE ? 0 : DELIVERY_FEE;
