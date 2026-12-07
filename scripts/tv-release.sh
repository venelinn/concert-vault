#!/usr/bin/env bash
# Builds the TV APK for a GitHub release into tv/build/release/ (git-ignored).
# Refuses to finish unless it is signed with the release key from tv/local.properties: Android only
# updates an installed app with an APK signed by the same key, so every release must use that key.
set -euo pipefail
cd "$(dirname "$0")/../tv"
export JAVA_HOME="${JAVA_HOME:-/Applications/Android Studio.app/Contents/jbr/Contents/Home}"

grep -Eq '^[[:space:]]*signing\.storeFile=' local.properties || {
  echo "No release key: add the signing.* lines to tv/local.properties (see tv/app/build.gradle.kts)." >&2
  exit 1
}

./gradlew -q clean assembleRelease

sdk=$(sed -n 's/^sdk.dir=//p' local.properties)
signer=$(ls -d "$sdk"/build-tools/*/apksigner | tail -1)
apk=app/build/outputs/apk/release/app-release.apk
certs=$("$signer" verify --print-certs "$apk")
if grep -q "CN=Android Debug" <<<"$certs"; then
  echo "The APK is signed with the debug key; check the signing.* lines in tv/local.properties." >&2
  exit 1
fi

version=$(sed -n 's/.*versionName = "\(.*\)"/\1/p' app/build.gradle.kts)
name="concert-vault-tv-$version.apk"
mkdir -p build/release
cp "$apk" "build/release/$name"
(cd build/release && shasum -a 256 "$name" > "$name.sha256")

echo "Built tv/build/release/$name"
cat "build/release/$name.sha256"
grep -m1 "SHA-256 digest" <<<"$certs"
