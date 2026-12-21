---
name: buy-domain
description: Use when searching for available domain names, comparing registrar renewal prices, checking TLD eligibility or WHOIS privacy, or buying a domain.
author: alexgorbatchev
metadata:
  created_on: "2026-12-21 07:04"
  last_modified: "2026-12-21 07:04"
  status: current
---

Search, filter, and prepare domain registrations without completing payment autonomously. Default to **Dynadot** unless the user names another registrar.

## Naming rules (when discovering names)

When the user asks to find short or ergonomic names rather than naming a literal domain, generate candidates matching all of the following:

- **Left side (SLD):** 2–3 letters typed exclusively with the left hand on a single QWERTY row (`qwert`, `asdfg`, or `zxcvb`).
- **Finger roll:** strictly left-to-right key order on that row. Prioritize pure adjacent rolls (`qwe`, `wer`, `ert`, `asd`, `sdf`, `dfg`, `zxc`, `xcv`, `cvb`); list skip-one left-to-right rolls (`zcb`, `zvb`, `xcb`, etc.) separately only if needed.
- **Right side (TLD):** 2–3 letters typed exclusively with the right hand (`yuiophjklnm`, row mixing allowed).
- **Regex:** `^(?:[qwert]{2,3}|[asdfg]{2,3}|[zxcvb]{2,3})\.[yuiophjklnm]{2,3}$`
- **Authoritative TLD check:** verify every TLD against the official IANA list (`https://data.iana.org/TLD/tlds-alpha-by-domain.txt`) and confirm it allows open public registration.

When the user supplies a specific domain or prefix, check that exact target first before suggesting alternatives.

## Eligibility, pricing, and privacy gates

- **Restrictions:** exclude TLDs with residency, citizenship, local-presence, business-entity, or identity-document requirements (including ccTLDs that audit passport/ID documents).
- **Pricing:** prioritize **annual renewal cost** over year-1 promos. Always verify live availability, year-1 price, and renewal price directly from the registrar or `whois`—never guess from memory.
- **Premiums:** exclude Registry Premium, Broker Premium, Make Offer, and Reserved names by default. If the user's exact requested domain is premium or taken, report the exact status and renewal price before suggesting standard-priced alternatives.
- **WHOIS privacy:** require free registrar WHOIS privacy or registry-level GDPR redaction (verified via `whois` or registrar listing). Never proceed with a configuration that exposes personal email or contact details in public WHOIS.

## Search and purchase workflow

1. **Validate TLDs and check live availability:** filter candidate TLDs against IANA and restriction rules, then check live registrar pricing (prefer bulk search when checking many candidates) and `whois` for taken/privacy verification.
2. **Present the shortlist:** sort available standard-priced domains by **annual renewal cost ascending**, showing Year 1, Renewal, keyboard row/roll (when using naming rules), and WHOIS privacy coverage. Keep pure adjacent rolls separate from skip-one rolls.
3. **Prepare checkout without paying:** once the user selects a domain, confirm the exact domain, Year 1 price, annual renewal price, and active WHOIS privacy, then stop before payment and hand off checkout to the user. Check for applicable registrar promo codes before quoting the final total.
4. **Post-purchase handoff (when requested):** after the user confirms payment, verify active registration and privacy status, then update nameservers or DNS records only as directed.
