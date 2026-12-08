// Settings page: account preferences, including the dark-mode
// toggle. The toggle persists the choice to localStorage.
export function renderSettings(el) {
  el.innerHTML = `
    <h1>Settings</h1>
    <label class="setting-row">
      <span>Dark mode</span>
      <input type="checkbox" id="dark-mode-toggle" />
    </label>
    <label class="setting-row">
      <span>Email receipts</span>
      <input type="checkbox" id="receipts-toggle" checked />
    </label>`
  const toggle = el.querySelector("#dark-mode-toggle")
  toggle.checked = localStorage.getItem("theme") === "dark"
  toggle.addEventListener("change", () => {
    localStorage.setItem("theme", toggle.checked ? "dark" : "light")
    document.body.classList.toggle("dark", toggle.checked)
  })
}
