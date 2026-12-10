# Saya Owl Academy

TanStack Start and React application for Grade 10, 11 and 12 English classrooms and study tools.

## Local development

Use Node.js 24 and Bun 1.4.5. Copy `.env.example` to `.env.local` and supply values for a disposable or development Supabase project.

```sh
bun install --frozen-lockfile
npm run dev
```

Use `npm run typecheck`, `npm test` and `npm run build` to validate changes. For a production build, supply the public Supabase build variables and start the Node server with `npm start`.

The [independent infrastructure migration guide](docs/independent-infrastructure.md) documents the dependency audit, Railway build, fresh Supabase setup, recovery procedures and staging checks.
