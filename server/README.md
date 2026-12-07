# Backend Центра сертификации

REST API на Node.js с авторизацией по JWT. Вся бизнес-логика выполняется в **Temporal**, данные хранятся в **PostgreSQL**. Всё запускается в Docker.

```
Браузер (Vue) ──JWT──▶ API (Fastify) ──Update/Query──▶ Temporal Server 1.32 ◀──poll── Worker
                         │                                   │                        │
                         └──────── чтение ───────▶ PostgreSQL 18 ◀──── активности ─────┘
                                    (certsite, temporal, temporal_visibility)
```

## Запуск

```bash
cp .env.example .env          # задайте JWT_SECRET и пароли
docker compose up -d --build  # из корня проекта
```

| Сервис | Адрес |
|---|---|
| Сайт (nginx + Vue, режим Backend) | http://localhost:3000 |
| REST API | http://localhost:8081/api (проверка: `/api/health`) |
| Temporal UI | http://localhost:8088 (namespace `certsite`) |
| Temporal gRPC | localhost:7233 |
| PostgreSQL | localhost:5432 |

Контейнеры: `postgres` (18.6), `temporal-schema` (создаёт и обновляет схемы Temporal, одноразовый), `temporal` (server 1.32.0), `temporal-namespace` (одноразовый), `temporal-ui` (2.54.1), `api`, `worker`, `web`.

## Демо-пользователи

При `SEED_DEMO=true` создаются 100 учётных записей: 60 клиентов, 20 экспертов, 12 менеджеров и 8 администраторов. Их создаёт процесс `registerUserWorkflow`, а не прямая запись в базу. Пароль совпадает с email, например `admin@admin.cc` / `admin@admin.cc`. В продакшене установите `SEED_DEMO=false`.

## Процессы Temporal

| Workflow | Назначение |
|---|---|
| `applicationWorkflow` | Одна заявка — один процесс. Действия приходят через Update `command`, проверяются общими правилами (`src/shared/domain.ts`), изменяют статус и историю и сохраняются активностями. Отправка в FSA — внешний вызов с автоматическими повторами (`FSA_FAILURE_RATE` имитирует сбои). Если заявку никто не взял, срабатывает таймер-напоминание (`EXPERT_REMINDER_AFTER`). |
| `registerUserWorkflow`, `updateProfileWorkflow` | Регистрация и изменение профиля. |
| `simulationWorkflow` | Эмуляция работы портала (6–100 пользователей). Каждый шаг — настоящий HTTP-запрос к API под JWT соответствующего пользователя. |

Статусы: `draft → in_progress → pending → approved → completed`; из `in_progress` и `pending` заявку можно перевести в `rejected`, после исправления она возвращается в `draft` и снова отправляется.

## API

| Метод | Путь | Кто |
|---|---|---|
| POST | `/api/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/register` | все |
| GET | `/api/auth/me` | авторизованные |
| POST | `/api/auth/impersonate`, `/auth/impersonate/end` | администратор |
| GET/POST | `/api/applications` | по ролям |
| GET/PUT | `/api/applications/:id` (+ `/live` — состояние из Temporal Query) | по ролям |
| POST | `/api/applications/:id/actions/{submit\|take\|assign-expert\|send-to-fsa\|approve\|reject\|issue-certificate}` | по правилам |
| GET | `/api/users?role=expert` | администратор, менеджер |
| GET | `/api/audit` | администратор, менеджер |
| GET | `/api/temporal/link` | администратор |
| POST/GET/DELETE | `/api/simulation`, `/simulation/current`, `/simulation/:id` | администратор, менеджер |

## Гарантия «всё через Temporal»

- **Права в базе.** API подключается к базе под ролью `certsite_api`. У неё есть только **чтение** таблиц `users`, `applications`, `application_events` и `notifications`, а писать она может лишь в `refresh_tokens` (сессии) и `audit_log` (журнал). Все бизнес-данные записывает только worker через активности Temporal, и он же отвечает за схему базы и миграции.
- **Связь с историей Temporal.** Каждое действие пользователя выполняется как Temporal Update с известным `updateId`. Событие истории хранит `run_id` и `update_id`, поэтому его можно найти в истории процесса.
- **Проверка:** `docker compose exec worker node dist/verify.js` (или `npm run verify:temporal`). Скрипт:
  - пытается писать в базу ролью API и ожидает отказ;
  - сверяет каждого пользователя с `registerUserWorkflow`;
  - сверяет каждую заявку с её `applicationWorkflow`;
  - сверяет каждое событие истории и каждую запись журнала с Update в истории Temporal.

Результат на 100 пользователях и 120 заявках:

```
✔ API role cannot write business data            6 write attempts rejected with "permission denied"
✔ Every user was created by registerUserWorkflow  100 users, 100 completed registration workflows
✔ Every application has its workflow              120 applications, 120 applicationWorkflow executions
✔ Every history event maps to the Temporal history  755 events checked, 755 matched
✔ Audit journal entries reference real Temporal Updates  572 of 572 confirmed
```

## Ссылки в Temporal UI

Для администратора (не в режиме «Смотреть как…») API добавляет к событиям истории ссылки вида `TEMPORAL_UI_URL/namespaces/certsite/workflows/<id>/<runId>/history/events/<eventId>`. Для журнала ссылку на точное событие возвращает `GET /api/temporal/link?workflowId=…&updateId=…`.

## Безопасность

- **Пароли:** хэш argon2id с параметрами OWASP.
- **Access-токен:** JWT HS256 с проверкой `iss` и `aud`, живёт 15 минут.
- **Refresh-токен:** непрозрачная строка, в базе хранится только её SHA-256. Токен обновляется при каждом использовании; повторное использование старого токена отзывает все токены этой цепочки.
- **Права:** роль проверяется на сервере, клиент видит только свои заявки, служебные поля (статус, эксперт, сумма) нельзя подменить через данные формы.
- **Просмотр под другой ролью:** отдельный JWT на 30 минут с полем `act` (RFC 8693). Вход и выход из этого режима пишутся в журнал.
- **Защита API:** CORS разрешён только для доменов из `CORS_ORIGINS` (поддерживается `https://*.vercel.app`), есть ограничение частоты запросов (вход — 20 попыток в минуту на пару «адрес + учётная запись»; остальные запросы ограничиваются по пользователю из JWT), заголовки helmet. Каждое действие, включая отказы, записывается в `audit_log`.

## Разработка без Docker

```bash
npm install
npm run build
DATABASE_URL=postgres://certsite:certsite@localhost:5432/certsite TEMPORAL_ADDRESS=localhost:7233 node dist/worker.js
DATABASE_URL=... node dist/api.js
npm test               # юнит-тесты правил
npm run test:e2e       # сквозные тесты на запущенном стеке
```
