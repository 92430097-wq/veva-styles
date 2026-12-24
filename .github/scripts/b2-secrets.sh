# Cleans and checks the Backblaze B2 secrets, then exports what the aws CLI
# needs. Use with "source", in the same step that talks to B2:
#
#   source .github/scripts/b2-secrets.sh
#
# Reads (raw GitHub secrets):  B2_KEY_ID, B2_APPLICATION_KEY, B2_BUCKET, B2_ENDPOINT
# Exports (cleaned):           AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY,
#                              AWS_DEFAULT_REGION, B2_BUCKET, B2_ENDPOINT
#
# Never prints a secret value: only names, lengths and what is wrong.
# PROD_DATABASE_URL and BACKUP_PASSPHRASE are not changed, only checked for
# hidden line breaks (a warning).

b2_problems=()

# Remove every character that is not visible ASCII: spaces, tabs, newlines,
# carriage returns, and invisible Unicode such as a byte-order mark or a
# zero-width space that copy/paste can add.
b2_clean() {
  local name="$1" raw="${!1}" clean
  clean=$(printf '%s' "$raw" | LC_ALL=C tr -cd '[:graph:]')
  local removed=$(( $(printf '%s' "$raw" | LC_ALL=C wc -c) - ${#clean} ))
  if [ "$removed" -gt 0 ]; then
    echo "::notice::$name: removed $removed hidden character(s) (spaces, line breaks or invisible characters). Consider saving the secret again without them."
  fi
  if [ -n "$clean" ]; then echo "::add-mask::$clean"; fi
  printf -v "$name" '%s' "$clean"
}

b2_wrong() { b2_problems+=("$1"); }

# A label such as "keyID:" or "applicationKey=" pasted together with the value.
b2_has_label() {
  printf '%s' "$1" | grep -qiE '(key_?id|keyname|application_?key|endpoint|bucket(_?name)?)[:=]|^[a-z_]+[:=]'
}

for b2_name in B2_KEY_ID B2_APPLICATION_KEY B2_BUCKET B2_ENDPOINT; do
  b2_clean "$b2_name"
done

# --- B2_KEY_ID: 25 hex characters for an application key --------------------
if [ -z "$B2_KEY_ID" ]; then
  b2_wrong "B2_KEY_ID is missing or empty."
elif b2_has_label "$B2_KEY_ID"; then
  b2_wrong "B2_KEY_ID looks wrong: it contains a label (like \"keyID:\"). Save only the value after the colon."
elif [ ${#B2_KEY_ID} -ge 50 ]; then
  b2_wrong "B2_KEY_ID looks wrong: expected 25 characters, got ${#B2_KEY_ID}. It looks like keyID and applicationKey were pasted together; put each one in its own secret."
elif [ ${#B2_KEY_ID} -eq 31 ] && [ ${#B2_APPLICATION_KEY} -eq 25 ]; then
  b2_wrong "B2_KEY_ID and B2_APPLICATION_KEY look swapped (25-character keyID belongs in B2_KEY_ID, 31-character applicationKey in B2_APPLICATION_KEY)."
elif [ ${#B2_KEY_ID} -eq 12 ]; then
  b2_wrong "B2_KEY_ID looks like the account's master key ID (12 characters). Use the keyID of the 'veva-styles-backup' application key (25 characters)."
elif [ ${#B2_KEY_ID} -ne 25 ]; then
  b2_wrong "B2_KEY_ID looks wrong: expected 25 characters, got ${#B2_KEY_ID}."
elif ! printf '%s' "$B2_KEY_ID" | grep -qE '^[0-9a-fA-F]{25}$'; then
  b2_wrong "B2_KEY_ID looks wrong: 25 characters, but a keyID only contains 0-9 and a-f."
fi

# --- B2_APPLICATION_KEY: 31 characters (letters, digits, + and /) -----------
if [ -z "$B2_APPLICATION_KEY" ]; then
  b2_wrong "B2_APPLICATION_KEY is missing or empty."
elif b2_has_label "$B2_APPLICATION_KEY"; then
  b2_wrong "B2_APPLICATION_KEY looks wrong: it contains a label (like \"applicationKey:\"). Save only the value after the colon."
elif [ ${#B2_APPLICATION_KEY} -ge 50 ]; then
  b2_wrong "B2_APPLICATION_KEY looks wrong: expected 31 characters, got ${#B2_APPLICATION_KEY}. It looks like keyID and applicationKey were pasted together; put each one in its own secret."
elif [ "$B2_APPLICATION_KEY" = "$B2_KEY_ID" ]; then
  b2_wrong "B2_APPLICATION_KEY is the same as B2_KEY_ID. It must be the applicationKey shown once when the key was created."
elif [ ${#B2_APPLICATION_KEY} -ne 31 ] && ! { [ ${#B2_KEY_ID} -eq 31 ] && [ ${#B2_APPLICATION_KEY} -eq 25 ]; }; then
  b2_wrong "B2_APPLICATION_KEY looks wrong: expected 31 characters, got ${#B2_APPLICATION_KEY}."
elif [ ${#B2_APPLICATION_KEY} -eq 31 ] && ! printf '%s' "$B2_APPLICATION_KEY" | grep -qE '^[A-Za-z0-9+/]{31}$'; then
  b2_wrong "B2_APPLICATION_KEY looks wrong: 31 characters, but it contains characters an applicationKey never has."
fi

# --- B2_BUCKET: 6-63 letters, digits and hyphens ------------------------------
B2_BUCKET="${B2_BUCKET#s3://}"; B2_BUCKET="${B2_BUCKET%/}"
if [ -z "$B2_BUCKET" ]; then
  b2_wrong "B2_BUCKET is missing or empty."
elif b2_has_label "$B2_BUCKET"; then
  b2_wrong "B2_BUCKET looks wrong: it contains a label (like \"bucket:\"). Save only the bucket name."
elif ! printf '%s' "$B2_BUCKET" | grep -qE '^[A-Za-z0-9-]{6,63}$'; then
  b2_wrong "B2_BUCKET looks wrong: expected 6-63 letters, digits or hyphens (just the bucket name), got ${#B2_BUCKET} characters including other symbols."
fi

# --- B2_ENDPOINT: https://s3.<region>.backblazeb2.com -----------------------
if [ -z "$B2_ENDPOINT" ]; then
  b2_wrong "B2_ENDPOINT is missing or empty."
elif b2_has_label "$B2_ENDPOINT" && ! printf '%s' "$B2_ENDPOINT" | grep -qiE '^https?:'; then
  b2_wrong "B2_ENDPOINT looks wrong: it contains a label (like \"Endpoint:\"). Save only the address."
else
  case "$B2_ENDPOINT" in
    https://*) ;;
    http://*) B2_ENDPOINT="https://${B2_ENDPOINT#http://}"; echo "::notice::B2_ENDPOINT: changed http:// to https://." ;;
    *) B2_ENDPOINT="https://$B2_ENDPOINT"; echo "::notice::B2_ENDPOINT: added the missing https://." ;;
  esac
  B2_ENDPOINT="${B2_ENDPOINT%/}"
  if ! printf '%s' "$B2_ENDPOINT" | grep -qE '^https://s3\.[a-z0-9-]+\.backblazeb2\.com$'; then
    b2_wrong "B2_ENDPOINT looks wrong: expected https://s3.<region>.backblazeb2.com (from the bucket's 'Endpoint' field)."
  fi
fi

# --- Database secrets: only warn ---------------------------------------------
for b2_name in PROD_DATABASE_URL BACKUP_PASSPHRASE; do
  case "${!b2_name}" in
    *$'\n'*|*$'\r'*) echo "::warning::$b2_name contains a line break. It was not changed; if a later step fails, save it again on one line." ;;
  esac
done

if [ ${#b2_problems[@]} -gt 0 ]; then
  for b2_p in "${b2_problems[@]}"; do echo "::error::$b2_p"; done
  echo "Fix the secret(s) above in GitHub: Settings -> Secrets and variables -> Actions -> (pencil icon) -> paste only the value -> Update secret."
  exit 1
fi

export B2_BUCKET B2_ENDPOINT
export AWS_ACCESS_KEY_ID="$B2_KEY_ID"
export AWS_SECRET_ACCESS_KEY="$B2_APPLICATION_KEY"
export AWS_DEFAULT_REGION="$(printf '%s' "$B2_ENDPOINT" | sed -E 's#^https://s3\.([^.]+)\..*#\1#')"
echo "B2 secrets OK (key ID 25 chars, application key 31 chars, bucket name, endpoint region $AWS_DEFAULT_REGION)."
