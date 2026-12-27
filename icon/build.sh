#!/bin/sh
set -eu
cd "$(dirname "$0")"
swiftc -module-cache-path "$PWD/swift-build" Icon.swift -o draw-icon
./draw-icon
iconutil -c icns -o Gorizont.icns Gorizont.iconset
