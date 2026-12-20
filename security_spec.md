# Security Specification — Control de Gastos Semanales y Mensuales

## 1. Data Invariants
1. **Single-Owner Personal Isolation**: Every document in `/users/{userId}/weeklyExpenses/{expenseId}` and `/users/{userId}/monthlyBudgets/{budgetId}` can only be read, listed, created, updated, or deleted when:
   - `request.auth != null`
   - `request.auth.uid == userId`
   - `request.auth.token.email_verified == true`
   - `request.auth.token.email == "kevinbastidas784@gmail.com"`
2. **Identity Integrity**: `incoming().ownerId == request.auth.uid` on create and `incoming().ownerId == existing().ownerId` (immutable) on update.
3. **Bounded Period Domain**:
   - `Año`: integer `2000..2100`
   - `Mes`: integer `1..12`
   - `Semana`: integer `1..4` (strictly 4 weeks per month)
4. **Non-Negative Bounded Amounts**: All monetary fields (`valorMercado`, `valorTuti`, `presupuestoTotal`, category budgets, and item `valor`) must be numeric (`int` or `float`), `>= 0`, and `<= 1000000`.
5. **Bounded Nested Lists**: `GatosAdicionales`, `Carro`, and `TarjetaCredito` must each be a list with `.size() <= 50`. If non-empty, element `[0]` must be a map with exact keys `['valor', 'detalle']`, valid non-negative `valor`, and `detalle` string of length `1..120`.
6. **Strict Keys (Anti-Shadow Fields)**: Both `create` and `update` enforce `hasAll` + `hasOnly` inside the validation helper, and `update` additionally enforces `affectedKeys().hasOnly(...)` with immutable `ownerId`, `createdAt`, `Año`, `Mes` (and `Semana`/`id` on weekly expenses).
7. **Temporal Integrity**: `createdAt == request.time` on create; `updatedAt == request.time` on create and update; `createdAt` immutable on update.
8. **Path Variable Hardening**: Every single-document operation (`get`, `create`, `update`, `delete`) enforces `isValidId(userId)` and `isValidId(expenseId|budgetId)` matching `^[a-zA-Z0-9_\-]+$` and `.size() <= 128`.
9. **Default-Deny Safety Net**: Global `match /{document=**} { allow read, write: if false; }` is declared first.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read/write** (`request.auth == null`) on `/users/{uid}/weeklyExpenses`.
2. **Email spoof attack** (`email: "kevinbastidas784@gmail.com"`, `email_verified: false`).
3. **Wrong Google account** (`email: "attacker@gmail.com"`, `email_verified: true`) targeting owner's path.
4. **Cross-user path hijack** (owner UID mismatches `{userId}` path segment).
5. **Identity spoofing on create** (`ownerId: "other-uid"` != `request.auth.uid`).
6. **Shadow / ghost field injection** (extra field `isAdmin: true` or `role: "admin"` on create or update).
7. **Invalid week number** (`Semana: 5` or `Semana: 0`).
8. **Negative amount poisoning** (`valorMercado: -25` or `presupuestoTotal: -100`).
9. **Unbounded array / DoW attack** (`GatosAdicionales` with 51+ elements).
10. **Client-spoofed timestamp** (`createdAt` or `updatedAt` set to a past timestamp instead of `request.time`).
11. **Immutable field tampering** (changing `createdAt`, `ownerId`, `Año`, `Mes`, or `Semana` on update).
12. **Path ID poisoning** (document ID containing invalid characters or length > 128 chars).

## 3. Verification
Automated static analysis is performed via `@firebase/eslint-plugin-security-rules`, followed by deployment via `fax.DeployRules`.
