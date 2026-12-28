#!/usr/bin/env bash
set -euo pipefail

base_url="${KAMPY_TEST_API_URL:-http://localhost:8000/api/v1}"
curl --fail --silent --show-error --retry 20 --retry-connrefused "$base_url/health" | php -r '$data=json_decode(stream_get_contents(STDIN), true, 512, JSON_THROW_ON_ERROR); if (($data["data"]["status"] ?? null) !== "ok") exit(1);'
curl --fail --silent --show-error "$base_url/universities" | php -r '$data=json_decode(stream_get_contents(STDIN), true, 512, JSON_THROW_ON_ERROR); if (empty($data["data"]["universities"])) exit(1);'
status=$(curl --silent --show-error --output /dev/null --write-out '%{http_code}' "$base_url/feed")
test "$status" = 401
curl --fail --silent --show-error "$base_url/help" | php -r '$data=json_decode(stream_get_contents(STDIN), true, 512, JSON_THROW_ON_ERROR); if (empty($data["data"]["faq"])) exit(1);'
for route in preferences feedback notifications notifications/count people image photo replies activities club clubs clubs/members board places places/map admin/reports admin/feedback; do
  status=$(curl --silent --show-error --output /dev/null --write-out '%{http_code}' "$base_url/$route")
  test "$status" = 401
done
for route in pin save block report replies replies/accept posts/item activities activities/participation activities/edit activities/cancel clubs clubs/edit clubs/team clubs/join clubs/members clubs/follow board board/close places places/map admin/reports admin/feedback; do
  status=$(curl --silent --show-error --output /dev/null --write-out '%{http_code}' -X POST "$base_url/$route")
  test "$status" = 401
done
echo '44 API integration checks passed.'

# The integration environment is a disposable Docker database. Never run this against production.
if [[ "$base_url" == 'http://localhost:8000/api/v1' ]]; then
  email="rate-limit-$(date +%s)-$RANDOM@example.invalid"
  for attempt in {1..8}; do
    status=$(curl --silent --show-error --output /dev/null --write-out '%{http_code}' -H 'Content-Type: application/json' -d "{\"email\":\"$email\",\"password\":\"not-a-real-account\"}" "$base_url/auth/login")
    test "$status" = 401
  done
  result=$(curl --silent --show-error --include -H 'Content-Type: application/json' -d "{\"email\":\"$email\",\"password\":\"not-a-real-account\"}" "$base_url/auth/login")
  grep -qi 'HTTP/.* 429' <<< "$result"
  grep -qi '^Retry-After:' <<< "$result"
  grep -q 'rate_limit_exceeded' <<< "$result"
  echo 'Login HTTP rate limiting checks passed.'
fi
