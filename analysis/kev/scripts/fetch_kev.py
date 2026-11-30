"""Fetch the CISA KEV catalog and the CVE publish date for each entry (from cvelistV5 on GitHub).

Usage: python3 fetch_kev.py OUT_DIR
Writes OUT_DIR/kev_raw.json and OUT_DIR/kev_joined.csv
"""
import csv, json, sys, time, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor

out = sys.argv[1]
KEV = "https://raw.githubusercontent.com/cisagov/kev-data/main/known_exploited_vulnerabilities.json"
CVE = "https://raw.githubusercontent.com/CVEProject/cvelistV5/main/cves/{y}/{b}xxx/{id}.json"


def get(url, tries=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(url, timeout=30) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            time.sleep(1 + i)
        except Exception:
            time.sleep(1 + i)
    return None


kev = json.loads(get(KEV))
json.dump(kev, open(f"{out}/kev_raw.json", "w"))
vulns = kev["vulnerabilities"]
print("kev entries", len(vulns), "catalog", kev.get("catalogVersion"), kev.get("dateReleased"))


def pub(v):
    cid = v["cveID"]
    _, y, n = cid.split("-")
    b = int(n) // 1000
    raw = get(CVE.format(y=y, b=b, id=cid))
    if raw is None:
        return cid, None
    try:
        return cid, json.loads(raw)["cveMetadata"].get("datePublished")
    except Exception:
        return cid, None


with ThreadPoolExecutor(16) as ex:
    pubs = dict(ex.map(pub, vulns))

ok = sum(1 for v in pubs.values() if v)
print("cve dates found", ok, "of", len(vulns))
with open(f"{out}/kev_joined.csv", "w", newline="") as f:
    w = csv.writer(f)
    w.writerow(["cveID", "vendor", "product", "dateAdded", "datePublished", "ransomware", "cwes"])
    for v in vulns:
        w.writerow([v["cveID"], v["vendorProject"], v["product"], v["dateAdded"],
                    pubs.get(v["cveID"]) or "", v.get("knownRansomwareCampaignUse", ""),
                    ";".join(v.get("cwes", []))])
