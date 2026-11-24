#!/usr/bin/env bash
set -euo pipefail
diagram_dir="$(cd "$(dirname "$0")" && pwd)"
plantuml_jar="${1:?Usage: bash render_all.sh /absolute/path/to/plantuml.jar}"
java -Djava.awt.headless=true -jar "$plantuml_jar" -checkonly "$diagram_dir/puml"
java -Djava.awt.headless=true -jar "$plantuml_jar" -tsvg -o ../svg "$diagram_dir/puml"
java -Djava.awt.headless=true -jar "$plantuml_jar" -tpng -o ../png "$diagram_dir/puml"
