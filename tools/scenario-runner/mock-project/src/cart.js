// Cart math for the storefront. Totals feed the checkout page
// (src/pages/checkout.js renders cart.total from these helpers).
export function cartTotal(items) {
  return items.reduce((sum, item) => sum + item.price, 0)
}

export function cartCount(items) {
  return items.reduce((sum, item) => sum + item.qty, 0)
}
