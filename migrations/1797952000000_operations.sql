-- Up Migration
ALTER TABLE ndr.conversations
  ADD COLUMN owner text,
  ADD COLUMN customer_confirmed boolean NOT NULL DEFAULT false,
  ADD COLUMN contacted_at timestamptz;
UPDATE ndr.conversations c SET contacted_at=(
  SELECT min(created_at) FROM ndr.messages WHERE conversation=c.id AND actor='agent'
) WHERE EXISTS (SELECT FROM ndr.timeline WHERE conversation=c.id AND event='ndr_received');
CREATE INDEX due_jobs ON ndr.jobs(due_at) WHERE kind IN ('reminder','handoff');
CREATE INDEX reports_by_time ON ndr.reports(tenant,attempted_at);
CREATE TABLE ndr.polls (
  tenant text PRIMARY KEY REFERENCES ndr.tenants,
  since timestamptz NOT NULL DEFAULT now()-interval '30 minutes',
  started_at timestamptz,
  succeeded_at timestamptz,
  failed_at timestamptz,
  pages integer NOT NULL DEFAULT 0
);
CREATE TABLE ndr.sessions (
  token text PRIMARY KEY, operator text NOT NULL, key_hash text NOT NULL, expires timestamptz NOT NULL
);
-- Down Migration
DROP TABLE ndr.sessions, ndr.polls;
DROP INDEX ndr.due_jobs, ndr.reports_by_time;
ALTER TABLE ndr.conversations DROP COLUMN owner, DROP COLUMN customer_confirmed, DROP COLUMN contacted_at;
