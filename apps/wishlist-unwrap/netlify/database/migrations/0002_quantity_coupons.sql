ALTER TABLE items
  ADD COLUMN quantity int NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 20),
  ADD COLUMN coupon_code text;

ALTER TABLE claims
  ADD COLUMN voucher_code text,
  ADD COLUMN ip_hash text,
  DROP CONSTRAINT IF EXISTS claims_item_id_key;

WITH ranked AS (
  SELECT id, row_number() OVER (PARTITION BY list_id, giver_token_hash ORDER BY created_at, id) AS claim_number
  FROM claims
)
DELETE FROM claims USING ranked
WHERE claims.id = ranked.id AND ranked.claim_number > 1;

CREATE INDEX claims_item_id_idx ON claims(item_id);
CREATE UNIQUE INDEX claims_one_per_giver ON claims(list_id, giver_token_hash);
CREATE INDEX claims_list_id_ip_hash_idx ON claims(list_id, ip_hash);
