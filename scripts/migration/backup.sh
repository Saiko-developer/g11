#!/usr/bin/env bash
set -euo pipefail
umask 077
mode=${1:?Specify database or storage}
backup_dir=${2:?Supply a new, private backup directory}
case "$mode" in
  database)
    : "${SOURCE_PGSERVICE:?Set the authorized read-only source libpq service}"
    mkdir -- "$backup_dir"
    export PGSERVICE="$SOURCE_PGSERVICE"
    export PGOPTIONS="-c default_transaction_read_only=on"
    # One snapshot for application rows and original Auth UUIDs. Exclude old
    # sessions, refresh tokens, signing material and Storage's managed schema.
    pg_dump --no-password --format=custom --data-only --no-owner --no-privileges \
      --table='public.*' --table=auth.users --table=auth.identities \
      --file="$backup_dir/accounts-and-app.dump"
    pg_restore --list "$backup_dir/accounts-and-app.dump" > "$backup_dir/database-inventory.txt"
    (cd "$backup_dir" && sha256sum accounts-and-app.dump database-inventory.txt > SHA256SUMS)
    ;;
  storage)
    : "${SOURCE_STORAGE_REMOTE:?Set the configured read-only S3-compatible rclone remote}"
    mkdir -- "$backup_dir"
    mkdir "$backup_dir/objects"
    remote="${SOURCE_STORAGE_REMOTE%/}/"
    rclone copy "$remote" "$backup_dir/objects"
    rclone check "$remote" "$backup_dir/objects" --download
    rclone lsf -R --files-only --format sp --csv "$backup_dir/objects" > "$backup_dir/object-inventory.csv"
    (
      cd "$backup_dir"
      sha256sum object-inventory.csv > SHA256SUMS
      find objects -type f -print0 | sort -z | xargs -0 -r sha256sum >> SHA256SUMS
    )
    ;;
  *)
    echo "Expected database or storage." >&2
    exit 2
    ;;
esac
printf '%s\n' "$mode" > "$backup_dir/COMPLETE"
