# BounceZero Email Verifier for Apify

Verify B2B corporate, Google Workspace, Microsoft 365, catch all, and consumer ISP email addresses directly inside your Apify scraping and GTM enrichment pipelines.

## Key Capabilities

* **Real Time Per Mailbox Verification:** Performs full syntax, DNS MX, disposable, role account, catch all control probing, and live mail server verification via the official `https://api.bouncezero.io/api/v1/verify` API.
* **$0 Charged on Unknowns:** Inconclusive or throttled mail servers return honest `unknown` verdicts and automatically cost `0` BounceZero credits.
* **Non Expiring Credit Packs:** Start with `100` free verification credits at `https://app.bouncezero.io/auth?view=register`, then scale from `$6` (`2,000` credits) or `$2.80 / 1,000` at `50,000+` credits (`+15%` bonus credits on `$100+` crypto packs).
* **Pipeline Ready Output:** Filter strictly for `onlySafeToSend: true` (`verified` rows only) or export the complete dataset into Clay, Make, n8n, HubSpot, or Smartlead.

## Quick Start

1. Sign in or register at `https://app.bouncezero.io/auth?view=register` (`100` free credits included).
2. Create an API key (`bz_live_...` for live verification or `bz_test_...` for free sandbox testing) on the API Keys page.
3. Paste your API key and list of scraped or enriched email addresses into the Actor input and click **Start**.
4. Retrieve structured JSON/CSV rows from the Actor Dataset and aggregated counts from the `SUMMARY` Key Value Store record.

## Output Fields

| Field | Type | Description |
| :--- | :--- | :--- |
| `email` | `string` | Normalized lowercase email address |
| `classification` | `string` | `verified`, `invalid`, `catch_all`, `disposable`, or `unknown` |
| `is_deliverable` | `boolean \| null` | `true` for `verified`, `false` for `invalid`, `null` otherwise |
| `score` | `number \| null` | Deliverability confidence score (`0` to `100`) |
| `provider` | `string \| null` | Detected mail host (`googleworkspace`, `microsoft365`, `proofpoint`, etc.) |
| `is_catch_all` | `boolean` | Whether the receiving domain accepts all random recipients |
| `is_disposable` | `boolean` | Whether the domain is a temporary burner inbox |
| `credit_charged` | `integer` | `0` on `unknown` rows, `1` on definitive verdicts |

## Support & SLA

Operated by **BOUNCEZERO LTD** (Company No. `17153835`, UK ICO `ZC132839`). Verified results are backed by our `<2%` hard bounce `2X` credit SLA. Contact `support@bouncezero.io` for high volume or Unblocker Pro dedicated ISP routing questions.
