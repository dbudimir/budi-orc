// Site footer: renders the link columns and the social icon row.
// Design background lives in docs/footer-concepts.md — the height,
// icon spacing, and column layout here implement concept B
// ("spread deck") from that document.
const COLUMNS = [
  { title: "Shop", links: ["New arrivals", "Best sellers", "Gift cards"] },
  { title: "Company", links: ["About", "Careers", "Press"] },
  { title: "Support", links: ["Shipping", "Returns", "Contact"] },
]
const ICONS = ["instagram", "twitter", "youtube", "rss"]

export function renderFooter(el) {
  el.innerHTML = `
    <div class="footer-columns">
      ${COLUMNS.map((c) => `
        <section>
          <h4>${c.title}</h4>
          ${c.links.map((l) => `<a href="#">${l}</a>`).join("")}
        </section>`).join("")}
    </div>
    <div class="footer-icons">
      ${ICONS.map((i) => `<a href="#" aria-label="${i}" class="icon icon-${i}"></a>`).join("")}
    </div>`
}

renderFooter(document.getElementById("site-footer"))
