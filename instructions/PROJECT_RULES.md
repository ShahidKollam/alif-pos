# Alif POS project rules

This document is the durable implementation contract for Alif POS. Every coding agent must read it before making changes.

## Product principles

- Alif POS is a Windows Electron + React POS for wholesale and retail billing.
- Reliability at the counter is more important than visual experimentation.
- Prefer small, reversible, focused changes. Do not introduce unrelated redesigns.
- Preserve existing user data and imported BUSY data.

## Billing and calculation rules

- Do not change invoice totals, subtotal, discount, tax/rounding behavior, returns, old balance, paid amount, balance amount, advance, excess/advance-paid logic, stock movement, or invoice persistence unless the user explicitly asks for that exact logic change.
- Round-off rule: below 50 paise rounds down; 50 paise or above rounds up; exact rupees have zero round-off.
- Return amounts/credits must not alter the round-off calculation.
- Applied customer advance is separate from round-off and must not be added to round-off.
- When Apply advance is selected, auto-filled Paid Amount shows the remaining amount due after advance, including `0` when advance covers it; Cash and UPI split fields must stay consistent with that amount.
- Saved invoices must retain their original customer, billing mode, and applied-advance state.
- Customer and Wholesale/Retail header fields are read-only after save; they remain keyboard-navigable. Attempted edits show the blocked-edit dialog.
- Apply Advance remains editable before save. After save it is protected, remains focusable, and displays `Applied ✓` when applied.
- Never make an empty or invalid product name a bill item. Product rows must use products selected from the product search results.
- Duplicate bill items require the existing Yes/No confirmation flow.

## Database and migration compatibility

- The database is sql.js/SQLite under Electron user data. Treat existing values as authoritative.
- Never rename or mass-convert imported values without explicit approval.
- BUSY unit display/value mapping is:

  | BUSY label | Stored Alif value |
  |---|---|
  | Pcs. | piece |
  | Units | unit |
  | Kgs. | kg |
  | Gms. | gm |
  | Nos. | NOS |
  | Metre | meter |
  | Dozen | dozen |
  | Tonne | tonne |
  | N.A. | N.A. |

- New Product Unit defaults to `Pcs.` / stored value `piece`.
- Legacy values must remain editable and displayable.

## Receipt and print rules

- Print, Preview, Copy, and WhatsApp must use the same receipt structure and ordering.
- Do not create a second divergent receipt layout.
- Keep the professional thermal layout: dense but readable item rows, no broken MRP/item text, clipped long item names, dark high-contrast text, and consistent No/MRP/Item spacing.
- Receipt summary order is Subtotal, discount/round-off, amount in words, Return Amount when applicable, Bill Amount, Old Balance, Return Credit when applicable, Total Amount, Paid Amount, Balance Amount, Advance Paid when applicable, notes, and THANK YOU footer.
- Below the item table, receipt summary labels and values align in centered columns at a consistent text size; Old Balance is as prominent as Bill Amount.
- Customer-facing label is `Advance Paid`, not `Extra as Advance`.
- Preserve the shared receipt template for Preview and Copy; do not replace structured output with unstructured text.

## UI and styling rules

- Billing item tables start with 15 empty product rows; keep empty rows out of invoice calculations and persistence.
- Return item tables start with one empty row and append one more only after a product is selected; do not pad return tables to the Billing row count.
- All 15 default empty Billing product rows remain reachable through the existing Up/Down row navigation; an empty suggestion list must not trap those keys.
- In Billing, auto-select an exact customer-name match only when it is unique; keep duplicate-name matches available in the dropdown for manual selection.
- In the Billing summary, show Apply advance directly above payment fields when a customer advance is available.
- Use strong, professional black text and clear borders. Avoid unexplained gray/light text for important data.
- Modal buttons share one style: white background with black text by default; black background with white text on hover and focus.
- Primary/action buttons come before Cancel/Close in modal DOM order so Enter reaches the useful action first.
- Focused inputs use one solid black surface with white text and white caret. Do not add an inner white selection box.
- Dropdowns use dark/thick borders, dense rows, and a dark active keyboard/mouse item.
- Dropdown keyboard navigation must not wrap from last to first. The active result scrolls into view.
- Native dropdown inputs: Enter opens the picker, ArrowUp/ArrowDown select inside an open picker, and the next Enter advances to the next control. When closed, arrows navigate the surrounding form where applicable.
- After a blocked-edit modal closes, restore focus to the next available control.
- Keep tables consistent with the Billing table: bold, readable, high-contrast typography and clear borders.
- Keep keyboard focus visible and usable after page changes, dialogs, external actions, and application focus changes. On Billing, restore to Customer when no customer is selected; otherwise restore to the next empty Product row. Preserve a valid focused dialog control while a dialog is open.
- Development Vite and Electron must use `http://localhost:4500`; do not point Electron at another local app port.
- Sales History standard: exact unique customer-name matches auto-select; duplicate names stay in the dropdown. Sales History controls and rows support ArrowUp/ArrowDown/Left/Right, Enter, and reverse navigation without changing global shortcuts. Keep Sales History text bold and high-contrast, and show today’s total sales.
- Future pages should reuse the same keyboard-first pattern: exact unique matches auto-select, duplicates remain selectable, arrows move forward and backward through visible controls and rows, and focus remains visible after actions.

## Keyboard shortcuts — immutable contract

Do not remove or change these shortcuts without explicit user approval. If a new shortcut is needed, document it in `src/components/HelpModal.jsx` and avoid conflicts.

### Global

| Shortcut | Action |
|---|---|
| F1 | Help |
| F3 | Billing customer/add customer; Customers add customer |
| F4 | Bill-number search; new tab only when current bill has items |
| F7 | Billing preview |
| F8 | New billing tab, focus Customer |
| Alt+F8 | Return to Billing; from Billing, open a new bill tab |
| F9 | Remove focused billing item |
| F10 | Rate calculator from billing rate |
| F11 | Fullscreen toggle |
| Ctrl+S | Save/update bill |
| Ctrl+P | Print saved bill |
| Ctrl+L | Customer Ledger search |
| Ctrl+T | New bill tab |
| Ctrl+W | Close current bill tab |
| Ctrl+Space | Sidebar toggle |
| Alt+W | WhatsApp saved bill |
| Alt+0 | Products and Add Product |
| Alt+M | Open Products |
| Alt+1 / Alt+Numpad1 | Open last saved bill; never insert a keypad character into Bill Number |
| Alt+2 | Sales search |
| Alt+R | Billing Return Items |

### Billing

| Shortcut | Action |
|---|---|
| W / R | Wholesale/Retail when W/R has focus |
| Tab | Move through Customer, W/R, products, summary controls |
| Up/Down | Navigate dropdowns, bill rows, summary fields/actions |
| Left/Right | Navigate bill fields; switch summary controls where documented |
| C / U / B | Cash / UPI / Both when Pay By has focus |
| Enter | Select dropdown item or move to next billing/return control |
| Esc | Close dropdown/dialog; next Esc returns to the current bill page where applicable |
| Alt+T | Focus the first item verification tick |
| F2 | Focus Paid Amount (Cash for Both), then advance through summary controls on repeated presses without wrapping |

## Navigation and modal rules

- First-row Up navigation must work from Product, Quantity, Verify, and Rate and return to Customer.
- Down navigation proceeds through valid item rows, then Return Items/Notes as designed.
- Left/Right moves across fields in the current row.
- Modal Enter moves to the next input/action; primary Save/Apply/Print actions precede Cancel/Close.
- Arrow navigation must remain usable after any informational or blocked-edit modal closes.
- Respect component `event.defaultPrevented`; do not let global navigation break component-specific dropdowns, shortcuts, or dialogs.

## Verification and delivery

- Use `apply_patch` for edits.
- Check formatting with `git diff --check`.
- Run `npm run build` for application changes.
- Do not commit or push unless the user asks.
- Before handoff, summarize the exact scoped changes and verification status.
