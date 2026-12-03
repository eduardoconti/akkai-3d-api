# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**akkai-3d** is the NestJS 11 + TypeScript + TypeORM + PostgreSQL backend of **Akkai**, a small business that sells 3D-printed products (sold at fairs/"feiras", in a store, online, on consignment, and through a monthly subscription club). It is used by ~3 people. The API manages products and stock, sales, budgets, the cash register and wallets, subscriptions, consignment and reports.

### Related repositories (siblings in `../`)

- `../akkai-3d-app` — ERP frontend (Vite/React, deployed on Vercel). Consumes this API.
- `../clube-akkai-app` — the Clube Akkai subscription project, under development (the public endpoints `publico/clube-akkai/*` serve it).
- `../controle-akkai` — 3D-printing automation project, also under development; separate from this API.

Changing an endpoint contract here usually means changing `akkai-3d-app` too.

### Hosting constraints (important for design decisions)

- API runs on the **Render free tier** (sleeps when idle → cold starts) and Postgres is serverless (**Neon/Supabase**, suspends and drops idle connections). Hence the pool config in `src/config/database.config.ts` and the `SWAGGER_ENABLED` flag.
- Sales happen at fairs with **weak signal**. Treat timeouts and 502/503/504 as "offline", not as user errors. Avoid adding requests that block the sale modal; prefer one request over paginated loops (see `GET /produto/catalogo`); keep CPU-heavy work (bcrypt, Swagger setup) off the hot path.
- **Offline sales**: `POST /venda` accepts `vendaOffline` and `chaveIdempotencia`. The idempotency key makes retries safe (a reused key is rejected). With `vendaOffline`, the caixa is resolved leniently (`ConsultaCaixa.resolverCaixaParaVendaOffline`): if the caixa was closed when the sale syncs, the sale is saved **without a caixa** (`idCaixa` null).

## Architecture

Domain-driven modular structure (bounded contexts). Root module: `src/app.module.ts`.

```
src/
├── auth/         # JWT login/refresh sessions, users, roles (papéis), permissions
├── venda/        # Sales, fairs (feira), price per product per fair, payments, trocas/devoluções
├── produto/      # Products, categories, stock movements, catalog endpoint
├── financeiro/   # Caixa, carteiras, despesas, taxas por meio de pagamento, ajustes, transferências
├── orcamento/    # Budgets (orçamentos) with items, converted into sales
├── assinatura/   # "Clube Akkai": planos, assinantes, ciclos mensais, kits; public showcase
├── consignacao/  # Revendedores, consignações, vendas/devoluções consignadas, PDF
├── notificacao/  # Alerts (open caixas, negative stock, pending budgets) via pluggable providers
├── relatorio/    # Read-only reports: dashboard, sales, stock value, production suggestion
├── common/       # Cross-cutting only: filters, pagination, date service, decorators, swagger
├── config/       # env validation, database config, TypeORM datasource
├── database/     # migrations/ (TypeORM) and sql/ (manual scripts)
├── arquitetura/  # arquitetura.spec.ts — automated architecture boundary test
└── app.module.ts
```

Each domain module follows this internal structure:
- `controllers/` — HTTP endpoints (HTTP only)
- `services/` — Business logic / data access
- `use-cases/` — Orchestration of write flows (`Inserir*`, `Alterar*`, `Excluir*`, ...)
- `entities/` — TypeORM models
- `enums/` — Business enums (kept **outside** entity files)
- `contracts/` — Small abstract classes exposed to *other* contexts (see below)
- `dto/` — Request/response schemas
- `docs/` — Swagger decorators

Specs live next to the code (`*.spec.ts` inside `src/`).

### Bounded-context rules (enforced by tests)

Read `docs/arquitetura/contextos-delimitados.md` and the ADRs in `docs/arquitetura/decisoes/` before adding cross-module dependencies. Summary:

- A context references another one by **id + contract**, never by its concrete service/repository/entity. The owner publishes a small abstract class in its `contracts/` (e.g. `ConsultaCarteira`, `ConsultaCaixa`, `ConsultaProduto`, `ConsultaFeira`); the module wires it with `useExisting` to the existing service (ADR-003).
- `common` must not depend on any business context. Entities/domain must not depend on NestJS/DTOs. Business enums go in `enums/`.
- `src/arquitetura/arquitetura.spec.ts` (`npm run test:architecture`) holds a **budget of legacy violations that may only go down**. If you remove a violation, lower the number in that spec; never raise it. New code should add zero new cross-context imports.
- Known accepted risk (ADR-002): consignment sale/return balance checks are not concurrency-safe. Do not describe it as resolved.

### Auth and permissions

- `JwtAuthGuard` and `PermissionsGuard` are **global** (`APP_GUARD` in `AuthModule`). Every route requires a JWT unless marked `@Public()`.
- Protect routes with `@Permissions(PERMISSOES.X.Y)`; constants live in `src/auth/constants/permissoes.constants.ts` (e.g. `venda.inserir`, `caixa.fechar`). A user needs *all* listed permissions.
- Roles (`Role`) have permissions (`RolePermission`); users can also have individual permissions (`UserPermission`). Protected roles: `admin` and `user` (`papeis.constants.ts`).
- **A new permission needs a migration** that inserts it (see `*-add_permissao_*.ts` migrations) and grants it to the admin role; `src/database/sql/atribuir-todas-permissoes-role.sql` is a helper.
- Access token + refresh session (refresh token stored hashed with SHA-256; the client sends it in the request body to `/auth/refresh` and logout, not by cookie — the `AUTH_COOKIE_*` env vars are validated but currently unused). Login/register are throttled (`@nestjs/throttler`).
- Swagger helpers: `@ApiProtectedController(tag)` / `@ApiPublicController(tag)` from `@common/docs/decorators`.

### Domain notes

- `TipoVenda`: `FEIRA | LOJA | ONLINE | CONSIGNACAO`. A fair sale needs a `Feira` and uses price-per-fair (`PrecoProdutoFeira`). Changing the type clears fair/caixa on the frontend.
- A venda has items (`ItemVenda`), payments (`PagamentoVenda`, meio de pagamento in `@common/enums`), an optional `idOrcamento` (unique — one budget → one sale) and a `Caixa`. Sales move stock via `MovimentacaoEstoque`.
- `Caixa` (open/closed, `StatusCaixa`) is reconciled per carteira (`ConferenciaCarteiraCaixa`). Payment fees come from `TaxaMeioPagamentoCarteira`.
- Orçamento has `StatusOrcamento`, `TipoOrcamento`, `CanalAtendimentoOrcamento`, and `ItemOrcamento` (may reference a catalog product).
- Assinatura: `PlanoAssinatura` → `Assinante` → `CicloAssinatura` (monthly, generated in batches, `ASSINATURA_CICLO_BATCH_SIZE`) with `KitMensal`. Public endpoints: `GET publico/clube-akkai/planos|vitrine`.
- Notificação: add a new alert by implementing `ProvedorAlerta` (`tipo`, `permissao`, `obter()`) and registering it in `PROVEDORES_ALERTA`. Endpoint: `GET /notificacao/alertas`; each alert has a `chave` that changes when its items change so the app can re-show dismissed alerts.
- Relatório: `GET /relatorio/{dashboard/*, vendas/*, estoque/valor-produtos, producao, producao/sugestao}` — reads only, never mutates other contexts.
- Dates: `DateService` (`@common/services`) applies `APP_TZ_OFFSET` (default `-3`, Brazil); the process runs in UTC (`TZ=UTC`). Don't use `new Date()` day boundaries directly for business-day logic.

## Common Commands

```bash
# Development
npm run start:dev          # Watch mode with TZ=UTC
npm run start              # Start the application
npm run start:debug        # Start with debugger attached

# Building
npm run build              # Compile TypeScript to dist/
npm run start:prod         # Run compiled application (TZ=UTC node dist/main)

# Code quality
npm run lint               # ESLint with auto-fix
npm run lint:check         # ESLint without fix
npm run format             # Prettier
npm run verify             # lint:check + build + test (full gate)
npm run test               # Unit tests (*.spec.ts)
npm run test:architecture  # Only the architecture boundary test
npm run test:watch
npm run test:cov
npm run test:debug
npm run test:e2e           # test/jest-e2e.json (*.e2e-spec.ts)

# Single test file / pattern
npm run test -- auth/services/auth.service.spec.ts
npm run test -- --testPathPattern="auth"
```

Local Postgres: `docker-compose up -d` (uses `.env`, `Dockerfile.pg`). The `iniciar-akkai` skill starts the API and the frontend together.

## Database

**TypeORM** + **PostgreSQL**. Config in `src/config/database.config.ts` (explicit `entities` array, pool tuned for Neon, `synchronize` forced off in production). The CLI datasource is `src/config/typeorm.datasource.ts`.

```bash
npm run migration:create -- --name=<migration_name>   # Blank migration
npm run migration:generate -- --name=<migration_name> # From entity changes
npm run migration:run
npm run migration:revert
npm run migration:show
```

- Migrations live in `src/database/migrations/` (timestamp-prefixed, snake_case names, ~50 so far) and are auto-loaded. **Every schema change, new permission or seed needs a migration.**
- `src/database/indices-entidades.spec.ts` checks entity indexes — keep it passing when adding indexed columns.
- **New entities must be added to the `entities` array in `database.config.ts`** (easy to forget) and exported from the module's `entities/index.ts`.

## Environment Setup

Env vars are validated at startup with Joi in `src/config/env.validation.ts` (fail fast). Copy `.env.example` to `.env`. Main variables:

- `NODE_ENV` (development | test | production), `PORT` (3000), `CORS_ORIGIN` (comma-separated)
- `DATABASE_HOST|PORT|USERNAME|PASSWORD|NAME|SSL|SYNCHRONIZE|LOGGING`, optional pool: `DATABASE_POOL_MAX`, `DATABASE_POOL_IDLE_TIMEOUT_MS`, `DATABASE_CONNECTION_TIMEOUT_MS`
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` (min 32 chars), `AUTH_ACCESS_TOKEN_TTL_MINUTES`, `AUTH_REFRESH_TOKEN_TTL_DAYS`, `AUTH_COOKIE_SAME_SITE`, `AUTH_COOKIE_DOMAIN`, `AUTH_BCRYPT_ROUNDS`
- `SWAGGER_ENABLED` (set `false` to speed up cold starts), `APP_TZ_OFFSET`, `ASSINATURA_CICLO_BATCH_SIZE`, `ALERTA_CAIXA_ABERTO_HORAS`

When adding a variable, add it to the Joi schema and `.env.example`; read it through `ConfigService`.

## Path Aliases

Configured in `tsconfig.json` and mirrored in `jest.config.js` (`moduleNameMapper`). Always use them instead of `../../`:

```typescript
@auth/*        → src/auth/*
@common/*      → src/common/*
@consignacao/* → src/consignacao/*
@financeiro/*  → src/financeiro/*
@notificacao/* → src/notificacao/*
@orcamento/*   → src/orcamento/*
@produto/*     → src/produto/*
@relatorio/*   → src/relatorio/*
@venda/*       → src/venda/*
@assinatura/*  → src/assinatura/*
```

A new module needs its alias in **both** `tsconfig.json` and `jest.config.js`, plus an entry in the `CONTEXTOS` set of `arquitetura.spec.ts`.

## Testing

- Jest + ts-jest, specs match `src/**/*.spec.ts`; e2e uses `test/jest-e2e.json`.
- `maxWorkers=1` is enforced in `jest.config.js` — don't add worker flags.
- Global coverage thresholds (jest.config.js): statements 88, branches 73, functions 70, lines 88. Project target is ≥80% per file, ≥90% for auth, venda, financeiro, produto.
- Coverage ignores migrations, `*.module.ts`, `config/` and `main.ts`.
- Write specs for every service, controller and use-case; cover happy path and error cases.

## Global Setup (`src/main.ts`)

- `ValidationPipe`: whitelist, transform, `forbidNonWhitelisted`, `stopAtFirstError`, custom `criarExcecaoValidacao`
- `ProblemDetailsExceptionFilter` formats errors (RFC 7807 style)
- CORS from `CORS_ORIGIN` with credentials; `trust proxy` = 1 (behind Render)
- Swagger at `/api/docs` (disabled when `SWAGGER_ENABLED=false`)

## Code Quality Expectations

- Add or update tests for every code change, then run `npm run lint`, `npm run format` and `npm run test` (or `npm run verify`) before considering the task done.
- Paginate list endpoints (`PesquisaPaginadaDto`, `@common/utils/paginacao.util`).

## Git: Claude Commits

**Claude creates the commits** when a task is finished and verified (lint, format and tests passing).

- Stage only the files that belong to the task, by explicit path; never `git add -A` / `git add .`, and never stage `.env` or other secrets.
- One commit per logical change, message in Portuguese with a type prefix (`feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`), explaining the why.
- Do not commit incomplete work, failing tests, or unrelated changes already in the working tree.
- Do **not** push unless the user asks. Never force-push, amend or rewrite published history without being asked.
- The user can still ask to review before committing; in that case leave the changes uncommitted.

See [`.clauderules`](.clauderules) for complete rules.

## Development Rules

Comprehensive rules are in [`.clauderules`](.clauderules). Key points:

### Architecture & Naming
- **Always use path aliases** for imports
- **ALL code in Portuguese**: classes, methods, properties, comments (Venda not Sale, criarPedido not createOrder)
- **Naming**: PascalCase entities (Venda, Produto), `*Service`/`*Controller` suffixes, `VerbNounUseCase` for use-cases (`InserirVendaUseCase`), `*Dto` for DTOs, DB columns in snake_case Portuguese
- Boolean members start with é/tem/pode where natural

### Code Requirements
- **DTOs**: all use `class-validator` decorators, user-friendly Portuguese messages, `@ApiProperty()` for Swagger
- **Database**: TypeORM entities + repositories/query builder; no raw SQL in application code
- **Exceptions**: typed NestJS exceptions (NotFoundException, BadRequestException, ConflictException...); never swallow errors with an empty `.catch()`
- **Config**: never hardcode values; use `ConfigService`
- **Async**: async/await only (no `.then()` chains); prefix intentionally un-awaited promises with `void`
- **Design**: OOP, SOLID, DRY — controllers do HTTP only, services hold business logic, use-cases orchestrate; depend on contracts/abstractions across contexts
- TypeScript is `strict`; avoid `any`

### Pre-Commit Checklist (Claude verifies it before every commit)
- [ ] Tests written/updated for ALL new/modified public methods
- [ ] `npm run test` passing (no skipped tests); `npm run test:cov` meets thresholds
- [ ] `npm run lint` and `npm run format` applied
- [ ] `npm run test:architecture` passing (violation budget did not increase)
- [ ] New entity → added to `database.config.ts`; schema/permission change → migration created
- [ ] Swagger decorators on controllers; DTOs validated
- [ ] Commit message in Portuguese with type prefix (`feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`)
