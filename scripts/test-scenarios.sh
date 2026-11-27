#!/usr/bin/env bash
# Skenario tes manual untuk prototype bingung.id.
#
# Pakai:
#   cd bingung-id
#   bash scripts/test-scenarios.sh
#
# Prasyarat: server sudah jalan.
#   (terminal 1) cd server && bun run dev
#   (terminal 2) cd web    && bun run dev
#
# Script ini TIDAK mengubah data apa pun. Semua pemanggilan bersifat read-only
# kecuali /api/extract dan /api/diagnose yang memang tanpa penyimpanan.

set -uo pipefail

API="${API:-http://localhost:3101}"
WEB="${WEB:-http://localhost:3100}"

PASS=0
FAIL=0

green() { printf '\033[32m%s\033[0m' "$1"; }
red()   { printf '\033[31m%s\033[0m' "$1"; }
dim()   { printf '\033[2m%s\033[0m' "$1"; }

# check <nama> <harapan> <aktual>
check() {
	local name="$1" want="$2" got="$3"
	if [ "$want" = "$got" ]; then
		printf '  %s %s\n' "$(green PASS)" "$name"
		PASS=$((PASS + 1))
	else
		printf '  %s %s\n' "$(red FAIL)" "$name"
		printf '       harapan: %s\n' "$(dim "$want")"
		printf '       aktual : %s\n' "$(dim "$got")"
		FAIL=$((FAIL + 1))
	fi
}

# http_code <url> [timeout]
http_code() {
	local url="$1" t="${2:-120}"
	curl -s -o /dev/null -w '%{http_code}' --max-time "$t" "$url" 2>/dev/null || echo "000"
}
json_get() {
	python3 -c "
import json, sys
d = json.load(sys.stdin)
v = $1
if isinstance(v, bool):
    print('true' if v else 'false')
else:
    print(v)
" 2>/dev/null
}

SAMPLE='{"transcript":"Oke, hari ini kita bahas inheritance di pemrograman berorientasi objek. Konsep inheritance itu subclass mewarisi atribut dan method dari superclass. Contohnya class Mahasiswa itu subclass dari class Person, jadi Mahasiswa otomatis punya atribut nama dan umur dari Person tanpa nulis ulang. Tujuan inheritance sebenarnya untuk reuse kode. Tapi ingat, kalau overloading itu beda ya, overloading itu nama method sama tapi parameter beda dalam satu class. Sedangkan overriding itu subclass nulis ulang implementasi method yang sama dari superclass. Nah banyak yang ketuker. Polimorfisme itu kemampuan objek merespon method yang sama dengan cara beda, jadi ini konsekuensi dari overriding. Kalau encapsulation itu soal menyembunyikan data dengan private, jadi aksesnya lewat getter setter."}'

echo "=============================================="
echo " Skenario tes bingung.id"
echo " API : $API"
echo " WEB : $WEB"
echo "=============================================="

# ---------------------------------------------------------------- S1
echo
echo "S1 — Server hidup"
check "API health 200"            "200" "$(http_code "$API/api/health" 30)"
check "Web halaman utama 200"     "200" "$(http_code "$WEB/" 30)"

RUNTIME=$(curl -s --max-time 10 "$API/api/health" | json_get 'd["runtime"]')
case "$RUNTIME" in
	bun*) check "Runtime adalah Bun" "yes" "yes" ;;
	*)    check "Runtime adalah Bun" "yes" "no ($RUNTIME)" ;;
esac

# ---------------------------------------------------------------- S2
echo
echo "S2 — Validasi input (harus DITOLAK)"
check "Transkrip terlalu pendek -> 400" \
	"400" "$(curl -s -o /dev/null -w '%{http_code}' --max-time 30 \
		-X POST "$API/api/extract" -H 'Content-Type: application/json' \
		-d '{"transcript":"pendek"}')"

check "Body tanpa transcript -> 422" \
	"422" "$(curl -s -o /dev/null -w '%{http_code}' --max-time 30 \
		-X POST "$API/api/extract" -H 'Content-Type: application/json' -d '{}')"

check "Diagnose body rusak -> 422" \
	"422" "$(curl -s -o /dev/null -w '%{http_code}' --max-time 30 \
		-X POST "$API/api/diagnose" -H 'Content-Type: application/json' \
		-d '{"goalMap":"bukan map"}')"

# ---------------------------------------------------------------- S3
echo
echo "S3 — Ekstraksi nyata (memanggil LLM, ~2-10 detik)"
EXTRACT=$(curl -s --max-time 180 -X POST "$API/api/extract" \
	-H 'Content-Type: application/json' -d "$SAMPLE")

CONCEPTS=$(echo "$EXTRACT"  | json_get 'len(d["draft"]["concepts"])')
PROPS=$(echo "$EXTRACT"     | json_get 'len(d["draft"]["propositions"])')
KIT_C=$(echo "$EXTRACT"     | json_get 'len(d["kit"]["concepts"])')
KIT_L=$(echo "$EXTRACT"     | json_get 'len(d["kit"]["links"])')
PROBLEMS=$(echo "$EXTRACT"  | json_get 'len(d["problems"])')
MODEL=$(echo "$EXTRACT"     | json_get 'd["model"]')

echo "       model=$MODEL concepts=$CONCEPTS propositions=$PROPS kit=$KIT_C+$KIT_L"
check "Konsep >= 6"                    "true" "$([ "${CONCEPTS:-0}" -ge 6 ] && echo true || echo false)"
check "Proposisi >= 6"                 "true" "$([ "${PROPS:-0}" -ge 6 ] && echo true || echo false)"
check "Validasi draft lolos (0 masalah)" "0" "$PROBLEMS"
check "Kit berupa konsep + link"       "true" "$([ "${KIT_C:-0}" -gt 0 ] && [ "${KIT_L:-0}" -gt 0 ] && echo true || echo false)"
check "Kit tidak membawa edges"        "true" "$(echo "$EXTRACT" | json_get '"edges" not in d["kit"]')"

# ---------------------------------------------------------------- S4
echo
echo "S4 — Diagnosis: kasus yang harus benar"

GOAL='{"nodes":[{"id":"c1","type":"concept","label":"inheritance"},{"id":"c2","type":"concept","label":"subclass"},{"id":"c3","type":"concept","label":"superclass"},{"id":"l1","type":"link","label":"mewarisi dari"},{"id":"l2","type":"link","label":"adalah"}],"edges":[{"id":"e1","source":"c2","target":"l1"},{"id":"e2","source":"l1","target":"c3"},{"id":"e3","source":"c1","target":"l2"},{"id":"e4","source":"l2","target":"c2"}]}'

PARTIAL='{"nodes":[{"id":"c2","type":"concept","label":"subclass"},{"id":"c3","type":"concept","label":"superclass"},{"id":"l1","type":"link","label":"mewarisi dari"}],"edges":[{"id":"e1","source":"c2","target":"l1"},{"id":"e2","source":"l1","target":"c3"}]}'

EXTRA='{"nodes":[{"id":"c1","type":"concept","label":"inheritance"},{"id":"c2","type":"concept","label":"subclass"},{"id":"c3","type":"concept","label":"superclass"},{"id":"l1","type":"link","label":"mewarisi dari"},{"id":"l2","type":"link","label":"adalah"}],"edges":[{"id":"e1","source":"c2","target":"l1"},{"id":"e2","source":"l1","target":"c3"},{"id":"e3","source":"c1","target":"l2"},{"id":"e4","source":"l2","target":"c2"},{"id":"x1","source":"c1","target":"l1"},{"id":"x2","source":"l1","target":"c3"}]}'

DIAG() { curl -s --max-time 30 -X POST "$API/api/diagnose" \
	-H 'Content-Type: application/json' \
	-d "{\"goalMap\":$GOAL,\"learnerMap\":$1}"; }

A=$(DIAG "$GOAL")
check "Rebuild sempurna -> score 1"     "1.0" "$(echo "$A" | json_get 'float(d["score"])')"
check "Rebuild sempurna -> 0 missing"   "0"   "$(echo "$A" | json_get 'd["missing"]')"
check "Rebuild sempurna -> 0 excessive" "0"   "$(echo "$A" | json_get 'd["excessive"]')"
check "Basis = ai_reference"            "ai_reference" "$(echo "$A" | json_get 'd["basis"]')"
check "Disclaimer ikut terkirim"        "true" "$(echo "$A" | json_get 'bool(d["disclaimer"])')"

B=$(DIAG "$PARTIAL")
check "Part dibuang -> 1 missing"       "1" "$(echo "$B" | json_get 'd["missing"]')"
check "Part dibuang -> score 0.5"       "0.5" "$(echo "$B" | json_get 'float(d["score"])')"

C=$(DIAG "$EXTRA")
check "Relasi salah -> 1 excessive"     "1" "$(echo "$C" | json_get 'd["excessive"]')"
check "Excessive TIDAK menurunkan skor" "1.0" "$(echo "$C" | json_get 'float(d["score"])')"
check "Coverage tetap utuh (2 correct)" "2" "$(echo "$C" | json_get 'd["correct"]')"

# ---------------------------------------------------------------- S5
echo
echo "S5 — Unit test & typecheck"
echo "  (dijalankan terpisah karena butuh bun di PATH)"
echo "       cd server && bun test"
echo "       cd server && bunx tsc --noEmit"
echo "       cd web    && bunx tsc --noEmit"

# ---------------------------------------------------------------- ringkasan
echo
echo "=============================================="
if [ "$FAIL" -eq 0 ]; then
	printf ' HASIL: %s  (%d cek lulus)\n' "$(green 'SEMUA LULUS')" "$PASS"
else
	printf ' HASIL: %s  (%d lulus, %d gagal)\n' "$(red 'ADA YANG GAGAL')" "$PASS" "$FAIL"
fi
echo "=============================================="
exit $([ "$FAIL" -eq 0 ] && echo 0 || echo 1)
