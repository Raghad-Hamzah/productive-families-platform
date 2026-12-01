# Project Decisions

This document records implementation decisions that affect the database schema and backend behavior.

## Decision 1: VerificationDocument.document_type

- **GitHub Issue:** #1
- **Status:** Proposed - pending final team confirmation
- **Field:** `VerificationDocument.document_type`
- **Suggested choices:**
  - `identity`
  - `license`
  - `other`

These values are currently used as the proposed backend choices. They should be treated as final only after the team confirms the decision in GitHub Issue #1.

## Decision 2: Two-factor authentication fields

- **GitHub Issue:** #2
- **Status:** Approved by the team

The following rules were approved:

1. `TwoFactorChallenge.purpose` uses `admin_panel` as its current allowed value.
2. `TwoFactorAuth.secret` may be empty during the 2FA setup stage.
3. A non-empty secret is required before enabling 2FA.
4. The TOTP secret must be stored encrypted and must not be stored as plain text.

These rules are implemented in the Django models and covered by backend tests where applicable.

## Change control

Any change to these decisions must be discussed in the relevant GitHub Issue and reflected in this document before changing the related models, migrations, or tests.