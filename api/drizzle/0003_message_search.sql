-- The full-text index of messages (what people and the assistant wrote), which Drizzle doesn't
-- describe: each row's id is its `message_search_entries.id`. Lower case and without accents.
-- The messages written before it are indexed as Artemis starts (`indexMissing`).
CREATE VIRTUAL TABLE `message_search` USING fts5(`text`, tokenize = 'unicode61 remove_diacritics 2');
