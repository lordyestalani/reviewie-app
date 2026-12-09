# Portable reviewer backups

A personal backup is a local, user-initiated download. Reviewie uses its committed browser record, including its cards, citations, revisions, typed recall, settings, progress, quiz state, and unfinished processing. PDF reviewers can optionally include the original PDF. Backups are unencrypted and can contain private material. Review and store them accordingly.

## Version 1

- A UTF-8 JSON envelope has format "reviewie-backup", version 1, the serialized JSON payload, and a lower-case hex SHA-256 of the exact UTF-8 payload. The digest detects corruption. It provides no authenticity guarantee.
- The payload contains the reviewer and may contain base64 PDF bytes. An archive is at most 48 MiB and an attached PDF is at most 24 MiB. Export without an attachment for larger PDFs. Storage revisions and blob handles are browser-specific and are omitted.
- Restore creates a separate reviewer with a fresh ID, leaving the existing reviewer intact. Card and quiz IDs stay internal to the restored reviewer so saved references survive. Invalid, corrupt, unsafe, oversized and unsupported archives are refused before committing storage.
- A backup without a PDF retains cards, cited text, recall and quiz progress. Full PDF page rendering, selectable page text, preparation, regeneration and retries that need the source require the original file. The built-in sample needs no attachment.
