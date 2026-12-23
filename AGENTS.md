# Alif POS agent instructions

Before changing this project, read [instructions/PROJECT_RULES.md](instructions/PROJECT_RULES.md) completely.

These rules apply to every coding, debugging, UI, database, print, and refactoring task:

- Preserve existing billing calculations, rounding, advance, return, balance, stock, and invoice logic unless the user explicitly requests a calculation change.
- Do not remove, rename, repurpose, or silently change keyboard shortcuts. Check the shortcut list in `src/components/HelpModal.jsx` and the detailed rules before changing keyboard behavior.
- Keep Billing, Preview, Copy, WhatsApp, and thermal Print output based on the same receipt template and order.
- Preserve imported database values and migration compatibility. Never mass-convert stored values without explicit approval.
- Make the smallest scoped change that satisfies the request. Do not clean up unrelated code or alter unrelated layout.
- Billing item tables start with 15 empty product rows; keep empty rows out of invoice calculations and persistence.
- Return item tables start with one empty row and append one more only after a product is selected; do not pad return tables to the Billing row count.
- All 15 default empty Billing product rows remain reachable through the existing Up/Down row navigation; an empty suggestion list must not trap those keys.
- Alt+F8 returns to Billing from another page and opens a new bill tab when already on Billing; plain F8 keeps opening a new bill.
- In Billing, auto-select an exact customer-name match only when it is unique; keep duplicate-name matches available in the dropdown for manual selection.
- Keep keyboard focus visible and usable after page changes, dialogs, external actions, and application focus changes. On Billing, restore to Customer when no customer is selected; otherwise restore to the next empty Product row. Preserve a valid focused dialog control while a dialog is open.
- Development Vite and Electron must use `http://localhost:4500`; do not point Electron at another local app port.
- Sales History uses the shared keyboard-first page standard: ArrowUp/ArrowDown/ArrowLeft/ArrowRight move through controls, dropdowns, rows, and actions in both directions; Enter confirms or activates; Escape exits an active edit/dropdown; unique exact customer or product matches auto-select while duplicates remain selectable. Keep focus visible, text bold/high-contrast, and place page totals below the table.
- Future page work should reuse this standard without changing existing global shortcuts or business logic.
- Sales History inputs use two modes: focused controls remain in navigation mode until Enter activates editing; Enter confirms and advances, Escape exits editing without advancing. Arrow navigation follows visible layout in all four directions, with reverse movement and visible focus. Native date/select behavior and existing page shortcuts remain intact.
- Run `git diff --check` and `npm run build` after code changes.
- Report what changed and any verification result clearly.
