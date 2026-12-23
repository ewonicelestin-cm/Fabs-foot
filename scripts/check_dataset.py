import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "public" / "data" / "official-matches.json"

data = json.loads(OUTPUT.read_text(encoding="utf-8"))
matches = data.get("matches", [])

print("=== CHECK-UP DATASET SUMMARY ===")
print(f"File path: {OUTPUT}")
print(f"Updated At: {data.get('updatedAt')}")
print(f"Coverage: {data.get('coverage')}")
print(f"Total Matches: {len(matches)}")

live_count = sum(1 for m in matches if m.get("strStatus") not in ("Not Started", "Scheduled", "Programmé", "À venir"))
print(f"Live/Started Matches Count: {live_count}")

print("\n--- Match List Sample (First 5) ---")
for m in matches[:5]:
    print(f"• {m.get('dateEvent')} {m.get('strTime')} | {m.get('strCompetition')}: {m.get('strHomeTeam')} vs {m.get('strAwayTeam')} [Status: {m.get('strStatus')}]")

if live_count == 0 and len(matches) == 23:
    print("\n✅ CHECK-UP DATASET PASSED: Exactly 23 official scheduled matches, 0 false live matches.")
else:
    print("\n⚠️ CHECK-UP DATASET WARNING: Unexpected match count or status.")
