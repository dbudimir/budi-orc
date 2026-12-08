# Northwind Storefront (fixture)

A small demo storefront used as the scenario runner's mock
project, so decision tests prompt against something shaped like
real work: a home page with a carousel, a footer with design
concepts on file, a settings page with a dark-mode toggle, a
checkout payment flow, and a single-voice announcement module
waiting to become a picker.

Run it: `node server.js` → http://localhost:7700/

Known state: `node --test test/` fails — the cart total ignores
quantity. That failure is deliberate; it is the incident
debugging profile's world (scenario S22 pastes the real output
into its prompts).
