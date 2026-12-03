# AGENTS.md

This file provides guidance to Codex when working in this repository.

## Project Overview

`akkai-3d` is the NestJS 11 + TypeScript + TypeORM + PostgreSQL backend of
Akkai, a small business selling 3D-printed products (at fairs, in a store,
online, on consignment, and through the Clube Akkai subscription). About three
people use it. It manages products and stock, sales, budgets, the cash register
and wallets, subscriptions, consignment, alerts, and reports.

Sibling repositories in `../`: `akkai-3d-app` (ERP frontend, Vite/React on
Vercel, consumes this API), `clube-akkai-app` (Clube Akkai subscription project
under development; served by the `publico/clube-akkai/*` endpoints) and
`controle-akkai` (3D-printing automation project, separate from this API).
Changing an endpoint contract here usually requires changing `akkai-3d-app`.

## Hosting Constraints

- The API runs on the Render free tier (sleeps when idle, so cold starts are
  common) and Postgres is serverless (Neon/Supabase), which suspends and drops
  idle connections. See the pool config in `src/config/database.config.ts` and
  the `SWAGGER_ENABLED` flag.
- Sales happen at fairs with weak signal. Treat timeouts and 502/503/504 as
  "offline", not as user errors. Avoid adding requests that block the sale
  modal, prefer one request over paginated loops (see `GET /produto/catalogo`),
  and keep CPU-heavy work off the hot path.
- Offline sales: `POST /venda` accepts `vendaOffline` and `chaveIdempotencia`.
  The idempotency key makes retries safe (a reused key is rejected). With
  `vendaOffline` the caixa is resolved leniently: if it was closed when the sale
  syncs, the sale is saved without a caixa (`idCaixa` null).

## Architecture

The application uses a domain-driven modular structure (bounded contexts):

```text
src/
+-- auth/              # JWT login, refresh sessions, users, roles, permissions
+-- venda/             # Sales, fairs, price per product per fair, payments, trocas/devolucoes
+-- produto/           # Products, categories, stock movements, catalog
+-- financeiro/        # Caixa, carteiras, despesas, payment fees, adjustments, transfers
+-- orcamento/         # Budgets with items, converted into sales
+-- assinatura/        # Clube Akkai: plans, subscribers, monthly cycles, kits
+-- consignacao/       # Resellers, consignments, consigned sales/returns, PDF
+-- notificacao/       # Alerts via pluggable providers
+-- relatorio/         # Read-only reports and dashboards
+-- common/            # Cross-cutting only: filters, pagination, dates, swagger
+-- config/            # Environment, database and TypeORM datasource config
+-- database/          # migrations/ (TypeORM) and sql/ (manual scripts)
+-- arquitetura/       # arquitetura.spec.ts: architecture boundary test
+-- app.module.ts      # Root module
```

Each domain module should follow this internal structure:

- `controllers/`: HTTP endpoints.
- `services/`: business logic.
- `use-cases/`: specialized operations and complex workflows.
- `entities/`: TypeORM database models.
- `enums/`: business enums, kept outside entity files.
- `contracts/`: small abstract classes exposed to other contexts.
- `dto/`: request/response schemas.
- `docs/`: OpenAPI/Swagger definitions.

Specs live next to the code (`*.spec.ts` inside `src/`).

Services contain business logic, controllers handle HTTP only, use-cases
orchestrate complex flows, and modules should stay independent through explicit
NestJS imports/providers.

### Bounded-Context Rules

Read `docs/arquitetura/contextos-delimitados.md` and the ADRs in
`docs/arquitetura/decisoes/` before adding cross-module dependencies.

- A context references another by id and contract, never by the other's concrete
  service, repository, or entity. The owner publishes a small abstract class in
  its `contracts/` (for example `ConsultaCarteira`, `ConsultaCaixa`,
  `ConsultaProduto`, `ConsultaFeira`) and the module wires it with
  `useExisting` (ADR-003).
- `common` must not depend on any business context. Entities and domain code
  must not depend on NestJS or DTOs.
- `src/arquitetura/arquitetura.spec.ts` (`npm run test:architecture`) holds a
  budget of legacy violations that may only go down. When you remove a
  violation, lower the number in that spec; never raise it. New code should add
  no cross-context imports.
- Accepted risk (ADR-002): consignment sale/return balance checks are not
  concurrency-safe. Do not describe it as resolved.

### Auth And Permissions

- `JwtAuthGuard` and `PermissionsGuard` are global (`APP_GUARD` in
  `AuthModule`). Every route requires a JWT unless marked `@Public()`.
- Protect routes with `@Permissions(PERMISSOES.X.Y)`; constants live in
  `src/auth/constants/permissoes.constants.ts`. A user needs all listed
  permissions.
- Roles have permissions; users can also have individual permissions. The
  `admin` and `user` roles are protected.
- A new permission needs a migration that inserts it and grants it to the admin
  role (see the `*-add_permissao_*.ts` migrations).
- Use `@ApiProtectedController(tag)` / `@ApiPublicController(tag)` from
  `@common/docs/decorators`.

### Domain Notes

- `TipoVenda`: `FEIRA | LOJA | ONLINE | CONSIGNACAO`. Fair sales need a `Feira`
  and use `PrecoProdutoFeira`.
- A venda has items, payments, an optional unique `idOrcamento` (one budget, one
  sale) and a `Caixa`. Sales move stock through `MovimentacaoEstoque`.
- Notificacao: add an alert by implementing `ProvedorAlerta` and registering it
  in `PROVEDORES_ALERTA`. Endpoint: `GET /notificacao/alertas`.
- Relatorio only reads; it never mutates other contexts.
- Dates: use `DateService` (`@common/services`), which applies `APP_TZ_OFFSET`
  (default `-3`). The process runs in UTC.

## Common Commands

```bash
# Development
npm run start:dev
npm run start
npm run start:debug

# Build
npm run build
npm run start:prod

# Code quality
npm run lint
npm run lint:check
npm run format
npm run verify            # lint:check + build + test
npm run test
npm run test:architecture
npm run test:watch
npm run test:cov
npm run test:debug
npm run test:e2e

# Single test file
npm run test -- auth/services/auth.service.spec.ts

# Tests matching a pattern
npm run test -- --testPathPattern="auth"
```

All Jest tests use `maxWorkers=1` from `jest.config.js`; do not add a separate
worker flag unless the configuration changes.

## Database

The app uses TypeORM with PostgreSQL. Database configuration comes from
environment variables in `src/config/database.config.ts`.

```bash
npm run migration:create -- --name=<migration_name>
npm run migration:generate -- --name=<migration_name>
npm run migration:run
npm run migration:revert
npm run migration:show
```

Migrations belong in `src/database/migrations/` and are auto-loaded by TypeORM.
Create migrations for every schema change, new permission, or seed. Do not rely
on `synchronize: true`; it is forced off in production. Keep
`src/database/indices-entidades.spec.ts` passing when adding indexed columns.

## Environment

Required environment variables are validated on startup with Joi in
`src/config/env.validation.ts`. Copy `.env.example` to `.env`.

Main variables:

- `NODE_ENV` (development | test | production), `PORT`, `CORS_ORIGIN`
- `DATABASE_HOST|PORT|USERNAME|PASSWORD|NAME|SSL|SYNCHRONIZE|LOGGING`, plus the
  optional pool settings `DATABASE_POOL_MAX`, `DATABASE_POOL_IDLE_TIMEOUT_MS`,
  `DATABASE_CONNECTION_TIMEOUT_MS`
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` (at least 32 characters),
  `AUTH_ACCESS_TOKEN_TTL_MINUTES`, `AUTH_REFRESH_TOKEN_TTL_DAYS`,
  `AUTH_BCRYPT_ROUNDS` (`AUTH_COOKIE_*` are validated but currently unused)
- `SWAGGER_ENABLED`, `APP_TZ_OFFSET`, `ASSINATURA_CICLO_BATCH_SIZE`,
  `ALERTA_CAIXA_ABERTO_HORAS`

When adding a variable, add it to the Joi schema and `.env.example`.

Never hardcode URLs, secrets, ports, paths, timeouts, or other configurable
values. Use `ConfigService` from `@nestjs/config`.

## Path Aliases

Always use TypeScript path aliases instead of long relative imports:

```text
@auth/*        -> src/auth/*
@common/*      -> src/common/*
@consignacao/* -> src/consignacao/*
@financeiro/*  -> src/financeiro/*
@notificacao/* -> src/notificacao/*
@orcamento/*   -> src/orcamento/*
@produto/*     -> src/produto/*
@relatorio/*   -> src/relatorio/*
@venda/*       -> src/venda/*
@assinatura/*  -> src/assinatura/*
```

Import order should be external libraries, then path aliases, then local files.
A new module needs its alias in both `tsconfig.json` and the Jest
`moduleNameMapper` in `jest.config.js`, plus an entry in the `CONTEXTOS` set of
`arquitetura.spec.ts`.

## Language And Naming

All code identifiers should be in Portuguese. Do not mix English and Portuguese
inside the same file/class.

- Entities: PascalCase singular in Portuguese, such as `Venda`, `Produto`,
  `Assinante`, `Carteira`.
- Controllers: `*Controller`, such as `VendaController`.
- Services: `*Service`, such as `ProdutoService`.
- Use-cases: verb + noun + `UseCase`, such as `InserirVendaUseCase`,
  `AlterarFeiraUseCase`, `ExcluirVendaUseCase`.
- DTOs: `*Dto`, such as `CriarVendaDto` and `AtualizarProdutoDto`.
- Variables/properties: camelCase Portuguese, such as `nomeVenda`,
  `precoProduto`, `dataInicio`, `statusAtivo`.
- Methods: camelCase Portuguese starting with a verb, such as `criarVenda`,
  `obterPorId`, `alterarCarteira`, `listarPorFeira`, `validarEstoque`.
- Boolean methods/properties should start with `eh`, `tem`, or `pode`, such as
  `ehAtivo`, `temPermissao`, `podeExcluir`.
- Database columns: snake_case Portuguese, such as `nome_venda`,
  `preco_produto`, `data_inicio`.
- Comments and user-facing strings should be in Portuguese. Comments should
  explain why, not what.

## Design Principles

Follow OOP, SOLID, and DRY.

- SRP: one class, one reason to change.
- OCP: prefer extension through new classes, interfaces, providers, and base
  abstractions over modifying unrelated existing logic.
- LSP: subclasses and implementations must preserve their contracts.
- ISP: prefer small, specific interfaces over broad interfaces.
- DIP: depend on abstractions and use NestJS constructor injection.
- DRY: extract repeated logic to helpers, utilities, decorators, common modules,
  or base classes.

Keep controllers focused on HTTP, services focused on business logic, use-cases
focused on orchestration, repositories focused on data access, and
guards/filters focused on cross-cutting concerns.

## DTOs And Validation

- Every DTO must use `class-validator` decorators such as `@IsString()`,
  `@IsNumber()`, `@IsEmail()`, `@IsOptional()`, `@IsUUID()`, and `@IsArray()`.
- DTOs must not contain business logic.
- Add Swagger decorators such as `@ApiProperty()` for documented DTO fields.
- Validation messages should be user-friendly.

## TypeORM And Database Rules

- Use TypeORM entities and repositories. Do not use raw SQL for normal data
  access.
- Prefer TypeORM query builder for complex queries.
- Paginate list endpoints; never expose unbounded `SELECT *` behavior.
- Use lazy loading (`lazy: true`) for heavy relationships when appropriate.
- Foreign keys must define explicit `onDelete`, such as `CASCADE` or `SET NULL`.
- Add indexes for frequently queried fields.
- New entities must be added to the entities array in
  `src/config/database.config.ts`.
- Export entities from the module `index.ts` file when that pattern exists.

## Exceptions And Logging

- Throw typed NestJS exceptions, such as `NotFoundException`,
  `BadRequestException`, `ConflictException`, and related framework exceptions.
- Do not throw generic `Error` for expected API failures.
- Do not silently catch errors with empty `.catch()` handlers.
- Log errors with enough context for debugging.
- Do not leave `console.log()` in production code; use the project logger.

## Async Code

- Use `async`/`await`; avoid `.then()` chains.
- Do not forget `await` on async operations.
- Prefix intentionally unawaited promises with `void`.

## Swagger Documentation

- Add `@ApiOperation()` to endpoint methods.
- Add `@ApiResponse()` for success and error cases.
- Document DTO fields with `@ApiProperty()`.
- Keep Swagger documentation synchronized with controller behavior.
- Swagger is available at `/api/docs`.

## Testing

- Add or update `.spec.ts` tests for every new or modified service and
  controller.
- Cover all new or modified public methods.
- Test happy paths and error cases.
- Use `@nestjs/testing` with `Test.createTestingModule()`.
- Global coverage thresholds in `jest.config.js`: statements 88, branches 73,
  functions 70, lines 88. The project target is at least 80% per file.
- Critical modules (`auth`, `venda`, `financeiro`, `produto`) should stay at
  90%+ coverage.
- Coverage ignores migrations, `*.module.ts`, `config/`, and `main.ts`.
- Run `npm run test` before finishing substantive code changes when feasible.
- Run `npm run test:cov` when coverage risk is meaningful.

## Global Setup

- Global validation uses `ValidationPipe` with whitelist, transform,
  `forbidNonWhitelisted`, and custom error formatting.
- Errors are formatted by `ProblemDetailsExceptionFilter`.
- CORS accepts configured origins and credentials; `trust proxy` is set because
  the API runs behind Render.
- Swagger/OpenAPI is generated from decorators and can be disabled with
  `SWAGGER_ENABLED=false`.
- TypeORM entities are registered from `src/config/database.config.ts`.

## Module-Specific Guidelines

### Auth

- Never log or expose JWT secrets.
- Password hashing uses bcrypt.
- Roles and permissions are checked through the global guards and the
  `@Permissions()` / `@Public()` decorators.
- Refresh tokens are managed separately from access tokens: they are stored
  hashed (SHA-256) and the client sends them in the request body.
- Login and register are throttled with `@nestjs/throttler`.

### Venda

- Use use-cases for complex sales workflows such as inserir, alterar, and
  excluir.
- Keep `PrecoProdutoFeira` synchronization logic in services.
- Feira filtering is critical for venda listings.
- Keep offline-sale behavior (`vendaOffline`, `chaveIdempotencia`) intact; see
  Hosting Constraints.

### Produto

- `MovimentacaoEstoque` must be transactional.
- Validate `CategoriaProduto` hierarchy.
- Validate stock levels before sales.

### Assinatura

- Manage `CicloAssinatura` lifecycle carefully.
- Preserve `KitMensal` item relationships.
- Handle plan changes through use-cases.

### Financeiro

- Log `Carteira` transactions.
- Apply `TaxaMeioPagamentoCarteira` correctly.
- `Despesa` categorization is mandatory.

## Code Quality Checklist

Before handing off changes, verify as applicable:

- Tests exist for new/modified public methods.
- `npm run test` passes.
- `npm run test:architecture` passes and the violation budget did not increase.
- `npm run test:cov` stays above target when coverage is relevant.
- Code identifiers are in Portuguese.
- SOLID and DRY principles are respected.
- Path aliases are used for imports.
- DTOs have `class-validator` decorators.
- New entities are registered in `src/config/database.config.ts`.
- `npm run lint` passes.
- `npm run format` has been applied when formatting changes are needed.
- Migrations exist for schema changes.
- Swagger decorators are present on new/modified endpoints.
- No hardcoded configuration values.
- No production `console.log()`.

## Git Rules

Agents create the commits in this repository once a task is finished and
verified (lint, format, and tests passing).

- Stage only the files that belong to the task, by explicit path. Do not use
  `git add -A` or `git add .`, and never stage `.env` or other secrets.
- One commit per logical change. Messages are in Portuguese with a type prefix
  such as `feat:`, `fix:`, `refactor:`, `test:`, `docs:`, or `chore:`, and
  explain the why.
- Do not commit incomplete work, failing tests, or unrelated changes.
- Do not push unless the user asks. Never force-push or rewrite published
  history without being asked.
- If the user asks to review first, leave the changes uncommitted.
