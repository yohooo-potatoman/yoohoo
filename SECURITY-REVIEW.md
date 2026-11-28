# Security review checklist

This review covers the current application source, the live Netlify response previously checked, and the Firebase Realtime Database rules supplied for review. The rules findings are based on that supplied configuration; they were not independently fetched from Firebase Console.

| # | Severity | File | Lines | Finding and status | Confidence |
|---|----------|------|-------|--------------------|------------|
| 1 | ⚪ LOW | `firebase-vault.js`, `script.js` | `firebase-vault.js:115,123,150`; `script.js:1734` | **Server-side unlock gating is enforced for existing records.** Visitor reads require numeric `unlockAt` no later than Firebase server `now`. Client-side date gating is not the security boundary. | 10/10 |
| 2 | ⚪ LOW | `firebase-vault.js`, Firebase rules | `firebase-vault.js:25,185,224`; `monthsaries/.read`, `monthsaries/$monthary/.write` | **Admin authorization is enforced in source and the supplied rules.** Admin reads and record writes require the configured UID; frontend checks are an additional layer, not a substitute for rules. | 10/10 |
| 3 | ⚪ LOW | `script.js` | `445,668,717,1484` | **Stored-content XSS appears mitigated.** Letter, label, and date content is rendered as text rather than HTML. The remaining envelope template uses `innerHTML` only with static markup and validated numeric/known-seal values, not stored letter content. | 10/10 |
| 4 | ⚪ LOW | `netlify.toml` | `26` | **Security headers are configured and live-verified.** The observed live response used the enforced CSP matching the configuration, `X-Content-Type-Options: nosniff`, `Permissions-Policy`, and `X-Frame-Options: DENY`; Referrer-Policy and HSTS were also present. HSTS is supplied by the live platform configuration and was left unchanged in the repository. | 10/10 |
| 5 | 🟡 MEDIUM | `firebase-vault.js`, Firebase rules | `firebase-vault.js:50`; `monthsaries/$monthary/date`, `monthsaries/$monthary/unlockAt` | **Client and rules validation differ in two ways.** The client rejects impossible calendar dates and mismatched `date`/`unlockAt`, but the supplied rules accept dates matching the shape but not the calendar and do not enforce that consistency. The rules otherwise require the record fields, types, lengths, number/key consistency, and reject extra fields. | 10/10 |
| 6 | ⚪ LOW | `firebase-vault.js`, `script.js` | `firebase-vault.js:185,218,224`; `script.js:1695,1841` | **Multi-record saves are not atomic, but current save workflows send one record per call.** Migration is sequential and also sends one record per call. Deletion across legacy/canonical paths can partially complete; it waits for outcomes, reports failed paths, and permits retry. No atomic-write change is needed for current workflows. | 10/10 |
| 7 | ⚪ LOW | Firebase rules, `firebase-vault.js` | `monthsaries/$monthary/.read`; `firebase-vault.js:123` | **Accepted existence-probing trade-off.** The `!data.exists()` branch lets visitors read nonexistent paths; because locked existing paths are denied, probing can reveal whether a path exists, but not the locked letter contents. Keep this exception for now: visitor scanning reads individual paths in batches, and a denied missing path would reject a whole `Promise.all()` batch. A future reader could handle expected permission-denied responses per path before reconsidering the rule. | 10/10 |

## Current baseline

No immediate application or Firebase rules changes are recommended. Keep the current `!data.exists()` behavior and document existence probing as an accepted low-severity privacy risk. Revisit only if visitor reads are updated and tested to handle expected per-path permission denials safely.

No application code, Firebase rules, or deployment settings were changed as part of this review.
