# Security review checklist

This review covers the current application source and the live Netlify response previously checked. It does not verify the current Firebase Realtime Database rules, because no rules file is present in the repository and the Firebase Console configuration is not available here.

| # | Severity | File | Lines | Finding and status | Confidence |
|---|----------|------|-------|--------------------|------------|
| 1 | 🟠 HIGH | `firebase-vault.js`, `script.js` | `firebase-vault.js:115,150`; `script.js:482,548` | **Server-side unlock enforcement is unverified.** The app limits reads and hides letters client-side, which is not a security boundary. The rules previously shared for review appeared to check `unlockAt` against Firebase server time, but the currently deployed rules could not be confirmed. Verify that visitor reads of each record require a valid `unlockAt` no later than server `now`. | 10/10 |
| 2 | 🟠 HIGH | `firebase-vault.js` | `25,185,224` | **Client-side admin check is fixed; server authorization is unverified.** The source checks the configured admin UID for admin loading, saving, and deletion. Confirm that deployed database rules also restrict writes and deletes to that UID; frontend checks alone can be bypassed. | 10/10 |
| 3 | ⚪ LOW | `script.js` | `445,668,717,1484` | **Stored-content XSS appears mitigated.** Letter, label, and date content is rendered as text rather than HTML. The remaining envelope template uses `innerHTML` only with static markup and validated numeric/known-seal values, not stored letter content. | 10/10 |
| 4 | ⚪ LOW | `netlify.toml` | `26` | **Security headers are configured and live-verified.** The observed live response used the enforced CSP matching the configuration, `X-Content-Type-Options: nosniff`, `Permissions-Policy`, and `X-Frame-Options: DENY`; Referrer-Policy and HSTS were also present. HSTS is supplied by the live platform configuration and was left unchanged in the repository. | 10/10 |
| 5 | 🟡 MEDIUM | `firebase-vault.js` | `50` | **Client-side record validation is implemented; database-side schema validation is unverified.** The client validates record shape, field types and lengths, calendar dates, and consistency between the date and `unlockAt`. Confirm whether deployed database rules enforce the corresponding constraints for direct writes. | 10/10 |
| 6 | 🟡 MEDIUM | `firebase-vault.js`, `script.js` | `firebase-vault.js:218,224`; `script.js:1841` | **Multi-path operations can partially succeed.** The normal save form submits one message at a time. Multi-message saves are not atomic, and deletion across legacy/canonical paths can partially complete; deletion waits for every outcome, reports failed paths, and permits retry. No automatic rollback is performed. | 10/10 |

## Recommended follow-up

Review the current Firebase Realtime Database rules in Firebase Console. Confirm server-time unlock checks for visitor reads, exact-UID write/delete restrictions, and any desired database-side schema validation. Do not treat client checks as a substitute for these rules.

No application code, Firebase rules, or deployment settings were changed as part of this review.
