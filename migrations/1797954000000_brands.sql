-- Up Migration
CREATE TABLE ndr.brand_policies (
  tenant text NOT NULL REFERENCES ndr.tenants(id),
  brand text NOT NULL,
  revision integer NOT NULL CHECK (revision>0),
  settings jsonb NOT NULL,
  editor text NOT NULL,
  published_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant,brand,revision)
);
-- Pin the effective configuration so a later edit cannot reinterpret consent.
ALTER TABLE ndr.conversations ADD COLUMN brand_policy jsonb;
-- Down Migration
ALTER TABLE ndr.conversations DROP COLUMN brand_policy;
DROP TABLE ndr.brand_policies;
