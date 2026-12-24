#!/bin/sh
set -eu

here=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
runtime="$here/runtime"
mirror="$runtime/repository.git"
remote=https://github.com/l1ngurar/office.git

mkdir -p "$runtime/releases"
chmod a+rx "$runtime" "$runtime/releases"
if [ ! -d "$mirror" ]; then
    git init --bare "$mirror"
fi

git --git-dir="$mirror" fetch --no-tags "$remote" refs/heads/deploy
head=$(git --git-dir="$mirror" rev-parse FETCH_HEAD)
release="$runtime/releases/$head"

if [ ! -d "$release" ]; then
    staging=$(mktemp -d "$runtime/releases/.stage.XXXXXX")
    archive="$staging/.office.tar"
    git --git-dir="$mirror" archive "$head" > "$archive"
    tar -xf "$archive" -C "$staging"
    rm -f -- "$archive"
    test -s "$staging/index.html"
    test -s "$staging/versions.json"
    for tool in dobavka picking imei; do
        test -s "$staging/tools/$tool/index.html"
    done
    chmod -R a+rX -- "$staging"
    mv -T -- "$staging" "$release"
fi

# Repair snapshots published by older versions of this script.
chmod -R a+rX -- "$release"
if [ "$(readlink "$runtime/current" || true)" = "releases/$head" ]; then
    printf 'Office already serves %s\n' "$head"
    exit 0
fi

linkdir=$(mktemp -d "$runtime/.link.XXXXXX")
ln -s "releases/$head" "$linkdir/current"
mv -Tf -- "$linkdir/current" "$runtime/current"
rmdir -- "$linkdir"
printf 'Office now serves %s\n' "$head"
