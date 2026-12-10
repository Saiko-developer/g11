#!/usr/bin/env bash
set -euo pipefail
umask 077
mode=${1:?Specify database or storage}
backup_dir=${2:?Supply the verified backup directory}
test -f "$backup_dir/COMPLETE"
[[ "$(cat "$backup_dir/COMPLETE")" == "$mode" ]]
(cd "$backup_dir" && sha256sum --quiet --check SHA256SUMS)
case "$mode" in
  database)
    : "${DESTINATION_PGSERVICE:?Set the independent destination libpq service}"
    : "${REVIEWED_RESTORE_LIST:?Set the reviewed pg_restore TOC list}"
    [[ "${CONFIRM_INDEPENDENT_DESTINATION:-}" == "$DESTINATION_PGSERVICE" ]]
    [[ "$DESTINATION_PGSERVICE" != "${SOURCE_PGSERVICE:-}" ]]
    # Suppress signup side effects while restoring the corresponding application rows.
    # Validate the circular audio foreign keys after both tables have loaded.
    restore_sql=$(mktemp)
    trap 'rm -f "$restore_sql"' EXIT
    pg_restore --no-password --data-only --no-owner --no-privileges \
      --use-list="$REVIEWED_RESTORE_LIST" --file="$restore_sql" "$backup_dir/accounts-and-app.dump"
    PGSERVICE="$DESTINATION_PGSERVICE" psql -X --no-password --single-transaction -v ON_ERROR_STOP=1 \
      -c 'ALTER TABLE auth.users DISABLE TRIGGER on_auth_user_created' \
      -c 'ALTER TABLE public.lesson_mp3_catalog ALTER CONSTRAINT lesson_mp3_approved_fk DEFERRABLE' \
      -c 'ALTER TABLE public.lesson_mp3_versions ALTER CONSTRAINT lesson_mp3_versions_clip_id_fkey DEFERRABLE' \
      -c 'SET CONSTRAINTS public.lesson_mp3_approved_fk, public.lesson_mp3_versions_clip_id_fkey DEFERRED' \
      -f "$restore_sql" \
      -c 'SET CONSTRAINTS public.lesson_mp3_approved_fk, public.lesson_mp3_versions_clip_id_fkey IMMEDIATE' \
      -c 'ALTER TABLE public.lesson_mp3_catalog ALTER CONSTRAINT lesson_mp3_approved_fk NOT DEFERRABLE' \
      -c 'ALTER TABLE public.lesson_mp3_versions ALTER CONSTRAINT lesson_mp3_versions_clip_id_fkey NOT DEFERRABLE' \
      -c 'ALTER TABLE auth.users ENABLE TRIGGER on_auth_user_created'
    ;;
  storage)
    : "${DESTINATION_STORAGE_REMOTE:?Set the independent destination rclone remote}"
    [[ "${CONFIRM_INDEPENDENT_DESTINATION:-}" == "$DESTINATION_STORAGE_REMOTE" ]]
    source_remote=${SOURCE_STORAGE_REMOTE:-}
    [[ "${DESTINATION_STORAGE_REMOTE%/}" != "${source_remote%/}" ]]
    remote="${DESTINATION_STORAGE_REMOTE%/}/"
    rclone copy "$backup_dir/objects" "$remote" --immutable
    rclone check "$backup_dir/objects" "$remote" --download
    ;;
  *)
    echo "Expected database or storage." >&2
    exit 2
    ;;
esac
