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



## Decision 3: Order.delivery_address

- **Status:** Approved by the team
- **Field:** `Order.delivery_address`
- **Selected type:** `JSONField`

### Reason

`Order.delivery_address` stores an organized historical snapshot of the delivery address at the time the order is created. The value must not change if the user's current address changes later.

The backend will validate the address structure and will not trust a total or delivery data sent from React without validation.


### Approved structure

The address snapshot must use the following structure:

```json
{
  "address_line": "...",
  "district_id": 0,
  "district_name": "...",
  "governorate_id": 0,
  "governorate_name": "...",
  "additional_details": "..."
}
```

### Rules

- `address_line` stores the main address text.
- `district_id` and `governorate_id` store the location identifiers at order creation time.
- `district_name` and `governorate_name` preserve the historical names displayed to the user.
- `additional_details` stores optional delivery instructions.
- The snapshot must not change when the user's current address changes.
- The JSON snapshot is historical data and is not a replacement for geographic relationships.