-- Litor PartInstanceId (u64)는 bigint에 2의 보수로 담긴다 (schema.ts의 u64). 글로 읽을 때 2^63 이상이 음수로 나오지 않게
CREATE OR REPLACE FUNCTION u64_text(v bigint) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE WHEN v < 0 THEN (v::numeric + 18446744073709551616)::text ELSE v::text END
$$;
