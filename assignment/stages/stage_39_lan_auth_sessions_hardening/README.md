# Этап 39 / LAN-05. Усиление авторизации и сессий

## Цель

Закрыть пропущенный LAN-05 этап для локальной сети и desktop-клиентов: вход пользователей должен быть привязан к типу клиента и устройству, сессии должны истекать и отзываться через API, а права должны проверяться только сервером.

## Project Tree

```text
code
├── apps/api/src/core
│   ├── mobile-access.ts     # clientType/clientFamily/lifetime policy
│   ├── store.ts             # session source of truth, audit, revocation
│   ├── routes.ts            # auth/session/device API
│   └── auth.ts              # API-side bearer and permission enforcement
├── apps/api/src/mobile-*    # mobile role preflight before session creation
├── apps/web                 # HttpOnly cookie shell
├── apps/mobile              # mode-specific HttpOnly cookie shell
├── apps/desktop             # API client and renderer boundary
└── packages/shared
    ├── api-contract.ts
    └── browser-shell.ts
```

## Что Сделано

- Добавлен `clientFamily = web | desktop | mobile` поверх точного `clientType`.
- Public session payload больше не отдает `accessTokenHash` и `refreshTokenHash`.
- В session list добавлены `status`, `isExpired`, `isRevoked`.
- Login/refresh/logout/revoke audit дополнен `clientFamily`, device context и expiry metadata.
- Добавлен `POST /api/v1/me/devices/logout` для logout конкретного устройства по `deviceId + clientType/clientFamily`.
- Web/mobile shell sessions получили TTL по `refreshExpiresAt` и cookie `Max-Age`.
- Mobile driver/logist/manager проверяют роль до создания scoped session.
- Shared API contract обновлен до `2026-05-14.public-api.v2`.
- Добавлен статический тест, что web/mobile bundles не кладут bearer/refresh tokens в Web Storage.
- Добавлен desktop API test, подтверждающий, что роль блокируется сервером, а не desktop-клиентом.
- Документация вынесена в [Auth And Sessions](../../../code/docs/AUTH_SESSIONS.md).

## Acceptance Checklist

- [x] Сессии различают `web`, `desktop`, `mobile` family и точный client type.
- [x] Audit login/logout/revoke содержит device context.
- [x] Пользователь может отозвать конкретную сессию и все сессии выбранного устройства.
- [x] Access и refresh sessions имеют срок действия; shell-cookie слой не живет бесконечно.
- [x] Browser/renderer localStorage и sessionStorage не используются для bearer/refresh tokens.
- [x] RBAC проверяется API, desktop не принимает authorization-решения.
- [x] Mobile wrong-role login не создает сессию.

## Verification

Проверки этапа:

```bash
npm run lint
npm test
```
