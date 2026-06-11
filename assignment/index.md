# Assignment Index

`assignment/` хранит product vision, постановку задачи, ТЗ и историю реализации по этапам. Здесь нет исполняемого runtime-кода.

## Содержимое

```text
assignment
├── LINER31_PRODUCT_VISION.md
├── CARGORUN_DEVELOPMENT_TZ.md
└── stages
    ├── stage_00_preproject
    ├── stage_01_architecture_infrastructure
    └── ...
```

## Быстрые Входы

- [Liner31 Product Vision](LINER31_PRODUCT_VISION.md)
- [ТЗ и этапы разработки](CARGORUN_DEVELOPMENT_TZ.md)
- [Дорожная карта довнедрения по коду и Research](IMPLEMENTATION_ROADMAP_FROM_CODE_AND_RESEARCH.md)
- [Этап 19. Runtime Hardening](stages/stage_19_runtime_hardening/README.md)
- [Этап 20. Web Productization](stages/stage_20_web_productization/README.md)
- [Этап 21. Коммуникации и Rule Engine](stages/stage_21_communications_rules/README.md)
- [Этап 22. Администрирование, Entitlements и Dynamic Forms](stages/stage_22_admin_entitlements_dynamic_forms/README.md)
- [Этап 23. Mobile Product Line](stages/stage_23_mobile_product_line/README.md)
- [Этап 24. Loads, Auctions и Forwarding](stages/stage_24_loads_auctions_forwarding/README.md)
- [Этап 25. FMS, Exploitation и Fleet Maintenance](stages/stage_25_fms_exploitation_maintenance/README.md)
- [Этап 26. Productize Real Integrations](stages/stage_26_integrations_productization/README.md)
- [Этап 27. Support, Observability, Security и Quality](stages/stage_27_support_observability_security_quality/README.md)
- [Этап 28 / LAN-01. Архитектура локального сервера и desktop-клиентов](stages/stage_28_lan_desktop_architecture/README.md)
- [Этап 29 / LAN-02. Режим локального сервера](stages/stage_29_lan_server_profile/README.md)
- [Этап 30 / LAN-03. Офисный сервер как источник данных](stages/stage_30_office_server_runtime/README.md)
- [Этап 31 / LAN-04. Отдельное хранение документов](stages/stage_31_document_storage_boundary/README.md)
- [Этап 32 / LAN-06. Stable Public API Contract](stages/stage_32_public_api_contract/README.md)
- [Этап 33 / LAN-07. Desktop Shell](stages/stage_33_desktop_shell/README.md)
- [Этап 34 / LAN-08. Desktop Web Wrapper](stages/stage_34_desktop_web_wrapper/README.md)
- [Этап 35 / LAN-09. Локальный кэш и офлайн-режим](stages/stage_35_desktop_offline_cache/README.md)
- [Этап 36 / LAN-10. Установщик и обновления](stages/stage_36_desktop_installer_updates/README.md)
- [Этап 37 / LAN-11. Локальный сервер как отдельный комплект установки](stages/stage_37_local_server_install_kit/README.md)
- [Этап 38 / LAN-12. Сценарное тестирование LAN-контура](stages/stage_38_lan_scenario_testing/README.md)
- [Этап 39 / LAN-05. Усиление авторизации и сессий](stages/stage_39_lan_auth_sessions_hardening/README.md)
- [Предпроект](stages/stage_00_preproject/README.md)
- [Дерево stage 00](stages/stage_00_preproject/PROJECT_TREE.md)
- [Протокол изменений stage 00](stages/stage_00_preproject/CHANGE_PROTOCOL.md)

## Правила

- Каноническое product vision и новые требования фиксируются здесь.
- Новый runtime-код пишется в `../code/`.
- Если требование становится реализованным API, рядом обновляется документация в `../code/docs/`.
