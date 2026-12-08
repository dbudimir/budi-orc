// App menu: top navigation for the storefront. Sections are
// static today; the voice picker (src/voices/voices.js) is not
// exposed here yet.
const SECTIONS = [
  { id: "home", label: "Home", href: "/" },
  { id: "settings", label: "Settings", href: "/settings" },
  { id: "checkout", label: "Checkout", href: "/checkout" },
]

export function renderMenu(el) {
  el.innerHTML = SECTIONS.map((s) => `<a href="${s.href}">${s.label}</a>`).join("")
}

renderMenu(document.getElementById("app-menu"))
