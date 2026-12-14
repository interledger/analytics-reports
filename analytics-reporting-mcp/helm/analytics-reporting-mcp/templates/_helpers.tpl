{{- define "analytics-reporting-mcp.configMapName" -}}
{{- printf "%s-config" (include "common.fullname" .) -}}
{{- end -}}

{{- define "analytics-reporting-mcp.secretName" -}}
{{- .Values.secretsExternal | default (printf "%s-secret" (include "common.fullname" .)) -}}
{{- end -}}
