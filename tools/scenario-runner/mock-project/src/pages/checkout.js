// Checkout page: collects shipping details and hands off to the
// payment flow (src/payments/flow.js) when the shopper confirms.
import { startPayment } from "../payments/flow.js"

export function renderCheckout(el, cart) {
  el.innerHTML = `
    <h1>Checkout</h1>
    <form id="shipping-form">
      <input name="name" placeholder="Full name" required />
      <input name="address" placeholder="Street address" required />
      <button type="submit">Pay ${cart.total}</button>
    </form>`
  el.querySelector("#shipping-form").addEventListener("submit", async (e) => {
    e.preventDefault()
    const result = await startPayment(cart)
    el.innerHTML = result.ok ? "<h1>Order confirmed</h1>" : "<h1>Payment failed</h1>"
  })
}
