#!/bin/zsh
set -eu
cd "${0:A:h:h}"
zsh scripts/build.sh fixture
swiftc -swift-version 5 -module-cache-path build/cache native/SQLiteStore.swift migrate/main.swift -o build/transfer
# Use a unique directory to keep tests apart from saved plans and previous runs.
run=$(mktemp -d "$PWD/build/ui.XXXXXXXX")
node --input-type=module < <(cat model.js; echo 'console.log(JSON.stringify(example()))') > "$run/demo.json"
build/transfer "$run/demo.json" "$run/fixture"
cp tests/qa.js "$run/"
app=Горизонт.app
ditto "build/fixture/$app" "$run/fixture/$app"
exe="$run/fixture/$app/Contents/MacOS/Gorizont"
"$exe" create
# Replace only the executable bundle, leaving its SQLite data in place.
mv "$run/fixture/$app" "$run/before.app"
ditto "build/fixture/$app" "$run/fixture/$app"
for phase in reopen saveAndQuit quitCheck steps personal yearly versions original units unitsReopen; do
  "$exe" "$phase"
done
test -s "$run/fixture/report.pdf"
echo "UI tests passed. PDF and test database are in $run/fixture"
