# R84b: early achievement duplicate fast path (candidate only)

Base: 5f0e75674934b92c61bbe4757713754597e3a357 (R106c1 on optimization/r101-radio-refresh).
Production last confirmed R100: 9d218a2f9b51fe22d8289988ff103a4ad86a0e6a. No production config or plugin changes.

## Flags / rollback

- ACHIEVEMENT_INGEST_FAST_DUPLICATE_ENABLED=true enables an event_key lookup after payload validation and pairing authentication. Default off.
- ACHIEVEMENT_INGEST_SCHEMA_READY=true skips lazy initialization *only* with fast duplicate enabled. Default off. Set only after verifying all existing tables, columns, index constraints and singleton rows expected by ensureClanAchievementTables against the isolated database. No migration or database operation in this change.
- Rollback: unset/false FAST_DUPLICATE_ENABLED to restore the previous SQL path, including schema initialization, without DB changes. Unset SCHEMA_READY alone to retain the fast duplicate path but restore schema initialization. No production deployment until user approval, D1 backup/recovery point, and validation.

## Behavior

An existing exact event_key gets the same response shape, achievementId, duplicate flag and owner-only Share token behavior (including an owner arriving after a witness). Unpaired sessions/invalid event keys cannot query the achievement. New events use the existing insertion, ranking and unique constraint. No change to event timestamp/hash, no broadened deduplication, and no new requests or polls. Concurrent observations may still race through the new-event path; UNIQUE remains authoritative. Legacy counters seeded incidentally by duplicate submissions are no longer seeded by fast duplicate hits; verify initialized ranking state before activation. Existing partial ranking failure risk and old pairing-name trust model are not redesigned here.

## Static SQL operation estimates (not D1 billed rows)

With both flags on, existing non-owner event: 2 indexed queries (pairing + event) versus 21–23 legacy SQL statements; owner Share path adds 2 statements when eligible. Each new event adds one lookup while avoiding lazy initialization. At 100 clients, all reaching backend simultaneously may still incur extra work if they race before the first insert finishes. This stage does not reduce number of HTTPS requests. R84c coordination is needed for that. Measure actual meta.rows_read / rows_written separately.

## Validation (prepared, not executed)

tests/r84b-achievement-ingest.test.mjs: duplicate, Share owner recovery, invalid tokens/event key, schema readiness, rollback, first insert, concurrent insert outcome. Run only on user approval, with isolated D1 and no production credentials. Measure 1/5/10/25/50/100 reporters and include all four achievement categories, repeat Share, simultaneous distinct drops, same-key parallel reports, leader resets, rollback. Check query plans and D1 meta stats. No regression execution requested here.
