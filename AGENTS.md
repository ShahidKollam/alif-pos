# Alif POS agent instructions

Before changing this project, read [instructions/PROJECT_RULES.md](instructions/PROJECT_RULES.md) completely.

These rules apply to every coding, debugging, UI, database, print, and refactoring task:

- Preserve existing billing calculations, rounding, advance, return, balance, stock, and invoice logic unless the user explicitly requests a calculation change.
- Do not remove, rename, repurpose, or silently change keyboard shortcuts. Check the shortcut list in `src/components/HelpModal.jsx` and the detailed rules before changing keyboard behavior.
- Keep Billing, Preview, Copy, WhatsApp, and thermal Print output based on the same receipt template and order.
- Preserve imported database values and migration compatibility. Never mass-convert stored values without explicit approval.
- Make the smallest scoped change that satisfies the request. Do not clean up unrelated code or alter unrelated layout.
- Run `git diff --check` and `npm run build` after code changes.
- Report what changed and any verification result clearly.
