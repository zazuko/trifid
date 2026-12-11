---
'trifid-core': minor
---

The CORS headers no longer allow credentials by default.
Trifid answered any origin with that origin in `Access-Control-Allow-Origin` and with `Access-Control-Allow-Credentials: true`, so that the pages of any site could send requests with the cookies of the user and read the responses.
It now answers with `Access-Control-Allow-Origin: *`, without `Access-Control-Allow-Credentials`: the pages of any site can still read the public responses, but the browsers no longer send cookies with these requests.

Configure CORS with the new `server.cors` option:

- `server.cors: false` disables CORS: no CORS header is sent.
- `server.cors.origins` lists the origins (such as `https://example.com`) that can read the responses; a string can list several origins separated by commas.
- `server.cors.credentials: true` sends `Access-Control-Allow-Credentials: true` to these origins, so that the browsers send their cookies. It needs a list of origins, without `*`: Trifid does not start otherwise.

A deployment whose pages on another origin need to send cookies to Trifid must now list these origins:

```yaml
server:
  cors:
    origins:
      - https://app.example.com
    credentials: true
```
