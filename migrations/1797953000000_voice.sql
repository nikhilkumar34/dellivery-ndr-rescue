-- Up Migration
CREATE TABLE ndr.voice_calls (
  conversation uuid PRIMARY KEY REFERENCES ndr.conversations(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('browser','phone')),
  state text NOT NULL DEFAULT 'scheduled' CHECK (state IN
    ('scheduled','ringing','answered','completed','declined','missed','canceled',
     'dispatching','queued','ending','unknown','failed')),
  consent_ref text,
  provider_cipher text,
  changed_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz
);
CREATE INDEX voice_pending ON ndr.voice_calls(expires_at)
  WHERE expires_at IS NOT NULL;
-- Down Migration
DROP TABLE ndr.voice_calls;
