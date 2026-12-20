# Measured browser baseline: isolated HTTP 503
Source: https://github.com/zlotych30/Miednica/actions/runs/50431568999
Commit: 53def0d232840b72075cea05e978ca363596ba68
Desktop: 51 requests / 65001 ms = 47.07619882771034/min.
Mobile: 51 requests / 65003 ms = 47.07475039613556/min.
Both projects passed. Identical counts:
| Endpoint | Count |
|---|---:|
| GET /api/radio | 22 |
| GET /api/header-announcements | 6 |
| GET /api/admin/status | 6 |
| GET /api/chat | 6 |
| POST /api/radio/listeners | 5 |
| GET /api/discord/events | 2 |
| GET /api/discord/calendar | 1 |
| GET /api/wom/name-changes | 1 |
| GET /api/wom/activity | 1 |
| GET /api/boss-week | 1 |

This is a browser request-attempt measurement using synthetic 503 responses, not successful API traffic, production Worker invocations or D1 usage. Startup excluded. No plugin traffic. Healthy API and Cloudflare metrics remain unmeasured.
Backend run https://github.com/zlotych30/Miednica/actions/runs/50431568924: static checks passed, regression step failed, evidence uploaded. Logs contain assertion errors; exact failing cases not yet verified.
No optimization improvement claimed.
