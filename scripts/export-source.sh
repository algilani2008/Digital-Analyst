#!/usr/bin/env sh
set -eu

if [ "$#" -lt 1 ] || [ "$#" -gt 2 ]; then
  printf 'Usage: %s destination-directory [git-revision]\n' "$0" >&2
  exit 2
fi

archive_directory=$1
revision=${2:-HEAD}
commit=$(git rev-parse --verify "$revision^{commit}")
short_commit=$(git rev-parse --short=12 "$commit")
mkdir -p -- "$archive_directory"
archive_path="$archive_directory/Digital-Analyst-$short_commit.zip"
temporary_archive=$(mktemp "$archive_directory/.digital-analyst.XXXXXXXX")
trap 'rm -f -- "$temporary_archive"' EXIT HUP INT TERM

git archive --format=zip --prefix=Digital-Analyst/ --output="$temporary_archive" "$commit"
if [ -e "$archive_path" ]; then
  if ! cmp -s "$temporary_archive" "$archive_path"; then
    printf 'Existing archive differs: %s\n' "$archive_path" >&2
    exit 1
  fi
else
  mv -- "$temporary_archive" "$archive_path"
fi
printf '%s\n' "$archive_path"
