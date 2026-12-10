/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular-modules',
      severity: 'error',
      comment: 'MOD-01: Acyclic modular monolith — no circular dependencies.',
      from: { path: '^server/src/modules' },
      to: { circular: true },
    },
    {
      name: 'core-never-imports-downstream',
      severity: 'error',
      comment: 'F2/F3: attendance and assessment must never import support, progress, followup, dashboard, export, or ai-assist.',
      from: { path: '^server/src/modules/(attendance|assessment)/' },
      to: { path: '^server/src/modules/(support|progress|followup|dashboard|export|ai-assist)/' },
    },
    {
      name: 'pure-support-rules',
      severity: 'error',
      comment: 'TST-01: support/rules.ts must remain a pure function with zero SQL or HTTP imports.',
      from: { path: '^server/src/modules/support/rules\\.ts$' },
      to: { path: '(knex|express|server/src/kernel/db\\.ts|server/src/kernel/txManager\\.ts)' },
    },
  ],
  options: {
    tsConfig: {
      fileName: 'server/tsconfig.json',
    },
  },
};
