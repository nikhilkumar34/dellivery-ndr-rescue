-- Up Migration
ALTER TABLE ndr.conversations ADD COLUMN locale text NOT NULL DEFAULT 'en',
  ADD COLUMN city_cipher text, ADD COLUMN contact_ref text;
UPDATE ndr.conversations c SET locale=r.language FROM ndr.reports r
 WHERE c.tenant=r.tenant AND c.ndr_id=r.ndr_id AND r.language IN ('hi','ta','hinglish');
CREATE INDEX conversation_contact ON ndr.conversations(tenant,contact_ref);
ALTER TABLE ndr.actions ADD COLUMN kind text NOT NULL DEFAULT 'reattempt',
  ADD COLUMN retry_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE ndr.opt_outs ADD COLUMN contact_ref text;
CREATE INDEX opt_out_contact ON ndr.opt_outs(tenant,contact_ref);
-- Down Migration
ALTER TABLE ndr.opt_outs DROP COLUMN contact_ref;
ALTER TABLE ndr.actions DROP COLUMN retry_at, DROP COLUMN kind;
ALTER TABLE ndr.conversations DROP COLUMN contact_ref, DROP COLUMN city_cipher, DROP COLUMN locale;
