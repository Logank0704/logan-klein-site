"""Split the build output into small files for the website (data/build -> src/lab, src/injury-ripple)."""
import json
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
B, W = ROOT / "data" / "build", ROOT / "src"
dump = lambda path, obj: path.write_text(json.dumps(obj, separators=(",", ":"), ensure_ascii=False))

lab = json.loads((B / "players.json").read_text())
players = lab.pop("players"); n = 3; size = -(-len(players) // n)
for i in range(n): dump(W / "lab" / f"p{i + 1}.json", players[i * size:(i + 1) * size])
lab["parts"] = n; dump(W / "lab" / "meta.json", lab)

rp = json.loads((B / "ripple.json").read_text())
dump(W / "injury-ripple" / "base.json", rp.pop("base")); dump(W / "injury-ripple" / "pairs.json", rp.pop("pairs"))
dump(W / "injury-ripple" / "core.json", rp)
for f in sorted(list((W / "lab").glob("*.json")) + list((W / "injury-ripple").glob("*.json"))):
    print(f.relative_to(ROOT), f.stat().st_size)
