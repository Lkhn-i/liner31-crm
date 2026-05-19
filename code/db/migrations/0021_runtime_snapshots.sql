create table if not exists cargorun.runtime_snapshots (
  key text primary key,
  snapshot jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_runtime_snapshots_updated
  on cargorun.runtime_snapshots (updated_at desc);
