-- Up Migration
CREATE TABLE ndr.tenants (
  id text PRIMARY KEY,
  credential text NOT NULL,
  demo boolean NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX one_demo ON ndr.tenants(demo) WHERE demo;

-- Shared by the polling and interactive processes. No raw keys here.
CREATE TABLE ndr.requests (tenant text NOT NULL, sent timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE INDEX requests_by_tenant ON ndr.requests(tenant, sent);
CREATE TABLE ndr.cooldowns (tenant text PRIMARY KEY, until_at timestamptz NOT NULL);

CREATE TABLE ndr.shipments (
  tenant text REFERENCES ndr.tenants, awb text, brand text NOT NULL,
  PRIMARY KEY (tenant,awb)
);
CREATE TABLE ndr.reports (
  tenant text, ndr_id text, awb text NOT NULL,
  reason text NOT NULL, language text, attempt_no int, attempted_at timestamptz NOT NULL,
  PRIMARY KEY (tenant,ndr_id),
  FOREIGN KEY (tenant,awb) REFERENCES ndr.shipments
);
CREATE TABLE ndr.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant text NOT NULL, ndr_id text NOT NULL,
  state text NOT NULL DEFAULT 'open' CHECK (state IN ('open','confirm','writing','review','done','stopped')),
  proposal jsonb, version int NOT NULL DEFAULT 0,
  UNIQUE (tenant,ndr_id),
  FOREIGN KEY (tenant,ndr_id) REFERENCES ndr.reports
);
CREATE TABLE ndr.messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  conversation uuid NOT NULL REFERENCES ndr.conversations,
  actor text NOT NULL, body text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX conversation_history ON ndr.messages(conversation,id);
CREATE TABLE ndr.actions (
  id uuid PRIMARY KEY, conversation uuid NOT NULL REFERENCES ndr.conversations,
  version int NOT NULL, payload jsonb NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','verified','review','rejected')),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conversation,version)
);
CREATE INDEX unfinished ON ndr.actions(updated_at) WHERE state='pending';
CREATE TABLE ndr.timeline (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  conversation uuid NOT NULL REFERENCES ndr.conversations,
  event text NOT NULL, metadata jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX case_timeline ON ndr.timeline(conversation,id);
CREATE TABLE ndr.opt_outs (
  tenant text, awb text, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant,awb), FOREIGN KEY (tenant,awb) REFERENCES ndr.shipments
);
CREATE TABLE ndr.jobs (
  conversation uuid REFERENCES ndr.conversations, kind text, due_at timestamptz NOT NULL,
  PRIMARY KEY (conversation,kind)
);

-- Down Migration
DROP TABLE ndr.jobs, ndr.opt_outs, ndr.timeline, ndr.actions, ndr.messages,
  ndr.conversations, ndr.reports, ndr.shipments, ndr.cooldowns, ndr.requests, ndr.tenants;
