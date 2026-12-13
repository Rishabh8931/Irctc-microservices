# Google sign-in: account linking and concurrency

## In one minute

Google sign-in must connect a verified Google identity to exactly one local
user. The server verifies the Google ID token, finds or creates that user, then
issues its own access and refresh tokens.

The identity is the pair **provider + provider ID**:

| Google token claim | Stored value | Why it matters |
| --- | --- | --- |
| `sub` | `AuthProvider.providerId` | Stable ID for this Google account |
| `iss` | `AuthProvider.provider` | Identifies the token issuer |
| `email` | `User.email` | Finds a matching local account |
| `email_verified` | `User.emailVerified` | Must be `true` before linking |
| `given_name`, `family_name` | User's names | Required to create a new user |

The service checks the token signature, expiry, issuer, and configured audience
(`GOOGLE_CLIENT_ID`) before trusting any claim. The Google token is never used
as this service's session token.

## Account flow

```mermaid
flowchart TD
    A[Receive Google ID token] --> B{Token valid for this app?}
    B -- No --> X[Reject request]
    B -- Yes --> C[Read verified email, issuer, subject and names]
    C --> D[Start transaction and acquire identity locks]
    D --> E{Provider and provider ID already linked?}
    E -- Yes --> U[Return the linked local user]
    E -- No --> F{Does verified email match a local user?}
    F -- Yes --> G{Is a different Google ID already linked?}
    G -- Yes --> Y[Return conflict]
    G -- No --> H[Verify local email and create provider link]
    F -- No --> I{Are first and last names present?}
    I -- No --> Z[Return validation error]
    I -- Yes --> J[Create user and provider link together]
    H --> K[Commit transaction]
    J --> K
    U --> L[Issue app access and refresh tokens]
    K --> L
```

The repository handles three normal outcomes:

1. **Already linked:** return the user for `(provider, providerId)`.
2. **Existing local account:** match the verified email, mark it verified, and
   add the provider link. Keep the existing password and profile.
3. **New account:** insert the user and provider link in the same transaction.

If that user already has a different Google ID linked, return a conflict rather
than replacing the link.

## Why concurrency is a problem

A transaction makes writes atomic, but by itself it does not stop two
`READ COMMITTED` transactions from both seeing that a user does not exist:

```mermaid
sequenceDiagram
    participant A as Request A
    participant B as Request B
    participant DB as Database
    A->>DB: Look up email: no user
    B->>DB: Look up email: no user
    A->>DB: Insert user and provider
    B->>DB: Insert user and provider
```

There is no user row to lock yet. Without constraints, both requests could
create duplicates. With constraints alone, one request gets a unique-key error
instead of cleanly returning the user created by the other request.

## The protection used here

The implementation combines **advisory locks**, **unique constraints**, and a
**bounded retry**:

1. Inside a PostgreSQL transaction, lock keys based on normalized email and
   provider identity. Acquire the keys in sorted order so concurrent requests
   use the same lock order.
2. Look up the provider identity and email, then link or create the records.
   The transaction releases its locks automatically when it commits or rolls
   back.
3. Keep unique indexes as the final correctness check:
   - `User.email`
   - `AuthProvider(provider, providerId)`
   - `AuthProvider(userId, provider)`
4. If a concurrent writer that does not use the advisory lock wins a unique-key
   race, re-read/retry once. Return the winning account if it now exists;
   otherwise return an explicit conflict.

With the lock in place, the successful race looks like this:

```mermaid
sequenceDiagram
    participant A as Request A
    participant B as Request B
    participant DB as Database
    A->>DB: Start transaction and lock email plus provider ID
    B->>DB: Start transaction and request the same locks
    Note over B,DB: Request B waits for the locks
    A->>DB: Create user and provider link
    A->>DB: Commit transaction
    DB-->>B: Grant locks after commit
    B->>DB: Find provider ID and return the user
```

Email is trimmed and lowercased on repository writes and compared
case-insensitively on lookup. If legacy data has multiple users whose email
addresses differ only by case, the request returns an ambiguity conflict instead
of choosing an account arbitrarily.

Only database work belongs inside this transaction. Google verification happens
before it; Redis and session-token work happen after it. This keeps remote
service delays from holding database locks open.

## Why this approach?

| Option | Good parts | Downsides |
| --- | --- | --- |
| Transaction only | Simple; makes the writes atomic | Does not stop two “not found” reads |
| Unique indexes + retry | Database is the final authority; works across writers | Requires explicit conflict recovery |
| Serializable transaction + retry | Database detects more conflicting transactions | More aborts/retries; unique errors still need handling |
| `SELECT ... FOR UPDATE` | Good for locking an existing row | Cannot lock a row that does not exist |
| Advisory transaction locks (used here) | Locks a key even before a row exists; narrow scope | PostgreSQL-specific; every cooperating writer must use the same keys |
| Table lock | Easy to reason about | Blocks unrelated users and scales poorly |
| Redis/distributed lock | Can coordinate multiple services | Expiry/crash complexity; database constraints are still required |

Do not remove the unique indexes even though advisory locks are used. Locks
coordinate this code path; constraints protect the data if another writer does
not follow the locking protocol.

## Important edge cases

- **Unverified email:** reject it before any account lookup or write.
- **Existing unverified local account:** a verified Google email can mark it
  verified; preserve its password and names.
- **Missing names:** an existing account can still be linked. A new account is
  rejected because the current `User` schema requires both names. Do not invent
  profile values.
- **Same Google subject, changed email:** return the already-linked user. Use a
  separate verified email-change flow; do not silently move the account.
- **Same email, different Google subject:** if a Google identity is already
  linked, return a conflict. Do not replace credentials based only on email.
- **Concurrent password signup:** repository writes normalize email and the
  unique email index prevents duplicates. Google linking retries if signup
  wins; if Google wins, password signup returns `USER_ALREADY_EXISTS`.
- **Duplicate legacy emails with different casing:** report ambiguity and
  resolve the data before linking.
- **Session storage fails after linking:** the database link remains valid; a
  later sign-in finds it and can issue a new session.
- **Database failure:** the transaction rolls back both the user and provider
  writes.
- **Advisory-lock hash collision:** unrelated requests may wait unnecessarily,
  but the unique indexes still protect correctness.

The migration renames the old `provierId` column and its index to
`providerId`. Apply that migration during deployment; do not rewrite an
already-applied migration.

## Interview answer

> “I made Google sign-in an idempotent account-linking flow. First I verify the
> token and audience. Then I use a transaction to find the Google subject,
> match its verified email, and either link or create the local account.
> Transactions alone do not prevent two requests from both reading a missing
> row, so I serialize matching requests with PostgreSQL transaction-scoped
> advisory locks. Unique indexes remain the final safeguard, and a bounded
> retry handles a race with other write paths. I preserve existing credentials
> and never replace a different provider identity based only on email.”
