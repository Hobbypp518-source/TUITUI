for a in "10 1 .6 0" "10 1 .7 3" "10 0 .4 0" "10 2 .7 5"; do (o=$(node tests/bot.mjs $a | cut -c1-300 | tail -${1:-5}); echo "== $a
$o") & done; wait
