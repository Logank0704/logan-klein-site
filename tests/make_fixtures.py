"""Write test cases for the JS port from the Python reference. Run after build_data.py."""
import json, random, sys
sys.path.insert(0, "pipeline")
from reference import team_ripple, opponent_ripple

rp = json.load(open("data/build/ripple.json"))
random.seed(7)
teams = sorted(rp["roster"])
cases = []
for _ in range(40):
    team, other = random.sample(teams, 2)
    k = random.choice([1, 1, 2, 3])
    outs = random.sample(rp["roster"][team], k)
    opp_outs = random.sample(rp["roster"][other], random.choice([0, 1, 2]))
    own = team_ripple(rp, team, outs)
    opp = opponent_ripple(rp, other, outs)
    cases.append(dict(team=team, other=other, outs=outs, opp_outs=opp_outs,
                      own={str(a): d for a, d in own.items()}, opp={str(a): d for a, d in opp.items()}))
json.dump(cases, open("tests/ripple_cases.json", "w"))
print(len(cases), "cases")
