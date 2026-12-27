#!/bin/zsh
set -eu
cd "${0:A:h:h}"
mkdir -p build/cache build/sql-tests
flags=(-swift-version 5 -module-cache-path build/cache)
swiftc "${flags[@]}" native/SQLiteStore.swift tests/sql-tests/main.swift -o build/sql-tests/suite
(cd build/sql-tests && ./suite)
swiftc "${flags[@]}" native/SQLiteStore.swift migrate/main.swift -o build/transfer
python3 migrate/test/check.py
