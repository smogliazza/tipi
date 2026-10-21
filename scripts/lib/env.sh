# Lee valores de un archivo .env SIN ejecutarlo (sourcing): una contraseña con `$`, espacios o
# comillas no rompe los scripts. Mismo criterio que Docker Compose para lo que usan estos scripts:
# la última línea KEY=valor gana; se quitan comillas que envuelvan el valor completo.
#
#   . scripts/lib/env.sh
#   POSTGRES_USER=$(env_value "$ENV_FILE" POSTGRES_USER tipi)
env_value() {
  local file=$1 key=$2 fallback=${3:-} line value
  line=$(grep -E "^[[:space:]]*(export[[:space:]]+)?${key}=" "$file" | tail -n 1 || true)
  [ -n "$line" ] || { printf '%s' "$fallback"; return; }
  value=${line#*=}
  value=${value%$'\r'}
  case "$value" in
    \"*\") value=${value#\"}; value=${value%\"} ;;
    \'*\') value=${value#\'}; value=${value%\'} ;;
  esac
  [ -n "$value" ] || value=$fallback
  printf '%s' "$value"
}
