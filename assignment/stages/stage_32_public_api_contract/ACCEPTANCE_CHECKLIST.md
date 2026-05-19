# Acceptance Checklist

- [x] `packages/shared/src/api-contract.ts` содержит public route map, client rules и invariants.
- [x] API публикует `GET /api/v1/client/contract`.
- [x] `/api/v1/version` содержит актуальный stage marker и `publicApiContractVersion`.
- [x] `apps/desktop` создан как API-only client adapter.
- [x] Desktop config запрещает server data-source env variables.
- [x] Desktop login пишет `clientType = desktop` и device metadata в session.
- [x] Web/mobile shell API base resolution вынесен в shared helper.
- [x] LAN/cloud client profiles требуют явный API base.
- [x] Добавлены tests для shared contract и desktop/client сценария.
- [x] Обновлены docs и indexes.
