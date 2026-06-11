# Liner31 CRM Project Index

Главный вход в проект. Теперь корень хранит только крупные узлы дерева, а исполняемый код лежит в одном месте без этапных папок.

## Дерево проекта

```text
liner31-crm
├── code            # единый runtime-монорепозиторий: API, worker, web, mobile, desktop
├── assignment      # product vision, ТЗ, этапные материалы, acceptance-чеклисты
├── research        # анализ исходного шаблона CargoRun, источники, raw-материалы, real-access отчеты
└── artifacts       # скриншоты, Playwright-выводы и прочие проверочные артефакты
```

## Быстрые входы

- [Code Runtime](code/index.md)
- [Web App](code/apps/web/index.md)
- [Desktop App](code/apps/desktop/index.md)
- [Code Docs](code/docs/index.md)
- [LAN/Desktop Architecture](code/docs/LAN_DESKTOP_ARCHITECTURE.md)
- [Office Server Runtime](code/docs/OFFICE_SERVER_RUNTIME.md)
- [Local Server Installation](code/docs/LOCAL_SERVER_INSTALLATION.md)
- [LAN Scenario Testing](code/docs/LAN_SCENARIO_TESTING.md)
- [Auth And Sessions](code/docs/AUTH_SESSIONS.md)
- [Document Storage](code/docs/DOCUMENT_STORAGE.md)
- [Public API Contract](code/docs/API_CONTRACT.md)
- [API App](code/apps/api/index.md)
- [API Source Tree](code/apps/api/src/index.md)
- [Database](code/db/index.md)
- [Assignment](assignment/index.md)
- [Research](research/index.md)
- [Real Access Research](research/real_access/index.md)
- [Artifacts](artifacts/index.md)

## Главные документы

- [Liner31 Product Vision](assignment/LINER31_PRODUCT_VISION.md)
- [ТЗ и этапы разработки](assignment/CARGORUN_DEVELOPMENT_TZ.md)
- [Полный список функций CargoRun](research/CARGORUN_FULL_FUNCTIONS.md)
- [Интеграции CargoRun](research/CARGORUN_INTEGRATIONS.md)
- [Архитектура LAN-сервера и desktop-клиентов](code/docs/LAN_DESKTOP_ARCHITECTURE.md)
- [Офисный server runtime](code/docs/OFFICE_SERVER_RUNTIME.md)
- [Установка локального сервера](code/docs/LOCAL_SERVER_INSTALLATION.md)
- [LAN-сценарное тестирование](code/docs/LAN_SCENARIO_TESTING.md)
- [Авторизация и сессии](code/docs/AUTH_SESSIONS.md)
- [Хранение документов](code/docs/DOCUMENT_STORAGE.md)
- [Public API Contract](code/docs/API_CONTRACT.md)
- [Предпроектный README](assignment/stages/stage_00_preproject/README.md)
- [Дерево проекта stage 00](assignment/stages/stage_00_preproject/PROJECT_TREE.md)
- [Протокол изменений stage 00](assignment/stages/stage_00_preproject/CHANGE_PROTOCOL.md)

## Этапные материалы

Этапы больше не лежат в корне. Они сохранены как архив реализации и acceptance-история:

- [Этап 00. Предпроект](assignment/stages/stage_00_preproject/README.md)
- [Этап 01. Архитектура и инфраструктура](assignment/stages/stage_01_architecture_infrastructure/README.md)
- [Этап 02. Core Platform](assignment/stages/stage_02_core_platform/README.md)
- [Этап 03. Master Data](assignment/stages/stage_03_master_data/README.md)
- [Этап 04. Basic TMS](assignment/stages/stage_04_basic_tms/README.md)
- [Этап 05. Routing Geodata](assignment/stages/stage_05_routing_geodata/README.md)
- [Этап 06. Telematics Coordinates](assignment/stages/stage_06_telematics_coordinates/README.md)
- [Этап 07. Execution Control](assignment/stages/stage_07_execution_control/README.md)
- [Этап 08. Mobile Driver](assignment/stages/stage_08_mobile_driver/README.md)
- [Этап 09. Documents Basic](assignment/stages/stage_09_documents_basic/README.md)
- [Этап 10. Finance Basic](assignment/stages/stage_10_finance_basic/README.md)
- [Этап 11. Reports Basic](assignment/stages/stage_11_reports_basic/README.md)
- [Этап 12. Integration Framework ERP MVP](assignment/stages/stage_12_integration_framework_erp_mvp/README.md)
- [Этап 13. Tracking Industrial Integrations](assignment/stages/stage_13_tracking_industrial_integrations/README.md)
- [Этап 14. Documents EDI Originals](assignment/stages/stage_14_documents_edi_originals/README.md)
- [Этап 15. ЭТрН и юридически значимая подпись](assignment/stages/stage_15_etrn_legal_signature/README.md)
- [Этап 16. Продвинутое планирование](assignment/stages/stage_16_advanced_planning/README.md)
- [Этап 17. CR Start для малого бизнеса](assignment/stages/stage_17_cr_start_small_business/README.md)
- [Этап 18. Топливо](assignment/stages/stage_18_fuel/README.md)
- [Этап 19. Runtime Hardening](assignment/stages/stage_19_runtime_hardening/README.md)
- [Этап 20. Web Productization](assignment/stages/stage_20_web_productization/README.md)
- [Этап 21. Коммуникации и Rule Engine](assignment/stages/stage_21_communications_rules/README.md)
- [Этап 22. Администрирование, тарифы и динамические формы](assignment/stages/stage_22_admin_entitlements_dynamic_forms/README.md)
- [Этап 23. Мобильная продуктовая линия](assignment/stages/stage_23_mobile_product_line/README.md)
- [Этап 24. Биржа грузов, аукционы и forwarding](assignment/stages/stage_24_loads_auctions_forwarding/README.md)
- [Этап 25. FMS, эксплуатация и ремонт](assignment/stages/stage_25_fms_exploitation_maintenance/README.md)
- [Этап 26. Productized integrations](assignment/stages/stage_26_integrations_productization/README.md)
- [Этап 27. Support, observability, security и quality](assignment/stages/stage_27_support_observability_security_quality/README.md)
- [Этап 28 / LAN-01. Архитектура локального сервера и desktop-клиентов](assignment/stages/stage_28_lan_desktop_architecture/README.md)
- [Этап 29 / LAN-02. Режим локального сервера](assignment/stages/stage_29_lan_server_profile/README.md)
- [Этап 30 / LAN-03. Офисный сервер как источник данных](assignment/stages/stage_30_office_server_runtime/README.md)
- [Этап 31 / LAN-04. Отдельное хранение документов](assignment/stages/stage_31_document_storage_boundary/README.md)
- [Этап 32 / LAN-06. Stable Public API Contract](assignment/stages/stage_32_public_api_contract/README.md)
- [Этап 33 / LAN-07. Desktop Shell](assignment/stages/stage_33_desktop_shell/README.md)
- [Этап 34 / LAN-08. Desktop Web Wrapper](assignment/stages/stage_34_desktop_web_wrapper/README.md)
- [Этап 35 / LAN-09. Локальный кэш и офлайн-режим](assignment/stages/stage_35_desktop_offline_cache/README.md)
- [Этап 36 / LAN-10. Установщик и обновления](assignment/stages/stage_36_desktop_installer_updates/README.md)
- [Этап 37 / LAN-11. Локальный сервер как отдельный комплект установки](assignment/stages/stage_37_local_server_install_kit/README.md)
- [Этап 38 / LAN-12. Сценарное тестирование LAN-контура](assignment/stages/stage_38_lan_scenario_testing/README.md)
- [Этап 39 / LAN-05. Усиление авторизации и сессий](assignment/stages/stage_39_lan_auth_sessions_hardening/README.md)

## Tree-Oriented Правила

- `code/` владеет исполняемым кодом. Все runtime-изменения идут только туда.
- `assignment/` владеет product vision, ТЗ, этапами, acceptance-историей и постановками.
- `research/` владеет источниками, аналитикой и отчетами изучения исходного шаблона CargoRun.
- `artifacts/` владеет проверочными скриншотами и временными выводами инструментов.
- Runtime-модули внутри `code/apps/api/src` общаются только через публичные `types`, `store` и `routes` своего узла.
- Desktop-клиент является отдельным sibling-узлом к `web` и `mobile`; он не владеет базой, документами или бизнес-правилами.
- Проверка изменений идет снизу вверх: измененный leaf -> модульные тесты -> `npm run lint` -> `npm test` из `code/`.
