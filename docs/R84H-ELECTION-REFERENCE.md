# R84h3 — election reference
Independent SHA-256 calculation for event key hex(1) padded to 64 and reporter IDs hex(1..5) padded to 32 yields descending digest order 5,3,1,4,2. Java reference fixture matches. Witness delays 1500,2250,3000,3750,4500 ms. Owner sends immediately.
Java unsigned byte comparison and JavaScript lowercase hex lexical comparison have equivalent ordering; both break ties by ascending ID. Equal roster and exact event key are prerequisites. Different timestamps or roster snapshots can yield multiple POSTs; D1 uniqueness protects only identical event keys. No content-only deduplication because legitimate repeated drops must remain distinct.
Independent fixture calculation only; no Java or backend regression suite executed. No production changes.
